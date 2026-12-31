// Invite links for private events. A private event's link carries its invite
// code (`?invite=<CODE>`), so anyone who was sent the link — by a host or by a
// guest resharing it — gets in without typing the code. Public events keep the
// plain `?invite=true`, which just plays the envelope animation.

import { serialize } from "cookie";

export function inviteCookieName(eventId: string): string {
  return `invite_${eventId}`;
}

// Remembers an unlocked private event on this device for 30 days. The cookie is
// site-wide (its name already carries the event id) so the /api/<eventId>/*
// routes receive it and can apply the same gate as the page.
function inviteCookie(eventId: string, code: string): string {
  return serialize(inviteCookieName(eventId), code.trim().toUpperCase(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 24 * 30, // 30 days
    path: "/",
  });
}

// Set-Cookie values that unlock an event: the cookie itself, plus an expiry
// for the page-scoped cookie older versions set. Left in place, that one would
// be sent first and shadow the new cookie with a possibly outdated code.
export function inviteCookies(eventId: string, code: string): string[] {
  const legacy = serialize(inviteCookieName(eventId), "", {
    httpOnly: true,
    maxAge: 0,
    path: `/events/${eventId}`,
  });
  return [inviteCookie(eventId, code), legacy];
}

export function inviteCodeMatches(event: { inviteCode: string | null }, code?: string): boolean {
  return (
    !!event.inviteCode && !!code && event.inviteCode.toUpperCase() === code.trim().toUpperCase()
  );
}

// A link for one named guest (`?to=<token>`): opening it makes that browser the
// holder of their invitation. See the event page's getServerSideProps.
export function personalInviteUrl(origin: string, eventId: string, token: string): string {
  const url = new URL(`/events/${eventId}`, origin);
  url.searchParams.set("to", token);
  return url.toString();
}

export function inviteUrl(
  origin: string,
  event: { id: string; isPrivate: boolean; inviteCode: string | null }
): string {
  const url = new URL(`/events/${event.id}`, origin);
  url.searchParams.set("invite", event.isPrivate && event.inviteCode ? event.inviteCode : "true");
  return url.toString();
}
