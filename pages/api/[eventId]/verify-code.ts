// POST /api/:eventId/verify-code
// Validates an invite code and sets a signed cookie so the user
// can view the private event without re-entering the code.

import type { NextApiRequest, NextApiResponse } from "next";

import { getEvent } from "../../../src/lib/db";
import { inviteCodeMatches, inviteCookies } from "../../../src/lib/invite";
import { getSiteConfig } from "../../../src/models";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ message: "Method not allowed" });
  }

  const { eventId } = req.query as { eventId: string };
  const { tenantId } = getSiteConfig();
  const { code } = req.body as { code: string };

  if (!code?.trim()) {
    return res.status(400).json({ message: "Code is required" });
  }

  const event = await getEvent(tenantId, eventId);
  if (!event) return res.status(404).json({ message: "Event not found" });

  if (!inviteCodeMatches(event, code)) {
    return res.status(403).json({ message: "Invalid invite code" });
  }

  res.setHeader("Set-Cookie", inviteCookies(eventId, code));

  return res.status(200).json({ success: true });
}
