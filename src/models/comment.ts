import { z } from "zod";

import { isAllowedImageUrl } from "../lib/images";

export const CommentSchema = z.object({
  tenantId: z.string(),
  eventId: z.string(),
  userId: z.string().nullable().optional(),
  userImage: z.string().nullable().optional(),
  imageUrl: z
    .string()
    .refine((v) => !v || isAllowedImageUrl(v), "Must be an uploaded image or an Imgur URL")
    .nullable()
    .optional(),
  displayName: z.string().min(1),
  body: z.string().min(1, "Comment can't be empty").max(1000),
  // "announcement": an update from a host, pinned above the comments and sent
  // to guests as a notification.
  kind: z.enum(["comment", "announcement"]).default("comment"),
  createdAt: z.coerce.date().default(() => new Date()),
});

export type Comment = z.infer<typeof CommentSchema>;

export const SerializedCommentSchema = CommentSchema.extend({
  _id: z.string(),
  createdAt: z.string(),
});

export type SerializedComment = z.infer<typeof SerializedCommentSchema>;

export function serializeComment(
  doc: Comment & { _id: { toString(): string } }
): SerializedComment {
  return {
    ...doc,
    _id: doc._id.toString(),
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : String(doc.createdAt),
  };
}

// Schema for POST /api/[eventId]/comments
export const CreateCommentSchema = CommentSchema.omit({
  tenantId: true,
  eventId: true,
  createdAt: true,
});

export type CreateComment = z.infer<typeof CreateCommentSchema>;
