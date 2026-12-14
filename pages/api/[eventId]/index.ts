import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";

import { requireEventEditor } from "../../../src/lib/auth";
import { getEvent, updateEvent, deleteEvent } from "../../../src/lib/db";
import { requireEventAccess } from "../../../src/lib/eventAccess";
import { generateInviteCode } from "../../../src/lib/nanoid";
import { canEditEvent } from "../../../src/lib/permissions";
import { getSiteConfig, UpdateEventSchema } from "../../../src/models";
import { authOptions } from "../auth/[...nextauth]";

function sameMembers(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id) => b.includes(id));
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { eventId } = req.query as { eventId: string };
  const { tenantId } = getSiteConfig();

  if (req.method === "GET") {
    const event = await requireEventAccess(req, res, tenantId, eventId);
    if (!event) return;

    // The invite code is only for hosts/admins to share — never expose it to
    // anyone who merely knows the 6-char event id.
    const session = await getServerSession(req, res, authOptions);
    const isEditor = canEditEvent(event, session);

    return res.status(200).json(isEditor ? event : { ...event, inviteCode: null });
  }

  if (req.method === "PATCH" || req.method === "DELETE") {
    const event = await getEvent(tenantId, eventId);
    if (!event) return res.status(404).json({ message: "Event not found" });

    const auth = await requireEventEditor(req, res, event);
    if (!auth) return;

    if (req.method === "PATCH") {
      const result = UpdateEventSchema.safeParse(req.body);
      if (!result.success) {
        return res.status(400).json({
          message: "Validation failed",
          errors: result.error.flatten().fieldErrors,
        });
      }
      // Hosts can edit their event, but only admins can feature it.
      const { isFeatured, hosts, ...rest } = result.data;
      if (!auth.isAdmin && isFeatured !== undefined && isFeatured !== event.isFeatured) {
        return res.status(403).json({ message: "Only admins can feature events" });
      }
      const changes: Parameters<typeof updateEvent>[2] = { ...rest };
      if (auth.isAdmin && isFeatured !== undefined) changes.isFeatured = isFeatured;

      // Only the creator or an admin decides who the hosts are — a co-host
      // can't add or remove others (or themselves into sole ownership).
      if (hosts !== undefined) {
        const canManageHosts = auth.isAdmin || event.createdBy === auth.userId;
        if (!canManageHosts && !sameMembers(hosts, event.hosts ?? [])) {
          return res.status(403).json({ message: "Only the event creator can change hosts" });
        }
        // hostUserIds also grants edit rights, so it must follow hosts or a
        // removed host would keep access (also repairs copies that drifted).
        if (canManageHosts) {
          changes.hosts = hosts;
          changes.hostUserIds = hosts;
        }
      }

      // A private event without a code has no lock screen, so make sure one
      // exists the moment an event is switched to private.
      if (rest.isPrivate && !event.inviteCode) changes.inviteCode = generateInviteCode();

      const updated = await updateEvent(tenantId, eventId, changes);
      if (!updated) return res.status(404).json({ message: "Event not found" });
      return res.status(200).json({ success: true });
    }

    const deleted = await deleteEvent(tenantId, eventId);
    if (!deleted) return res.status(404).json({ message: "Event not found" });
    return res.status(200).json({ success: true });
  }

  res.setHeader("Allow", ["GET", "PATCH", "DELETE"]);
  return res.status(405).json({ message: `Method ${req.method} not allowed` });
}
