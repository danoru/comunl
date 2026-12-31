import { z } from "zod";

export const AdditionalGuestSchema = z.object({
  name: z.string().optional(),
});

// Where someone stands on an event. "invited" is a host's invitation that
// hasn't been answered yet; the other three are the guest's own answer.
export const GuestStatusSchema = z.enum(["going", "maybe", "declined", "invited"]);
export type GuestStatus = z.infer<typeof GuestStatusSchema>;

// The answers a guest can give (everything except the unanswered state).
export const RsvpAnswerSchema = z.enum(["going", "maybe", "declined"]);
export type RsvpAnswer = z.infer<typeof RsvpAnswerSchema>;

export const GuestSchema = z.object({
  tenantId: z.string(),
  eventId: z.string(),
  userId: z.string().nullable().optional(),
  displayName: z.string().min(1, "Name is required"),
  additionalGuests: z.array(AdditionalGuestSchema).default([]),
  totalCount: z.number().int().min(1).default(1),
  // Rows written before statuses existed have no field: they were all "going".
  status: GuestStatusSchema.default("going"),
  // A short message with a "maybe" or "can't make it". Hosts only.
  note: z.string().max(200).optional(),
  // True when a host added this guest on their behalf (someone who is coming
  // but doesn't use the site), rather than the guest RSVPing themselves.
  addedByHost: z.boolean().optional(),
  // True when a host invited this person by name with a link of their own.
  // The link carries `editToken`, so opening it lets them answer without an
  // account and, on a private event, is what lets them in.
  personalInvite: z.boolean().optional(),
  // When the invited person first opened the envelope on their personal link.
  openedAt: z.coerce.date().optional(),
  // Secret that lets a not-signed-in guest edit or cancel this RSVP from the
  // browser that made it (see src/lib/guestToken.ts). Never sent to clients.
  editToken: z.string().optional(),
  // optional() means the inferred Guest type won't require callers to
  // provide createdAt — Zod fills it via .default() at parse time.
  createdAt: z.coerce
    .date()
    .default(() => new Date())
    .optional(),
});

export type Guest = z.infer<typeof GuestSchema>;
export type AdditionalGuest = z.infer<typeof AdditionalGuestSchema>;

// What callers hand the data layer for a new guest row.
export type NewGuest = Omit<
  z.input<typeof GuestSchema>,
  "tenantId" | "eventId" | "totalCount" | "createdAt"
>;

export const SerializedGuestSchema = GuestSchema.omit({ editToken: true }).extend({
  _id: z.string(),
  createdAt: z.string(),
  openedAt: z.string().optional(),
});

export type SerializedGuest = z.infer<typeof SerializedGuestSchema>;

function toIso(value: Date | string): string {
  return value instanceof Date ? value.toISOString() : String(value);
}

export function serializeGuest(doc: Guest & { _id: { toString(): string } }): SerializedGuest {
  const { editToken: _secret, openedAt, ...rest } = doc;
  void _secret;
  return {
    ...rest,
    // Only set when present: getServerSideProps props must be JSON, which has
    // no `undefined`.
    ...(openedAt ? { openedAt: toIso(openedAt) } : {}),
    _id: doc._id.toString(),
    createdAt: doc.createdAt ? toIso(doc.createdAt) : new Date().toISOString(),
  };
}

// Only "going" counts toward the headcount. Older rows have no status.
export function isGoing(guest: { status?: GuestStatus }): boolean {
  return (guest.status ?? "going") === "going";
}

// The guest list as other guests see it: who's going and who's a maybe. Who
// was invited, who said no, notes and invitation details are for the hosts.
export function toPublicGuests(guests: SerializedGuest[]): SerializedGuest[] {
  return guests
    .filter((g) => g.status === "going" || g.status === "maybe")
    .map((g) => {
      const shown = { ...g };
      delete shown.note;
      delete shown.openedAt;
      delete shown.personalInvite;
      return shown;
    });
}

// Schema for POST /api/[eventId]/rsvp
export const CreateGuestSchema = GuestSchema.omit({
  tenantId: true,
  eventId: true,
  totalCount: true,
  createdAt: true,
});

export type CreateGuest = z.infer<typeof CreateGuestSchema>;
