import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";
import { z } from "zod";

import {
  getGuests,
  addGuest,
  addGuestOnce,
  findOwnGuest,
  getExistingRSVP,
  getMutualIds,
  getUser,
  hasAttendedHostEvents,
  guestOwnedBy,
  updateGuest,
  deleteGuest,
  getEvent,
  getTenant,
} from "../../../src/lib/db";
import { requireEventAccess } from "../../../src/lib/eventAccess";
import { ensureGuestToken, newGuestToken, readGuestToken } from "../../../src/lib/guestToken";
import { notifyAddedToEvent, notifyEventInvite } from "../../../src/lib/notify";
import { canEditEvent } from "../../../src/lib/permissions";
import { rateLimit } from "../../../src/lib/rateLimit";
import {
  getSiteConfig,
  isMainSite,
  resolveAnonymousGuests,
  RsvpAnswerSchema,
  toPublicGuests,
} from "../../../src/models";
import { authOptions } from "../auth/[...nextauth]";

const CreateRSVPSchema = z.object({
  displayName: z.string().trim().min(1, "Name is required").max(100),
  additionalGuests: z
    .array(z.object({ name: z.string().max(100).optional() }))
    .max(20)
    .default([]),
  // The guest's answer. Left out, it's a plain "going".
  status: RsvpAnswerSchema.default("going"),
  note: z.string().trim().max(200).optional(),
  // Hosts only: add someone who is coming but won't RSVP on the site themselves.
  addedByHost: z.boolean().optional(),
  // With addedByHost: invite them instead of marking them as going. A member
  // is notified and answers in the app; a name gets a link of their own.
  invite: z.boolean().optional(),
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
  status: RsvpAnswerSchema.optional(),
  note: z.string().trim().max(200).optional(),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { eventId } = req.query as { eventId: string };
  const site = getSiteConfig();
  const { tenantId } = site;
  const session = await getServerSession(req, res, authOptions);
  const userId = (session as any)?.userId as string | undefined;

  if (req.method === "GET") {
    const event = await requireEventAccess(req, res, tenantId, eventId);
    if (!event) return;
    const guests = await getGuests(tenantId, eventId);
    // Who was invited and who said no is for the hosts.
    return res.status(200).json(canEditEvent(event, session) ? guests : toPublicGuests(guests));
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
      const asInvite = hostAdd.data.invite === true;
      if (invitedUserId) {
        // Only people this host could have found through the suggestions:
        // members who came to one of their events before, and on the main
        // site their mutual friends (admins: anyone).
        const isAdmin = (session as any)?.isAdmin ?? false;
        const member = await getUser(invitedUserId);
        const known =
          !!member &&
          !!userId &&
          (isAdmin ||
            (await hasAttendedHostEvents(tenantId, { userId, isAdmin }, invitedUserId)) ||
            (isMainSite(site) && (await getMutualIds(tenantId, userId)).includes(invitedUserId)));
        if (!member || !known) return res.status(404).json({ message: "Member not found" });

        const invited = await addGuestOnce(tenantId, eventId, invitedUserId, {
          displayName: member.name,
          additionalGuests: asInvite ? [] : hostAdd.data.additionalGuests,
          status: asInvite ? "invited" : "going",
          addedByHost: true,
        });
        if (!invited) {
          return res.status(409).json({ message: `${member.name} is already on the guest list` });
        }
        const actor = {
          userId: userId!,
          name: session?.user?.name ?? "A host",
          image: session?.user?.image ?? null,
        };
        if (asInvite) await notifyEventInvite(tenantId, event, invitedUserId, actor);
        else await notifyAddedToEvent(tenantId, event, invitedUserId, actor);
        return res.status(201).json(invited);
      }

      if (asInvite) {
        // Someone without an account: they get a link of their own, which the
        // host sends them. The token in it is what lets them answer.
        const inviteToken = newGuestToken();
        const invited = await addGuest(tenantId, eventId, {
          displayName: hostAdd.data.displayName.trim(),
          status: "invited",
          addedByHost: true,
          personalInvite: true,
          editToken: inviteToken,
        });
        return res.status(201).json({ ...invited, inviteToken });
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

    // An invitation waiting for this visitor's answer: one sent to their
    // account, or one a host wrote out by name whose link this browser opened.
    // A host never answers through a guest's link, only as themselves.
    const guestToken = canEditEvent(event, session)
      ? undefined
      : readGuestToken(req.cookies, eventId);
    const [accountRow, tokenRow] = await Promise.all([
      userId ? getExistingRSVP(tenantId, eventId, userId) : null,
      guestToken ? findOwnGuest(tenantId, eventId, undefined, guestToken) : null,
    ]);
    const invitation =
      accountRow?.status === "invited"
        ? accountRow
        : !accountRow && tokenRow?.status === "invited"
          ? tokenRow
          : null;

    // Someone a host invited by name can always answer, signed in or not.
    if (!userId && !allowAnon && !invitation) {
      return res.status(403).json({
        message: "Sign in required to RSVP for this event",
        requires: "auth",
      });
    }

    if (accountRow && accountRow.status !== "invited") {
      return res.status(409).json({
        message: "You've already RSVP'd to this event",
        existing: accountRow,
      });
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
      additionalGuests: result.data.status === "declined" ? [] : result.data.additionalGuests,
      status: result.data.status,
      note: result.data.note || undefined,
    };

    if (invitation) {
      // Answering fills in the row the host made instead of adding a second.
      const answered = await updateGuest(tenantId, eventId, invitation._id, {
        additionalGuests: rsvp.additionalGuests,
        status: rsvp.status,
        note: rsvp.note ?? "",
        // A name-only invitation takes the name the guest confirms, and joins
        // their account if they answer signed in.
        ...(invitation.userId ? {} : { displayName: rsvp.displayName }),
        ...(userId && !invitation.userId ? { claimForUserId: userId } : {}),
      });
      if (!answered) return res.status(404).json({ message: "Invitation not found" });
      return res.status(200).json(answered);
    }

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
    const owned = await guestOwnedBy(
      tenantId,
      eventId,
      guestId,
      userId,
      readGuestToken(req.cookies, eventId)
    );
    if (!owned && !canEditEvent(event, session)) {
      return res.status(404).json({ message: "RSVP not found" });
    }

    // Changing their own name-only RSVP while signed in attaches it to the
    // account, unless the account already has an RSVP here.
    // Never for a host, who may be editing someone else's row.
    const claim =
      owned &&
      !!userId &&
      !canEditEvent(event, session) &&
      !(await getExistingRSVP(tenantId, eventId, userId));

    const updated = await updateGuest(tenantId, eventId, guestId, {
      ...changes,
      ...(claim ? { claimForUserId: userId } : {}),
    });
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
