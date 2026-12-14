// Server-side access check for private events, shared by the event page and
// every /api/[eventId]/* route so the invite gate can't be skipped by calling
// the API directly.

import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";

import { authOptions } from "../../pages/api/auth/[...nextauth]";
import type { SerializedEvent } from "../models";

import { getEvent, getExistingRSVP } from "./db";
import { inviteCodeMatches, inviteCookieName } from "./invite";
import { canEditEvent } from "./permissions";

type GatedEvent = Pick<
  SerializedEvent,
  "id" | "tenantId" | "isPrivate" | "inviteCode" | "createdBy" | "hosts" | "hostUserIds"
>;

// An event is gated only when it is private *and* has a code to unlock it with.
export function isGated(event: Pick<SerializedEvent, "isPrivate" | "inviteCode">): boolean {
  return event.isPrivate && !!event.inviteCode;
}

// Who gets into a private event: anyone holding the invite cookie, hosts and
// admins (they own the code), and signed-in guests who already RSVP'd.
export async function hasEventAccess(
  event: GatedEvent,
  cookieCode: string | undefined,
  session: unknown
): Promise<boolean> {
  if (!isGated(event)) return true;
  if (inviteCodeMatches(event, cookieCode)) return true;
  if (canEditEvent(event, session)) return true;

  const userId = (session as any)?.userId as string | undefined;
  return !!userId && !!(await getExistingRSVP(event.tenantId, event.id, userId));
}

// API guard: loads the event and answers 404 / 403 itself when the caller can't
// see it. Returns the event when access is allowed.
export async function requireEventAccess(
  req: NextApiRequest,
  res: NextApiResponse,
  tenantId: string,
  eventId: string
): Promise<SerializedEvent | null> {
  const event = await getEvent(tenantId, eventId);
  if (!event) {
    res.status(404).json({ message: "Event not found" });
    return null;
  }
  if (!isGated(event)) return event;

  const session = await getServerSession(req, res, authOptions);
  const cookieCode = req.cookies[inviteCookieName(eventId)];
  if (!(await hasEventAccess(event, cookieCode, session))) {
    res.status(403).json({ message: "This event is private", requires: "invite" });
    return null;
  }
  return event;
}
