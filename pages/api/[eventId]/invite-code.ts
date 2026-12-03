// POST /api/:eventId/invite-code
// Resets a private event's invite code. Every invite link with the old code
// stops working; guests who RSVP'd while signed in keep access, everyone else
// needs the new link.

import type { NextApiRequest, NextApiResponse } from "next";

import { requireEventEditor } from "../../../src/lib/auth";
import { getEvent, updateEvent } from "../../../src/lib/db";
import { generateInviteCode } from "../../../src/lib/nanoid";
import { getSiteConfig } from "../../../src/models";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ message: "Method not allowed" });
  }

  const { eventId } = req.query as { eventId: string };
  const { tenantId } = getSiteConfig();

  const event = await getEvent(tenantId, eventId);
  if (!event) return res.status(404).json({ message: "Event not found" });

  const auth = await requireEventEditor(req, res, event);
  if (!auth) return;

  if (!event.isPrivate) {
    return res.status(400).json({ message: "Only private events have an invite code" });
  }

  const inviteCode = generateInviteCode();
  const updated = await updateEvent(tenantId, eventId, { inviteCode });
  if (!updated) return res.status(404).json({ message: "Event not found" });
  return res.status(200).json({ inviteCode });
}
