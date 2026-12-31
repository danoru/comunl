import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";
import { z } from "zod";

import { requireApiSession } from "../../../../src/lib/auth";
import {
  deleteItem,
  getEvent,
  getItem,
  getUser,
  itemOwnedBy,
  updateItem,
} from "../../../../src/lib/db";
import { requireEventAccess } from "../../../../src/lib/eventAccess";
import { readGuestToken } from "../../../../src/lib/guestToken";
import { canEditEvent } from "../../../../src/lib/permissions";
import { getSiteConfig } from "../../../../src/models";
import { authOptions } from "../../auth/[...nextauth]";

const EditItemSchema = z.object({
  action: z.literal("edit"),
  item: z.string().trim().min(1, "Item name is required").max(120),
  // Who is bringing it. Left out, the name stays as it is; empty clears it.
  guestName: z.string().trim().max(100).optional(),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { eventId, itemId } = req.query as { eventId: string; itemId: string };
  const { tenantId } = getSiteConfig();

  // Rename something, or change whose name is on it: a host (for anyone's
  // item), or whoever added it (their account, or the browser that added it).
  // No sign-in required for the latter.
  if (req.method === "PATCH" && (req.body as { action?: string })?.action === "edit") {
    const parsed = EditItemSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        message: "Validation failed",
        errors: parsed.error.flatten().fieldErrors,
      });
    }
    const event = await getEvent(tenantId, eventId);
    if (!event) return res.status(404).json({ message: "Event not found" });

    const session = await getServerSession(req, res, authOptions);
    const userId = (session as any)?.userId as string | undefined;
    const allowed =
      canEditEvent(event, session) ||
      (await itemOwnedBy(tenantId, eventId, itemId, userId, readGuestToken(req.cookies, eventId)));
    if (!allowed) return res.status(404).json({ message: "Item not found" });

    const { item: name, guestName } = parsed.data;
    if (guestName === undefined) {
      await updateItem(tenantId, eventId, itemId, { item: name });
    } else if (guestName) {
      // The older `submittedBy` field would otherwise still show for old items.
      await updateItem(tenantId, eventId, itemId, { item: name, guestName }, ["submittedBy"]);
    } else {
      await updateItem(tenantId, eventId, itemId, { item: name }, ["guestName", "submittedBy"]);
    }
    const refreshed = await getItem(tenantId, eventId, itemId);
    if (!refreshed) return res.status(404).json({ message: "Item not found" });
    return res.status(200).json(refreshed);
  }

  if (req.method === "PATCH") {
    const auth = await requireApiSession(req, res);
    if (!auth) return;

    const item = await getItem(tenantId, eventId, itemId);
    if (!item) return res.status(404).json({ message: "Item not found" });
    if (item.itemType !== "host-rec") {
      return res.status(400).json({ message: "Only host recommendations can be claimed" });
    }

    const action = (req.body as { action?: string })?.action;

    if (action === "claim") {
      if (!(await requireEventAccess(req, res, tenantId, eventId))) return;
      if (item.userId) {
        return res.status(409).json({ message: "Already claimed" });
      }
      const user = await getUser(auth.userId);
      const updated = await updateItem(
        tenantId,
        eventId,
        itemId,
        { userId: auth.userId, guestName: user?.name ?? "Guest" },
        [],
        // Only if nobody claimed it in the meantime.
        { userId: null }
      );
      if (!updated) return res.status(409).json({ message: "Already claimed" });
      const refreshed = await getItem(tenantId, eventId, itemId);
      return res.status(200).json(refreshed);
    }

    if (action === "unclaim") {
      const event = await getEvent(tenantId, eventId);
      if (!event) return res.status(404).json({ message: "Event not found" });

      if (item.userId !== auth.userId && !canEditEvent(event, auth)) {
        return res.status(403).json({ message: "Not authorized to unclaim" });
      }

      const updated = await updateItem(tenantId, eventId, itemId, {}, ["userId", "guestName"]);
      if (!updated) return res.status(500).json({ message: "Update failed" });
      const refreshed = await getItem(tenantId, eventId, itemId);
      return res.status(200).json(refreshed);
    }

    return res.status(400).json({ message: "Invalid action" });
  }

  if (req.method === "DELETE") {
    const event = await getEvent(tenantId, eventId);
    if (!event) return res.status(404).json({ message: "Event not found" });

    // Hosts can remove anything; guests can remove what they added themselves.
    const session = await getServerSession(req, res, authOptions);
    const userId = (session as any)?.userId as string | undefined;
    const guestToken = readGuestToken(req.cookies, eventId);
    const allowed =
      canEditEvent(event, session) ||
      (await itemOwnedBy(tenantId, eventId, itemId, userId, guestToken));
    if (!allowed) {
      return res
        .status(userId || guestToken ? 403 : 401)
        .json({ message: "Not authorized to remove this item" });
    }

    const deleted = await deleteItem(tenantId, eventId, itemId);
    if (!deleted) return res.status(404).json({ message: "Item not found" });
    return res.status(200).json({ success: true });
  }

  res.setHeader("Allow", ["PATCH", "DELETE"]);
  return res.status(405).json({ message: `Method ${req.method} not allowed` });
}
