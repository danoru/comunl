import { createHash } from "crypto";

import type { NextApiRequest } from "next";

function clientIp(req: NextApiRequest): string {
  const forwarded = req.headers["x-forwarded-for"];
  const first = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  if (first) return first.split(",")[0].trim();
  return req.socket.remoteAddress ?? "unknown";
}

// Daily-rotating salted hash of a visitor: enough to count repeat visits (or
// repeat requests) within a day, impossible to reverse to an IP or to follow
// across days. The IP itself is never stored anywhere.
export function visitorHash(req: NextApiRequest): string {
  const secret = process.env.NEXTAUTH_SECRET ?? "comunl-analytics";
  const day = new Date().toISOString().slice(0, 10);
  const ua = (req.headers["user-agent"] as string) ?? "";
  return createHash("sha256")
    .update(`${secret}:${day}:${clientIp(req)}:${ua}`)
    .digest("hex");
}
