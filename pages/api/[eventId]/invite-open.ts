// POST /api/:eventId/invite-open
// The person a host invited by name opened their envelope. Called from the
// envelope's tap rather than on page load, because messaging apps fetch a link
// to build its preview as soon as it is pasted.

import type { NextApiRequest, NextApiResponse } from "next";

import { markInviteOpened } from "../../../src/lib/db";
import { readGuestToken } from "../../../src/lib/guestToken";
import { getSiteConfig } from "../../../src/models";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ message: `Method ${req.method} not allowed` });
  }

  const { eventId } = req.query as { eventId: string };
  const { tenantId } = getSiteConfig();
  const token = readGuestToken(req.cookies, eventId);
  if (token) await markInviteOpened(tenantId, eventId, token);
  return res.status(204).end();
}
