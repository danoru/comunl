// Invite links for private events. A private event's link carries its invite
// code (`?invite=<CODE>`), so anyone who was sent the link — by a host or by a
// guest resharing it — gets in without typing the code. Public events keep the
// plain `?invite=true`, which just plays the envelope animation.

import { serialize } from "cookie";

export function inviteCookieName(eventId: string): string {
  return `invite_${eventId}`;
}

// Remembers an unlocked private event on this device for 30 days.
export function inviteCookie(eventId: string, code: string): string {
  return serialize(inviteCookieName(eventId), code.trim().toUpperCase(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 30, // 30 days
    path: `/events/${eventId}`,
  });
}

export function inviteCodeMatches(event: { inviteCode: string | null }, code?: string): boolean {
  return (
    !!event.inviteCode && !!code && event.inviteCode.toUpperCase() === code.trim().toUpperCase()
  );
}

export function inviteUrl(
  origin: string,
  event: { id: string; isPrivate: boolean; inviteCode: string | null }
): string {
  const url = new URL(`/events/${event.id}`, origin);
  url.searchParams.set("invite", event.isPrivate && event.inviteCode ? event.inviteCode : "true");
  return url.toString();
}
