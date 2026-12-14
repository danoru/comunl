// Image uploads to Vercel Blob.
//   GET  /api/upload                         → { enabled } (is a Blob store connected?)
//   POST /api/upload?kind=flyer              → signed-in users (event flyers)
//   POST /api/upload?kind=photo&eventId=…    → anyone who can see the event (comment photos)
// The body is the raw image, already shrunk in the browser (src/lib/imageResize.ts).

import { randomBytes } from "crypto";

import { list, put } from "@vercel/blob";
import type { NextApiRequest, NextApiResponse, PageConfig } from "next";
import { getServerSession } from "next-auth/next";

import { requireEventAccess } from "../../src/lib/eventAccess";
import { MAX_UPLOAD_BYTES } from "../../src/lib/images";
import { rateLimit } from "../../src/lib/rateLimit";
import { getSiteConfig } from "../../src/models";

import { authOptions } from "./auth/[...nextauth]";

export const config: PageConfig = { api: { bodyParser: false } };

// Keeps one event from filling the store.
const MAX_PHOTOS_PER_EVENT = 150;

// A Blob store is connected either with a read-write token or, on Vercel,
// through OIDC (in which case the store id is what's present).
function uploadsEnabled(): boolean {
  return !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
}

async function readBody(req: NextApiRequest, limit: number): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > limit) return null;
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

// Trust the bytes, not the Content-Type header.
function sniffImage(buf: Buffer): { ext: string; contentType: string } | null {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { ext: "jpg", contentType: "image/jpeg" };
  }
  if (buf.length > 8 && buf.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) {
    return { ext: "png", contentType: "image/png" };
  }
  if (
    buf.length > 12 &&
    buf.subarray(0, 4).toString("ascii") === "RIFF" &&
    buf.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { ext: "webp", contentType: "image/webp" };
  }
  return null;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method === "GET") {
    return res.status(200).json({ enabled: uploadsEnabled() });
  }
  if (req.method !== "POST") {
    res.setHeader("Allow", ["GET", "POST"]);
    return res.status(405).json({ message: `Method ${req.method} not allowed` });
  }
  if (!uploadsEnabled()) {
    return res.status(503).json({ message: "Image uploads aren't set up on this site yet." });
  }

  const { tenantId } = getSiteConfig();
  const session = await getServerSession(req, res, authOptions);
  const userId = (session as any)?.userId as string | undefined;
  const kind = req.query.kind;

  let folder: string;
  if (kind === "flyer") {
    if (!userId) return res.status(401).json({ message: "Sign in to upload a flyer" });
    folder = `${tenantId}/flyers/${userId}`;
  } else if (kind === "photo") {
    const eventId = typeof req.query.eventId === "string" ? req.query.eventId : "";
    if (!/^[A-Za-z0-9]{4,12}$/.test(eventId)) {
      return res.status(400).json({ message: "eventId required" });
    }
    if (!(await requireEventAccess(req, res, tenantId, eventId))) return;
    folder = `${tenantId}/events/${eventId}`;
  } else {
    return res.status(400).json({ message: "kind must be flyer or photo" });
  }

  if (!(await rateLimit(req, res, { action: "upload", limit: 20, windowSeconds: 3600, userId }))) {
    return;
  }

  const body = await readBody(req, MAX_UPLOAD_BYTES);
  if (!body) return res.status(413).json({ message: "That image is too large." });
  const image = sniffImage(body);
  if (!image) return res.status(400).json({ message: "Only JPEG, PNG or WebP images." });

  try {
    if (kind === "photo") {
      const existing = await list({ prefix: `${folder}/`, limit: MAX_PHOTOS_PER_EVENT + 1 });
      if (existing.blobs.length >= MAX_PHOTOS_PER_EVENT) {
        return res.status(409).json({ message: "This event's photo album is full." });
      }
    }
    const name = `${folder}/${randomBytes(9).toString("base64url")}.${image.ext}`;
    const blob = await put(name, body, { access: "public", contentType: image.contentType });
    return res.status(201).json({ url: blob.url });
  } catch (err) {
    console.error("[upload] failed:", err);
    return res.status(502).json({ message: "Couldn't store that image. Try again." });
  }
}
