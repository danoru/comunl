import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";

import { requireEventEditor } from "../../../../src/lib/auth";
import { getItems, addItem, getUser } from "../../../../src/lib/db";
import { requireEventAccess } from "../../../../src/lib/eventAccess";
import { ensureGuestToken } from "../../../../src/lib/guestToken";
import { rateLimit } from "../../../../src/lib/rateLimit";
import { getSiteConfig, CreateItemSchema } from "../../../../src/models";
import { authOptions } from "../../auth/[...nextauth]";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { eventId } = req.query as { eventId: string };
  const { tenantId } = getSiteConfig();
  const session = await getServerSession(req, res, authOptions);
  const userId = (session as any)?.userId as string | undefined;

  if (req.method === "GET") {
    if (!(await requireEventAccess(req, res, tenantId, eventId))) return;
    const items = await getItems(tenantId, eventId);
    return res.status(200).json(items);
  }

  if (req.method === "POST") {
    const event = await requireEventAccess(req, res, tenantId, eventId);
    if (!event) return;
    if (!(await rateLimit(req, res, { action: "item", limit: 30, windowSeconds: 600, userId }))) {
      return;
    }

    const result = CreateItemSchema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({
        message: "Validation failed",
        errors: result.error.flatten().fieldErrors,
      });
    }

    if (result.data.itemType === "host-rec") {
      const auth = await requireEventEditor(req, res, event);
      if (!auth) return;

      const item = await addItem(tenantId, eventId, {
        itemType: "host-rec",
        item: result.data.item,
      });
      return res.status(201).json(item);
    }

    // Whose name goes on it: the one typed in the form (a guest's own, or
    // someone they're adding it for), else the account's, else "Guest".
    let guestName = result.data.guestName?.trim() || "";
    if (!guestName && userId) guestName = (await getUser(userId))?.name ?? "";
    if (!guestName) guestName = "Guest";

    const item = await addItem(tenantId, eventId, {
      ...result.data,
      userId: userId ?? undefined,
      guestName,
      // Not signed in: lets this browser edit or remove the item later.
      editToken: userId ? undefined : ensureGuestToken(req, res, eventId),
    });

    return res.status(201).json(item);
  }

  res.setHeader("Allow", ["GET", "POST"]);
  return res.status(405).json({ message: `Method ${req.method} not allowed` });
}
