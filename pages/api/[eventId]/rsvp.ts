import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";
import { z } from "zod";

import {
  getGuests,
  addGuest,
  addGuestOnce,
  getExistingRSVP,
  getUser,
  hasAttendedHostEvents,
  guestOwnedBy,
  updateGuest,
  deleteGuest,
  getEvent,
  getTenant,
} from "../../../src/lib/db";
import { requireEventAccess } from "../../../src/lib/eventAccess";
import { ensureGuestToken, readGuestToken } from "../../../src/lib/guestToken";
import { notifyAddedToEvent } from "../../../src/lib/notify";
import { canEditEvent } from "../../../src/lib/permissions";
import { rateLimit } from "../../../src/lib/rateLimit";
import { getSiteConfig, resolveAnonymousGuests } from "../../../src/models";
import { authOptions } from "../auth/[...nextauth]";

const CreateRSVPSchema = z.object({
  displayName: z.string().trim().min(1, "Name is required").max(100),
  additionalGuests: z
    .array(z.object({ name: z.string().max(100).optional() }))
    .max(20)
    .default([]),
  // Hosts only: add someone who is coming but won't RSVP on the site themselves.
  addedByHost: z.boolean().optional(),
  // With addedByHost: put an existing member on the list (so they get the
  // event's notifications) instead of a name with no account behind it.
  userId: z.string().min(1).max(100).optional(),
});

const UpdateRSVPSchema = z.object({
  guestId: z.string().min(1),
  displayName: z.string().trim().min(1, "Name is required").max(100).optional(),
  additionalGuests: z
    .array(z.object({ name: z.string().max(100).optional() }))
    .max(20)
    .optional(),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { eventId } = req.query as { eventId: string };
  const { tenantId } = getSiteConfig();
  const session = await getServerSession(req, res, authOptions);
  const userId = (session as any)?.userId as string | undefined;

  if (req.method === "GET") {
    if (!(await requireEventAccess(req, res, tenantId, eventId))) return;
    const guests = await getGuests(tenantId, eventId);
    return res.status(200).json(guests);
  }

  if (req.method === "POST") {
    const [event, tenant] = await Promise.all([
      requireEventAccess(req, res, tenantId, eventId),
      getTenant(tenantId),
    ]);
    if (!event) return;
    // Generous for a host adding a whole guest list; tight for anonymous sign-ups.
    if (
      !(await rateLimit(req, res, {
        action: "rsvp",
        limit: userId ? 60 : 8,
        windowSeconds: 3600,
        userId,
      }))
    ) {
      return;
    }

    // A host adding a guest by name: never tied to the host's own account, and
    // not subject to the event's sign-in or one-RSVP-per-person rules.
    if (req.body?.addedByHost) {
      if (!canEditEvent(event, session)) {
        return res.status(403).json({ message: "Only hosts can add guests" });
      }
      const hostAdd = CreateRSVPSchema.safeParse(req.body);
      if (!hostAdd.success) {
        return res.status(400).json({
          message: "Validation failed",
          errors: hostAdd.error.flatten().fieldErrors,
        });
      }
      const invitedUserId = hostAdd.data.userId;
      if (invitedUserId) {
        // Only people this host could have found through the suggestions:
        // members who came to one of their events before (admins: anyone).
        const isAdmin = (session as any)?.isAdmin ?? false;
        const member = await getUser(invitedUserId);
        const known =
          !!member &&
          !!userId &&
          (isAdmin || (await hasAttendedHostEvents(tenantId, { userId, isAdmin }, invitedUserId)));
        if (!member || !known) return res.status(404).json({ message: "Member not found" });

        const invited = await addGuestOnce(tenantId, eventId, invitedUserId, {
          displayName: member.name,
          additionalGuests: hostAdd.data.additionalGuests,
          addedByHost: true,
        });
        if (!invited) {
          return res.status(409).json({ message: `${member.name} is already on the guest list` });
        }
        await notifyAddedToEvent(tenantId, event, invitedUserId, {
          userId: userId!,
          name: session?.user?.name ?? "A host",
          image: session?.user?.image ?? null,
        });
        return res.status(201).json(invited);
      }

      const added = await addGuest(tenantId, eventId, {
        displayName: hostAdd.data.displayName.trim(),
        additionalGuests: hostAdd.data.additionalGuests,
        addedByHost: true,
      });
      return res.status(201).json(added);
    }

    const tenantDefault = tenant?.allowAnonymousGuests ?? true;
    const allowAnon = resolveAnonymousGuests(event, tenantDefault);

    if (!userId && !allowAnon) {
      return res.status(403).json({
        message: "Sign in required to RSVP for this event",
        requires: "auth",
      });
    }

    if (userId) {
      const existing = await getExistingRSVP(tenantId, eventId, userId);
      if (existing) {
        return res.status(409).json({
          message: "You've already RSVP'd to this event",
          existing,
        });
      }
    }

    const result = CreateRSVPSchema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({
        message: "Validation failed",
        errors: result.error.flatten().fieldErrors,
      });
    }

    const rsvp = {
      displayName: result.data.displayName,
      additionalGuests: result.data.additionalGuests,
    };
    // Not signed in: stamp the RSVP with this browser's token so the guest
    // can come back and change or cancel it.
    const guest = userId
      ? await addGuestOnce(tenantId, eventId, userId, rsvp)
      : await addGuest(tenantId, eventId, {
          ...rsvp,
          editToken: ensureGuestToken(req, res, eventId),
        });
    if (!guest) {
      // Lost a race with the same user's other request (double tap).
      return res.status(409).json({ message: "You've already RSVP'd to this event" });
    }

    return res.status(201).json(guest);
  }

  // Change a name or the number of plus-ones: a host, or whoever the RSVP
  // belongs to (their account, or the browser that made it).
  if (req.method === "PATCH") {
    const result = UpdateRSVPSchema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({
        message: "Validation failed",
        errors: result.error.flatten().fieldErrors,
      });
    }
    const event = await getEvent(tenantId, eventId);
    if (!event) return res.status(404).json({ message: "Event not found" });

    const { guestId, ...changes } = result.data;
    const allowed =
      canEditEvent(event, session) ||
      (await guestOwnedBy(
        tenantId,
        eventId,
        guestId,
        userId,
        readGuestToken(req.cookies, eventId)
      ));
    if (!allowed) return res.status(404).json({ message: "RSVP not found" });

    const updated = await updateGuest(tenantId, eventId, guestId, changes);
    if (!updated) return res.status(404).json({ message: "RSVP not found" });
    return res.status(200).json(updated);
  }

  if (req.method === "DELETE") {
    const guestToken = readGuestToken(req.cookies, eventId);
    if (!userId && !guestToken) return res.status(401).json({ message: "Not signed in" });

    const guestId = (req.body as { guestId?: unknown } | undefined)?.guestId;
    if (typeof guestId !== "string" || !guestId)
      return res.status(400).json({ message: "guestId required" });

    const event = await getEvent(tenantId, eventId);
    if (!event) return res.status(404).json({ message: "Event not found" });

    const isEditor = canEditEvent(event, session);

    const allowed =
      isEditor || (await guestOwnedBy(tenantId, eventId, guestId, userId, guestToken));
    const deleted = allowed && (await deleteGuest(tenantId, eventId, guestId));
    if (!deleted) return res.status(404).json({ message: "RSVP not found" });
    return res.status(200).json({ success: true });
  }

  res.setHeader("Allow", ["GET", "POST", "PATCH", "DELETE"]);
  return res.status(405).json({ message: `Method ${req.method} not allowed` });
}
