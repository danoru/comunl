import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";
import { z } from "zod";

import {
  getGuests,
  addGuest,
  getExistingRSVP,
  deleteGuest,
  getEvent,
  getTenant,
} from "../../../src/lib/db";
import { requireEventAccess } from "../../../src/lib/eventAccess";
import { canEditEvent } from "../../../src/lib/permissions";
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

    const guest = await addGuest(tenantId, eventId, {
      userId: userId ?? undefined,
      displayName: result.data.displayName,
      additionalGuests: result.data.additionalGuests,
    });

    return res.status(201).json(guest);
  }

  if (req.method === "DELETE") {
    if (!userId) return res.status(401).json({ message: "Not signed in" });

    const { guestId } = req.body as { guestId: string };
    if (!guestId) return res.status(400).json({ message: "guestId required" });

    const event = await getEvent(tenantId, eventId);
    if (!event) return res.status(404).json({ message: "Event not found" });

    const isEditor = canEditEvent(event, session);

    const deleted = await deleteGuest(tenantId, eventId, guestId, isEditor ? undefined : userId);
    if (!deleted) return res.status(404).json({ message: "RSVP not found" });
    return res.status(200).json({ success: true });
  }

  res.setHeader("Allow", ["GET", "POST", "DELETE"]);
  return res.status(405).json({ message: `Method ${req.method} not allowed` });
}
