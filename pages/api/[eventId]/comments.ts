import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";
import { z } from "zod";

import { getComments, addComment, deleteComment, getEvent, getGuests } from "../../../src/lib/db";
import { requireEventAccess } from "../../../src/lib/eventAccess";
import { isAllowedImageUrl } from "../../../src/lib/images";
import { notifyEventUpdate } from "../../../src/lib/notify";
import { canEditEvent } from "../../../src/lib/permissions";
import { rateLimit } from "../../../src/lib/rateLimit";
import { getSiteConfig } from "../../../src/models";
import { authOptions } from "../auth/[...nextauth]";

const CreateCommentSchema = z.object({
  displayName: z.string().min(1).max(100),
  body: z.string().min(1, "Comment can't be empty").max(1000),
  imageUrl: z
    .string()
    .refine((v) => !v || isAllowedImageUrl(v), "Must be an uploaded image or an Imgur URL")
    .optional(),
  // Hosts only: post this as an update that is pinned and sent to guests.
  announcement: z.boolean().optional(),
});

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const { eventId } = req.query as { eventId: string };
  const { tenantId } = getSiteConfig();
  const session = await getServerSession(req, res, authOptions);
  const userId = (session as any)?.userId as string | undefined;

  if (req.method === "GET") {
    if (!(await requireEventAccess(req, res, tenantId, eventId))) return;
    const comments = await getComments(tenantId, eventId);
    return res.status(200).json(comments);
  }

  if (req.method === "POST") {
    const event = await requireEventAccess(req, res, tenantId, eventId);
    if (!event) return;
    if (
      !(await rateLimit(req, res, { action: "comment", limit: 10, windowSeconds: 600, userId }))
    ) {
      return;
    }

    const result = CreateCommentSchema.safeParse(req.body);
    if (!result.success) {
      return res.status(400).json({
        message: "Validation failed",
        errors: result.error.flatten().fieldErrors,
      });
    }

    const isAnnouncement = result.data.announcement === true;
    if (isAnnouncement && !canEditEvent(event, session)) {
      return res.status(403).json({ message: "Only hosts can post an update" });
    }

    const comment = await addComment(tenantId, eventId, {
      kind: isAnnouncement ? "announcement" : "comment",
      userId: userId ?? undefined,
      displayName: result.data.displayName,
      userImage: session?.user?.image ?? undefined,
      body: result.data.body,
      imageUrl: result.data.imageUrl || undefined,
    });

    if (isAnnouncement && userId) {
      const guests = await getGuests(tenantId, eventId);
      await notifyEventUpdate(
        tenantId,
        event,
        // Everyone on the list except people who said they can't make it.
        guests
          .filter((g) => g.status !== "declined")
          .map((g) => g.userId)
          .filter((id): id is string => !!id),
        {
          userId,
          name: session?.user?.name ?? result.data.displayName,
          image: session?.user?.image ?? null,
        },
        result.data.body
      );
    }

    return res.status(201).json(comment);
  }

  if (req.method === "DELETE") {
    if (!userId) return res.status(401).json({ message: "Not signed in" });

    const commentId = (req.body as { commentId?: unknown } | undefined)?.commentId;
    if (typeof commentId !== "string" || !commentId)
      return res.status(400).json({ message: "commentId required" });

    // Authors remove their own; hosts and admins can moderate their event.
    const event = await getEvent(tenantId, eventId);
    const canModerate = !!event && canEditEvent(event, session);

    const deleted = await deleteComment(
      tenantId,
      eventId,
      commentId,
      canModerate ? undefined : userId
    );

    if (!deleted) return res.status(404).json({ message: "Comment not found or not yours" });
    return res.status(200).json({ success: true });
  }

  res.setHeader("Allow", ["GET", "POST", "DELETE"]);
  return res.status(405).json({ message: `Method ${req.method} not allowed` });
}
