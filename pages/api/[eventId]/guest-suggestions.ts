// GET /api/:eventId/guest-suggestions?q=
// Members a host can invite or add straight to the guest list: people with
// accounts who have RSVP'd to this host's events before, and on the main site
// the host's mutual friends. Hosts and admins only.

import type { NextApiRequest, NextApiResponse } from "next";

import { requireEventEditor } from "../../../src/lib/auth";
import { getEvent, getGuestSuggestions, getMutualIds } from "../../../src/lib/db";
import { getSiteConfig, isMainSite } from "../../../src/models";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ message: `Method ${req.method} not allowed` });
  }

  const { eventId } = req.query as { eventId: string };
  const site = getSiteConfig();
  const { tenantId } = site;

  const event = await getEvent(tenantId, eventId);
  if (!event) return res.status(404).json({ message: "Event not found" });

  const auth = await requireEventEditor(req, res, event);
  if (!auth) return;

  const q = typeof req.query.q === "string" ? req.query.q.slice(0, 100) : "";
  const friendIds = isMainSite(site) ? await getMutualIds(tenantId, auth.userId) : [];
  return res.status(200).json(await getGuestSuggestions(tenantId, eventId, auth, q, 8, friendIds));
}
