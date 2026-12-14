// Small fixed-window rate limiter backed by MongoDB — no extra service to run.
// One counter document per (action, who, window); the key is the document _id,
// so lookups need no extra index. Signed-in callers are counted by userId,
// everyone else by the daily visitor hash (never by a stored IP).

import type { NextApiRequest, NextApiResponse } from "next";

import { getDb } from "./db";
import { visitorHash } from "./visitor";

interface RateLimitOptions {
  // What is being limited, e.g. "comment". Add a scope such as the event id to
  // limit per event rather than site-wide.
  action: string;
  limit: number;
  windowSeconds: number;
  userId?: string;
}

// Returns true when the request may proceed. Otherwise answers 429 itself.
export async function rateLimit(
  req: NextApiRequest,
  res: NextApiResponse,
  { action, limit, windowSeconds, userId }: RateLimitOptions
): Promise<boolean> {
  const who = userId ? `u:${userId}` : `v:${visitorHash(req)}`;
  const windowMs = windowSeconds * 1000;
  const windowStart = Math.floor(Date.now() / windowMs) * windowMs;
  const key = `${action}:${who}:${windowStart}`;

  let count = 0;
  try {
    const db = await getDb();
    const doc = await db
      .collection<{ _id: string; count: number; expiresAt: Date }>("rateLimits")
      .findOneAndUpdate(
        { _id: key },
        // expiresAt lets a TTL index clear old counters (see scripts/atlas-indexes.js).
        { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(windowStart + windowMs * 2) } },
        { upsert: true, returnDocument: "after" }
      );
    count = doc?.count ?? 0;
  } catch (err) {
    // A limiter outage must never take the feature down with it.
    console.warn("[rateLimit] failed open:", err);
    return true;
  }

  if (count <= limit) return true;

  const retryAfter = Math.max(1, Math.ceil((windowStart + windowMs - Date.now()) / 1000));
  res.setHeader("Retry-After", String(retryAfter));
  res
    .status(429)
    .json({ message: "You're doing that a lot. Give it a few minutes and try again." });
  return false;
}
