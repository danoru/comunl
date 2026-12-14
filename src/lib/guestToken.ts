// Lets people who aren't signed in come back and change what they added. Each
// browser gets one random token per event in an httpOnly cookie; the RSVP and
// potluck items it creates are stamped with that token, and presenting it
// again is what authorises an edit. Tokens never leave the server in API
// responses.

import { randomBytes } from "crypto";

import { serialize } from "cookie";
import type { NextApiRequest, NextApiResponse } from "next";

const TOKEN_RE = /^[A-Za-z0-9_-]{16,64}$/;

export function guestTokenCookieName(eventId: string): string {
  return `guest_${eventId}`;
}

export function readGuestToken(
  cookies: Partial<Record<string, string>>,
  eventId: string
): string | undefined {
  const value = cookies[guestTokenCookieName(eventId)];
  return value && TOKEN_RE.test(value) ? value : undefined;
}

// Returns this browser's token for the event, issuing the cookie if needed.
export function ensureGuestToken(
  req: NextApiRequest,
  res: NextApiResponse,
  eventId: string
): string {
  const existing = readGuestToken(req.cookies, eventId);
  if (existing) return existing;

  const token = randomBytes(18).toString("base64url");
  const cookie = serialize(guestTokenCookieName(eventId), token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 180,
    path: "/",
  });
  const current = res.getHeader("Set-Cookie");
  const others = Array.isArray(current) ? current : current ? [String(current)] : [];
  res.setHeader("Set-Cookie", [...others, cookie]);
  return token;
}
