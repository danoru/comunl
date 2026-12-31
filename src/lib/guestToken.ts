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

export function isGuestToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_RE.test(value);
}

export function newGuestToken(): string {
  return randomBytes(18).toString("base64url");
}

// Set-Cookie value that makes this browser the holder of `token` for the event.
export function guestTokenCookie(eventId: string, token: string): string {
  return serialize(guestTokenCookieName(eventId), token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 180,
    path: "/",
  });
}

// Every event this browser holds a guest token for.
export function readAllGuestTokens(
  cookies: Partial<Record<string, string>>
): { eventId: string; token: string }[] {
  return Object.entries(cookies).flatMap(([name, value]) =>
    name.startsWith("guest_") && isGuestToken(value)
      ? [{ eventId: name.slice("guest_".length), token: value }]
      : []
  );
}

// Returns this browser's token for the event, issuing the cookie if needed.
export function ensureGuestToken(
  req: NextApiRequest,
  res: NextApiResponse,
  eventId: string
): string {
  const existing = readGuestToken(req.cookies, eventId);
  if (existing) return existing;

  const token = newGuestToken();
  const cookie = guestTokenCookie(eventId, token);
  const current = res.getHeader("Set-Cookie");
  const others = Array.isArray(current) ? current : current ? [String(current)] : [];
  res.setHeader("Set-Cookie", [...others, cookie]);
  return token;
}
