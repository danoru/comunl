import { MongoClient, Collection, Document, Filter, Sort, ObjectId } from "mongodb";
import { z } from "zod";

import {
  EventSchema,
  SerializedEvent,
  serializeEvent,
  ItemSchema,
  SerializedItem,
  serializeItem,
  GuestSchema,
  SerializedGuest,
  serializeGuest,
  CommentSchema,
  SerializedComment,
  serializeComment,
  UserSchema,
  SerializedUser,
  serializeUser,
  DatePollSchema,
  SerializedDatePoll,
  serializeDatePoll,
  DatePollVoteSchema,
  SerializedDatePollVote,
  serializeDatePollVote,
  IntentSchema,
  SerializedIntent,
  serializeIntent,
  NotificationSchema,
  SerializedNotification,
  serializeNotification,
  FollowSchema,
  PushSubscriptionSchema,
  PageViewSchema,
  type AdminDashboard,
  type FollowState,
  type LocationStat,
  type Notification,
  type PageView,
  type PathStat,
  type PushSubscription,
  type TrafficDay,
  type Intent,
  type Interested,
  type Event,
  type Item,
  type Guest,
  type NewGuest,
  type Comment,
  type User,
  type DatePoll,
  type DatePollVote,
} from "../models";

let cachedClient: MongoClient | null = null;

const DB_NAME = process.env.MONGODB_DB ?? "comunl";

export async function getClient(): Promise<MongoClient> {
  if (cachedClient) return cachedClient;
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is not set");
  // ignoreUndefined: an `undefined` field is left out of the document instead
  // of being stored as null, which the schemas' optional fields then reject.
  cachedClient = await MongoClient.connect(process.env.MONGODB_URI, { ignoreUndefined: true });
  return cachedClient;
}

export async function getDb() {
  const client = await getClient();
  return client.db(DB_NAME);
}

async function col<T extends Document>(name: string): Promise<Collection<T>> {
  const db = await getDb();
  return db.collection<T>(name);
}

// Ids arrive from URLs and request bodies; a malformed one is "not found",
// not a server error.
function toObjectId(id: unknown): ObjectId | null {
  return typeof id === "string" && ObjectId.isValid(id) ? new ObjectId(id) : null;
}

function parseMany<T>(schema: z.ZodType<T>, docs: unknown[]): T[] {
  return docs.flatMap((doc) => {
    const result = schema.safeParse(doc);
    if (!result.success) {
      console.warn("[db] Validation failed:", result.error.flatten());
      console.warn("[db] Invalid doc _id:", (doc as { _id?: unknown })?._id);
      return [];
    }
    return [result.data];
  });
}
function parseOne<T>(schema: z.ZodType<T>, doc: unknown): T {
  return schema.parse(doc);
}

const withId = <T extends z.ZodRawShape>(schema: z.ZodObject<T>) => schema.extend({ _id: z.any() });

export async function getEvents(
  tenantId: string,
  filter: Filter<Document> = {},
  sort: Sort = { date: -1 }
): Promise<SerializedEvent[]> {
  const c = await col("events");
  const docs = await c
    .find({ ...filter, tenantId, deletedAt: { $exists: false } })
    .sort(sort)
    .toArray();
  return parseMany(withId(EventSchema), docs).map(serializeEvent as any);
}

export interface EventViewer {
  userId?: string;
  isAdmin?: boolean;
}

// Private events are hidden from list queries unless the viewer is an admin,
// the creator, or a host. (The detail page has its own invite-code gate.)
export function eventVisibilityFilter(viewer?: EventViewer): Filter<Document> {
  if (viewer?.isAdmin) return {};
  if (viewer?.userId) {
    return {
      $or: [
        { isPrivate: { $ne: true } },
        { createdBy: viewer.userId },
        { hosts: viewer.userId },
        { hostUserIds: viewer.userId },
      ],
    };
  }
  return { isPrivate: { $ne: true } };
}

export async function getVisibleEvents(
  tenantId: string,
  viewer?: EventViewer,
  filter: Filter<Document> = {},
  sort: Sort = { date: -1 }
): Promise<SerializedEvent[]> {
  // $and, not a spread: both sides can carry their own $or and neither may
  // overwrite the other.
  return getEvents(tenantId, { $and: [filter, eventVisibilityFilter(viewer)] }, sort);
}

export async function getEvent(tenantId: string, eventId: string): Promise<SerializedEvent | null> {
  const c = await col("events");
  const doc = await c.findOne({ id: eventId, tenantId, deletedAt: { $exists: false } });
  if (!doc) return null;
  return serializeEvent(parseOne(withId(EventSchema), doc) as any);
}

export async function getFeaturedEvents(
  tenantId: string,
  viewer?: EventViewer
): Promise<SerializedEvent[]> {
  return getVisibleEvents(tenantId, viewer, { isFeatured: true });
}

export async function createEvent(
  tenantId: string,
  data: Omit<Event, "tenantId">
): Promise<SerializedEvent> {
  const c = await col("events");
  const now = new Date();
  const doc = EventSchema.parse({ ...data, tenantId, createdAt: now, updatedAt: now });
  const _id = new ObjectId();
  await c.insertOne({ _id, ...doc } as any);
  return serializeEvent({ _id, ...doc } as any);
}

export async function updateEvent(
  tenantId: string,
  eventId: string,
  data: Partial<Omit<Event, "tenantId" | "id">>
): Promise<boolean> {
  const c = await col("events");
  const result = await c.updateOne(
    { id: eventId, tenantId },
    { $set: { ...data, updatedAt: new Date() } }
  );
  return result.modifiedCount > 0;
}

export async function deleteEvent(tenantId: string, eventId: string): Promise<boolean> {
  const c = await col("events");
  const result = await c.updateOne({ id: eventId, tenantId }, { $set: { deletedAt: new Date() } });
  return result.modifiedCount > 0;
}

export async function getItems(
  tenantId: string,
  eventId: string,
  filter: Filter<Document> = {}
): Promise<SerializedItem[]> {
  const c = await col("items");
  const docs = await c.find({ ...filter, tenantId, eventId }).toArray();
  return parseMany(withId(ItemSchema), docs).map(serializeItem as any);
}

export async function addItem(
  tenantId: string,
  eventId: string,
  data: Omit<Item, "tenantId" | "eventId">
): Promise<SerializedItem> {
  const c = await col("items");
  const doc = ItemSchema.parse({ ...data, tenantId, eventId });
  const _id = new ObjectId();
  await c.insertOne({ _id, ...doc } as any);
  return serializeItem({ _id, ...doc } as any);
}

export async function deleteItem(
  tenantId: string,
  eventId: string,
  itemId: string
): Promise<boolean> {
  const c = await col("items");
  const _id = toObjectId(itemId);
  if (!_id) return false;
  const result = await c.deleteOne({ _id, tenantId, eventId });
  return result.deletedCount > 0;
}

export async function getItem(
  tenantId: string,
  eventId: string,
  itemId: string
): Promise<SerializedItem | null> {
  const c = await col("items");
  const _id = toObjectId(itemId);
  if (!_id) return null;
  const doc = await c.findOne({ _id, tenantId, eventId });
  if (!doc) return null;
  return serializeItem(parseOne(withId(ItemSchema), doc) as any);
}

export async function updateItem(
  tenantId: string,
  eventId: string,
  itemId: string,
  set: Partial<Omit<Item, "tenantId" | "eventId">>,
  unset: (keyof Item)[] = [],
  // Extra conditions the item must still meet, so check-then-write races
  // (two people claiming at once) resolve to exactly one winner.
  onlyIf: Filter<Document> = {}
): Promise<boolean> {
  const c = await col("items");
  const update: Record<string, unknown> = {};
  if (Object.keys(set).length > 0) update.$set = set;
  if (unset.length > 0) {
    update.$unset = Object.fromEntries(unset.map((k) => [k, ""]));
  }
  if (!update.$set && !update.$unset) return false;
  const _id = toObjectId(itemId);
  if (!_id) return false;
  const result = await c.updateOne({ ...onlyIf, _id, tenantId, eventId }, update);
  return result.modifiedCount > 0;
}

export async function getGuests(tenantId: string, eventId: string): Promise<SerializedGuest[]> {
  const c = await col("guests");
  const docs = await c.find({ tenantId, eventId }).sort({ createdAt: 1 }).toArray();
  return parseMany(withId(GuestSchema), docs).map(serializeGuest as any);
}

// Guest rows by where they stand. Rows written before statuses existed have no
// `status` field and were all "going", so these match on what a row is *not*
// rather than on `status: "going"`.
const IS_GOING: Filter<Document> = { status: { $nin: ["maybe", "declined", "invited"] } };
// Going or maybe: the people an event should plan around.
const IS_EXPECTED: Filter<Document> = { status: { $nin: ["declined", "invited"] } };
// Anyone who has answered, whatever the answer.
const HAS_ANSWERED: Filter<Document> = { status: { $ne: "invited" } };

// Headcount: people who said they're going, with their plus-ones.
export async function getGuestCount(tenantId: string, eventId: string): Promise<number> {
  const c = await col("guests");
  const result = await c
    .aggregate([
      { $match: { tenantId, eventId, ...IS_GOING } },
      { $group: { _id: null, total: { $sum: "$totalCount" } } },
    ])
    .toArray();
  return result[0]?.total ?? 0;
}

// Signed-in RSVP: at most one per person per event, even when two requests
// race (double tap). Returns null when the user already has an RSVP.
export async function addGuestOnce(
  tenantId: string,
  eventId: string,
  userId: string,
  data: Omit<NewGuest, "userId">
): Promise<SerializedGuest | null> {
  const c = await col("guests");
  const totalCount = 1 + (data.additionalGuests?.length ?? 0);
  const doc = GuestSchema.parse({ ...data, userId, tenantId, eventId, totalCount });
  const result = await c.updateOne(
    { tenantId, eventId, userId },
    { $setOnInsert: doc as any },
    { upsert: true }
  );
  if (!result.upsertedId) return null;
  return serializeGuest({ _id: result.upsertedId, ...doc } as any);
}

export async function addGuest(
  tenantId: string,
  eventId: string,
  data: NewGuest
): Promise<SerializedGuest> {
  const c = await col("guests");
  const totalCount = 1 + (data.additionalGuests?.length ?? 0);
  const doc = GuestSchema.parse({ ...data, tenantId, eventId, totalCount });
  const _id = new ObjectId();
  await c.insertOne({ _id, ...doc } as any);
  return serializeGuest({ _id, ...doc } as any);
}

// Who may change an RSVP besides a host: the signed-in user it belongs to, or
// the browser holding the token it was created with.
function ownerFilter(userId?: string, editToken?: string): Filter<Document> | null {
  const or: Filter<Document>[] = [];
  if (userId) or.push({ userId });
  if (editToken) or.push({ editToken });
  return or.length > 0 ? { $or: or } : null;
}

export async function findOwnGuest(
  tenantId: string,
  eventId: string,
  userId?: string,
  editToken?: string
): Promise<SerializedGuest | null> {
  const owner = ownerFilter(userId, editToken);
  if (!owner) return null;
  const c = await col("guests");
  const doc = await c.findOne({ tenantId, eventId, ...owner });
  if (!doc) return null;
  return serializeGuest(parseOne(withId(GuestSchema), doc) as any);
}

export async function guestOwnedBy(
  tenantId: string,
  eventId: string,
  guestId: string,
  userId?: string,
  editToken?: string
): Promise<boolean> {
  const _id = toObjectId(guestId);
  const owner = ownerFilter(userId, editToken);
  if (!_id || !owner) return false;
  const c = await col("guests");
  return !!(await c.findOne({ _id, tenantId, eventId, ...owner }, { projection: { _id: 1 } }));
}

export async function updateGuest(
  tenantId: string,
  eventId: string,
  guestId: string,
  data: Partial<Pick<Guest, "displayName" | "additionalGuests" | "status" | "note">> & {
    // Attach the row to an account (a guest answering a personal invite while
    // signed in). Only ever set on a row that has no account yet.
    claimForUserId?: string;
  }
): Promise<SerializedGuest | null> {
  const _id = toObjectId(guestId);
  if (!_id) return null;
  const c = await col("guests");
  const set: Record<string, unknown> = {};
  const unset: Record<string, ""> = {};
  if (data.displayName !== undefined) set.displayName = data.displayName;
  if (data.status !== undefined) set.status = data.status;
  if (data.note !== undefined) {
    if (data.note) set.note = data.note;
    else unset.note = "";
  }
  // Someone who isn't coming brings no one.
  const additionalGuests = data.status === "declined" ? [] : data.additionalGuests;
  if (additionalGuests !== undefined) {
    set.additionalGuests = additionalGuests;
    set.totalCount = 1 + additionalGuests.length;
  }
  const update: Record<string, unknown> = {};
  if (Object.keys(set).length > 0) update.$set = set;
  if (Object.keys(unset).length > 0) update.$unset = unset;
  if (update.$set || update.$unset) await c.updateOne({ _id, tenantId, eventId }, update);
  if (data.claimForUserId) {
    await c.updateOne(
      { _id, tenantId, eventId, userId: null },
      { $set: { userId: data.claimForUserId } }
    );
  }
  const doc = await c.findOne({ _id, tenantId, eventId });
  if (!doc) return null;
  return serializeGuest(parseOne(withId(GuestSchema), doc) as any);
}

// ── Personal invitations ────────────────────────────────────────────────────

// Does this guest token belong to someone a host invited by name? That link is
// what lets them into a private event.
export async function hasPersonalInvite(
  tenantId: string,
  eventId: string,
  token: string | undefined
): Promise<boolean> {
  if (!token) return false;
  const c = await col("guests");
  return !!(await c.findOne(
    { tenantId, eventId, editToken: token, personalInvite: true },
    { projection: { _id: 1 } }
  ));
}

// The invited person opened their envelope. Recorded once.
export async function markInviteOpened(
  tenantId: string,
  eventId: string,
  token: string
): Promise<void> {
  const c = await col("guests");
  await c.updateOne(
    { tenantId, eventId, editToken: token, personalInvite: true, openedAt: { $exists: false } },
    { $set: { openedAt: new Date() } }
  );
}

// Guest id → link token for every personal invitation on an event. Hosts only:
// the token is what the invited person's link is made of.
export async function getPersonalInviteTokens(
  tenantId: string,
  eventId: string
): Promise<Record<string, string>> {
  const c = await col("guests");
  const docs = await c
    .find({ tenantId, eventId, personalInvite: true, editToken: { $type: "string" } })
    .project({ editToken: 1 })
    .toArray();
  return Object.fromEntries(docs.map((d) => [d._id.toString(), d.editToken as string]));
}

// Someone who RSVP'd by name has since signed in on the same browser: attach
// those RSVPs, and what they said they'd bring, to the account. Skips events
// where the account already has an RSVP, and personal invitations: holding
// someone's link isn't proof of being them, so those join an account only when
// the guest answers or edits while signed in (see the RSVP API).
export async function claimGuestRows(
  tenantId: string,
  userId: string,
  held: { eventId: string; token: string }[]
): Promise<number> {
  if (held.length === 0) return 0;
  const [guests, items] = await Promise.all([col("guests"), col("items")]);
  let claimed = 0;
  for (const { eventId, token } of held.slice(0, 50)) {
    if (await guests.findOne({ tenantId, eventId, userId }, { projection: { _id: 1 } })) continue;
    const result = await guests.updateOne(
      { tenantId, eventId, editToken: token, userId: null, personalInvite: { $ne: true } },
      { $set: { userId } }
    );
    if (result.modifiedCount === 0) continue;
    claimed += 1;
    await items.updateMany(
      { tenantId, eventId, editToken: token, userId: null },
      { $set: { userId } }
    );
  }
  return claimed;
}

export async function getOwnItemIds(
  tenantId: string,
  eventId: string,
  userId?: string,
  editToken?: string
): Promise<string[]> {
  const owner = ownerFilter(userId, editToken);
  if (!owner) return [];
  const c = await col("items");
  const docs = await c
    .find({ tenantId, eventId, itemType: { $ne: "host-rec" }, ...owner })
    .project({ _id: 1 })
    .toArray();
  return docs.map((d) => d._id.toString());
}

export async function itemOwnedBy(
  tenantId: string,
  eventId: string,
  itemId: string,
  userId?: string,
  editToken?: string
): Promise<boolean> {
  const _id = toObjectId(itemId);
  const owner = ownerFilter(userId, editToken);
  if (!_id || !owner) return false;
  const c = await col("items");
  return !!(await c.findOne(
    { _id, tenantId, eventId, itemType: { $ne: "host-rec" }, ...owner },
    { projection: { _id: 1 } }
  ));
}

export interface GuestSuggestion {
  userId: string;
  name: string;
  handle: string | null;
  image: string | null;
  // How many of the host's events this person has RSVP'd to.
  events: number;
  // A mutual follow of the host.
  friend: boolean;
}

// People with accounts who have come to this host's events before (admins:
// anyone who has RSVP'd to anything), minus whoever is already on this event's
// list. Powers the "add a guest" autofill on the event admin page.
export async function getGuestSuggestions(
  tenantId: string,
  eventId: string,
  host: { userId: string; isAdmin: boolean },
  query = "",
  limit = 8,
  // The host's mutual friends, who can be invited without having come before.
  friendIds: string[] = []
): Promise<GuestSuggestion[]> {
  const [events, guests, users] = await Promise.all([col("events"), col("guests"), col("users")]);

  const eventFilter: Filter<Document> = { tenantId, deletedAt: { $exists: false } };
  if (!host.isAdmin) {
    eventFilter.$or = [
      { createdBy: host.userId },
      { hosts: host.userId },
      { hostUserIds: host.userId },
    ];
  }
  const eventIds = (await events.find(eventFilter).project({ id: 1 }).toArray()).map((e) => e.id);
  if (eventIds.length === 0 && friendIds.length === 0) return [];

  const [counts, already] = await Promise.all([
    guests
      .aggregate([
        {
          $match: {
            tenantId,
            eventId: { $in: eventIds },
            userId: { $type: "string" },
            ...IS_EXPECTED,
          },
        },
        { $group: { _id: "$userId", events: { $addToSet: "$eventId" } } },
        { $project: { events: { $size: "$events" } } },
      ])
      .toArray(),
    guests.distinct("userId", { tenantId, eventId, userId: { $type: "string" } }),
  ]);
  const onList = new Set<string>(already as string[]);
  const eventCount = new Map<string, number>(
    counts.filter((c) => !onList.has(c._id) && c._id !== host.userId).map((c) => [c._id, c.events])
  );
  const friends = new Set(friendIds);
  for (const id of friends) {
    if (!onList.has(id) && id !== host.userId && !eventCount.has(id)) eventCount.set(id, 0);
  }
  if (eventCount.size === 0) return [];

  const userFilter: Filter<Document> = { userId: { $in: [...eventCount.keys()] } };
  const q = query.trim();
  if (q) userFilter.name = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  const docs = await users
    .find(userFilter)
    .project({ userId: 1, name: 1, handle: 1, image: 1 })
    .toArray();

  return docs
    .map((u) => ({
      userId: u.userId as string,
      name: (u.name as string) ?? "Guest",
      handle: (u.handle as string | undefined) ?? null,
      image: (u.image as string | undefined) ?? null,
      events: eventCount.get(u.userId) ?? 0,
      friend: friends.has(u.userId),
    }))
    .sort((a, b) => b.events - a.events || a.name.localeCompare(b.name))
    .slice(0, limit);
}

// Has this member RSVP'd to any event the host runs?
export async function hasAttendedHostEvents(
  tenantId: string,
  host: { userId: string; isAdmin: boolean },
  memberUserId: string
): Promise<boolean> {
  const [events, guests] = await Promise.all([col("events"), col("guests")]);
  const eventIds = (
    await events
      .find({
        tenantId,
        deletedAt: { $exists: false },
        $or: [{ createdBy: host.userId }, { hosts: host.userId }, { hostUserIds: host.userId }],
      })
      .project({ id: 1 })
      .toArray()
  ).map((e) => e.id);
  if (eventIds.length === 0) return false;
  return !!(await guests.findOne(
    { tenantId, eventId: { $in: eventIds }, userId: memberUserId, ...IS_EXPECTED },
    { projection: { _id: 1 } }
  ));
}

export interface AdminUserRow {
  userId: string;
  name: string;
  email: string;
  handle: string | null;
  image: string | null;
  city: string | null;
  state: string | null;
  profileVisibility: string;
  createdAt: string;
  lastSeenAt: string;
  rsvps: number;
  hosted: number;
}

// Every member of a tenant, for the admin user list.
export async function getAdminUsers(tenantId: string): Promise<AdminUserRow[]> {
  const [users, guests, events] = await Promise.all([col("users"), col("guests"), col("events")]);
  const [docs, rsvpAgg, hostedAgg] = await Promise.all([
    users.find({ tenantId }).sort({ createdAt: -1 }).limit(2000).toArray(),
    guests
      .aggregate([
        { $match: { tenantId, userId: { $type: "string" }, ...HAS_ANSWERED } },
        { $group: { _id: "$userId", n: { $sum: 1 } } },
      ])
      .toArray(),
    events
      .aggregate([
        { $match: { tenantId, deletedAt: { $exists: false }, createdBy: { $type: "string" } } },
        { $group: { _id: "$createdBy", n: { $sum: 1 } } },
      ])
      .toArray(),
  ]);
  const rsvps = new Map<string, number>(rsvpAgg.map((r) => [r._id, r.n]));
  const hosted = new Map<string, number>(hostedAgg.map((r) => [r._id, r.n]));
  const iso = (value: unknown) =>
    value instanceof Date ? value.toISOString() : value ? String(value) : "";

  return docs.map((u) => ({
    userId: u.userId,
    name: u.name ?? "—",
    email: u.email ?? "—",
    handle: u.handle ?? null,
    image: u.image ?? null,
    city: u.city ?? null,
    state: u.state ?? null,
    profileVisibility: u.profileVisibility ?? "mutual",
    createdAt: iso(u.createdAt),
    lastSeenAt: iso(u.updatedAt),
    rsvps: rsvps.get(u.userId) ?? 0,
    hosted: hosted.get(u.userId) ?? 0,
  }));
}

export async function deleteGuest(
  tenantId: string,
  eventId: string,
  guestId: string,
  userId?: string
): Promise<boolean> {
  const c = await col("guests");
  const _id = toObjectId(guestId);
  if (!_id) return false;
  const filter: any = { _id, tenantId, eventId };
  if (userId) filter.userId = userId;
  const result = await c.deleteOne(filter);
  return result.deletedCount > 0;
}

export async function getExistingRSVP(
  tenantId: string,
  eventId: string,
  userId: string
): Promise<SerializedGuest | null> {
  const c = await col("guests");
  const doc = await c.findOne({ tenantId, eventId, userId });
  if (!doc) return null;
  return serializeGuest(parseOne(withId(GuestSchema), doc) as any);
}

export async function getComments(tenantId: string, eventId: string): Promise<SerializedComment[]> {
  const c = await col("comments");
  const docs = await c.find({ tenantId, eventId }).sort({ createdAt: 1 }).toArray();
  return parseMany(withId(CommentSchema), docs).map(serializeComment as any);
}

export async function getPhotos(tenantId: string, eventId: string): Promise<SerializedComment[]> {
  const c = await col("comments");
  const docs = await c
    .find({ tenantId, eventId, imageUrl: { $exists: true, $ne: null } })
    .sort({ createdAt: 1 })
    .toArray();
  return parseMany(withId(CommentSchema), docs).map(serializeComment as any);
}

export async function addComment(
  tenantId: string,
  eventId: string,
  data: Omit<Comment, "tenantId" | "eventId" | "createdAt">
): Promise<SerializedComment> {
  const c = await col("comments");
  const doc = CommentSchema.parse({ ...data, tenantId, eventId });
  const _id = new ObjectId();
  await c.insertOne({ _id, ...doc } as any);
  return serializeComment({ _id, ...doc } as any);
}

export async function deleteComment(
  tenantId: string,
  eventId: string,
  commentId: string,
  userId?: string
): Promise<boolean> {
  const c = await col("comments");
  const _id = toObjectId(commentId);
  if (!_id) return false;
  const filter: any = { _id, tenantId, eventId };
  if (userId) filter.userId = userId;
  const result = await c.deleteOne(filter);
  return result.deletedCount > 0;
}

export async function getUser(userId: string): Promise<SerializedUser | null> {
  const c = await col("users");
  const doc = await c.findOne({ userId });
  if (!doc) return null;
  return serializeUser(parseOne(withId(UserSchema), doc) as any);
}

// Called on every sign-in. Only what the identity provider owns (email, avatar)
// and the tenant are refreshed; anything the user can edit themselves (name,
// notification and dietary preferences) is written once, on first sign-in, so
// signing in again never wipes their changes.
export async function upsertUser(data: User): Promise<SerializedUser> {
  const c = await col("users");
  const now = new Date();
  const user = UserSchema.parse({ ...data, updatedAt: now });

  const refreshed: Record<string, unknown> = {
    email: user.email,
    tenantId: user.tenantId,
    updatedAt: now,
  };
  if (user.image) refreshed.image = user.image;

  if (await c.findOne({ userId: user.userId })) {
    await c.updateOne({ userId: user.userId }, { $set: refreshed });
    await ensureUserHandle(user.userId);
  } else {
    // New users are inserted *with* a handle: the (tenantId, handle) unique
    // index would reject a second handle-less user in the same tenant.
    await claimHandle(c, user.tenantId, user.email, (handle) =>
      c.updateOne(
        { userId: user.userId },
        {
          $set: refreshed,
          $setOnInsert: {
            name: user.name,
            notificationPreferences: user.notificationPreferences,
            handle,
            createdAt: user.createdAt ?? now,
          },
        },
        { upsert: true }
      )
    );
  }

  const updated = await c.findOne({ userId: user.userId });
  return serializeUser(parseOne(withId(UserSchema), updated) as any);
}

// Tries handles derived from the email local-part, suffixed on collision
// (same rule as scripts/migrate-social.ts), until `write` succeeds with one.
async function claimHandle(
  c: Collection<Document>,
  tenantId: string,
  email: string,
  write: (handle: string) => Promise<unknown>
): Promise<void> {
  const local = email.split("@")[0] ?? "";
  const base = local.toLowerCase().replace(/[^a-z0-9]/g, "") || "user";

  for (let n = 1; n <= 50; n++) {
    const candidate = n === 1 ? base : `${base}${n}`;
    if (await c.findOne({ tenantId, handle: candidate })) continue;
    try {
      await write(candidate);
      return;
    } catch (e: any) {
      // Lost a race for this handle against the unique index — try the next.
      if (e?.code !== 11000) throw e;
    }
  }
  throw new Error(`Could not find a free handle for ${base}`);
}

// Gives an existing user a profile handle if they don't have one yet. Without
// a handle a user has no profile page and can't be followed.
export async function ensureUserHandle(userId: string): Promise<string | null> {
  const c = await col("users");
  const doc = await c.findOne({ userId });
  if (!doc) return null;
  if (typeof doc.handle === "string" && doc.handle.length > 0) return doc.handle;

  // Only claim one if the user is still handle-less (concurrent sign-ins).
  await claimHandle(c, doc.tenantId, String(doc.email ?? ""), (handle) =>
    c.updateOne({ userId, handle: { $in: [null, ""] } }, { $set: { handle } })
  );
  const current = await c.findOne({ userId });
  return typeof current?.handle === "string" ? current.handle : null;
}

export async function updateUser(
  userId: string,
  data: Partial<Pick<User, "name" | "phone" | "city" | "state" | "dietaryPreferences">>
): Promise<boolean> {
  const c = await col("users");
  const result = await c.updateOne({ userId }, { $set: { ...data, updatedAt: new Date() } });
  return result.modifiedCount > 0;
}

export async function getDietaryAlerts(tenantId: string, eventId: string): Promise<string[]> {
  const guestCol = await col("guests");
  const guests = await guestCol
    .find({ tenantId, eventId, userId: { $exists: true, $ne: null }, ...IS_EXPECTED })
    .toArray();

  const userIds = [...new Set(guests.map((g) => g.userId).filter(Boolean))];
  if (userIds.length === 0) return [];

  const userCol = await col("users");
  const users = await userCol.find({ userId: { $in: userIds } }).toArray();

  const all = users.flatMap((u) => {
    const prefs = u.dietaryPreferences;
    if (!prefs) return [];
    if (typeof prefs === "string")
      return prefs
        .split(",")
        .map((s: string) => s.trim())
        .filter(Boolean);
    if (Array.isArray(prefs)) return prefs as string[];
    return [];
  });

  return [...new Set(all)].sort();
}

export async function getDatePoll(
  tenantId: string,
  eventId: string
): Promise<SerializedDatePoll | null> {
  const c = await col("datePolls");
  const doc = await c.findOne({ tenantId, eventId });
  if (!doc) return null;
  return serializeDatePoll(parseOne(withId(DatePollSchema), doc) as any);
}

export async function createDatePoll(
  tenantId: string,
  eventId: string,
  data: Omit<DatePoll, "tenantId" | "eventId" | "createdAt" | "updatedAt">
): Promise<SerializedDatePoll> {
  const c = await col("datePolls");
  const doc = DatePollSchema.parse({ ...data, tenantId, eventId });
  const _id = new ObjectId();
  await c.insertOne({ _id, ...doc } as any);
  return serializeDatePoll({ _id, ...doc } as any);
}

export async function updateDatePoll(
  tenantId: string,
  eventId: string,
  data: Partial<Pick<DatePoll, "options" | "status" | "lockedOptionId" | "allowMaybe">>
): Promise<boolean> {
  const c = await col("datePolls");
  const result = await c.updateOne(
    { tenantId, eventId },
    { $set: { ...data, updatedAt: new Date() } }
  );
  return result.modifiedCount > 0;
}

export async function getDatePollVotes(
  tenantId: string,
  eventId: string
): Promise<SerializedDatePollVote[]> {
  const c = await col("datePollVotes");
  const docs = await c.find({ tenantId, eventId }).sort({ createdAt: 1 }).toArray();
  return parseMany(withId(DatePollVoteSchema), docs).map(serializeDatePollVote as any);
}

export async function upsertDatePollVote(
  tenantId: string,
  eventId: string,
  data: Omit<DatePollVote, "tenantId" | "eventId" | "createdAt" | "updatedAt">
): Promise<{ vote: SerializedDatePollVote; created: boolean }> {
  const c = await col("datePollVotes");
  const now = new Date();
  const rest: Partial<DatePollVote> = DatePollVoteSchema.parse({ ...data, tenantId, eventId });
  delete rest.createdAt;
  delete rest.updatedAt;
  const result = await c.updateOne(
    { tenantId, eventId, participantKey: data.participantKey },
    { $set: { ...rest, updatedAt: now }, $setOnInsert: { createdAt: now } },
    { upsert: true }
  );
  const doc = await c.findOne({ tenantId, eventId, participantKey: data.participantKey });
  return {
    vote: serializeDatePollVote(parseOne(withId(DatePollVoteSchema), doc) as any),
    created: result.upsertedCount > 0,
  };
}

export async function deleteDatePollVote(
  tenantId: string,
  eventId: string,
  participantKey: string
): Promise<boolean> {
  const c = await col("datePollVotes");
  const result = await c.deleteOne({ tenantId, eventId, participantKey });
  return result.deletedCount > 0;
}

// Feed: open + converted (social proof), non-expired, newest first. Friends-
// visibility intents show only to mutuals (pass the viewer's mutualIds).
export async function getIntents(
  tenantId: string,
  viewerUserId: string,
  limit = 50,
  mutualIds: string[] = []
): Promise<SerializedIntent[]> {
  const c = await col("intents");
  const docs = await c
    .find({
      tenantId,
      status: { $in: ["open", "converted"] },
      expiresAt: { $gt: new Date() },
      $or: [
        { visibility: "public" },
        { visibility: "friends", userId: { $in: mutualIds } },
        { userId: viewerUserId },
      ],
    })
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray();
  return parseMany(withId(IntentSchema), docs).map(serializeIntent as any);
}

// One person's open rallies, for their profile. Friends-only rallies are
// included only when the viewer is the owner or a mutual friend.
export async function getUserIntents(
  tenantId: string,
  ownerUserId: string,
  includeFriendsOnly: boolean,
  limit = 50
): Promise<SerializedIntent[]> {
  const c = await col("intents");
  const filter: Filter<Document> = {
    tenantId,
    userId: ownerUserId,
    status: "open",
    expiresAt: { $gt: new Date() },
  };
  if (!includeFriendsOnly) filter.visibility = "public";
  const docs = await c.find(filter).sort({ createdAt: -1 }).limit(limit).toArray();
  return parseMany(withId(IntentSchema), docs).map(serializeIntent as any);
}

export async function getIntent(
  tenantId: string,
  intentId: string
): Promise<SerializedIntent | null> {
  const c = await col("intents");
  const doc = await c.findOne({ tenantId, id: intentId });
  if (!doc) return null;
  return serializeIntent(parseOne(withId(IntentSchema), doc) as any);
}

export async function createIntent(
  tenantId: string,
  data: Omit<Intent, "tenantId" | "createdAt" | "updatedAt" | "expiresAt">
): Promise<SerializedIntent> {
  const c = await col("intents");
  const doc = IntentSchema.parse({ ...data, tenantId });
  const _id = new ObjectId();
  await c.insertOne({ _id, ...doc } as any);
  return serializeIntent({ _id, ...doc } as any);
}

export async function updateIntent(
  tenantId: string,
  intentId: string,
  data: Partial<
    Pick<
      Intent,
      "activity" | "details" | "place" | "link" | "timeframe" | "status" | "convertedEventId"
    >
  >
): Promise<boolean> {
  const c = await col("intents");
  const result = await c.updateOne(
    { tenantId, id: intentId },
    { $set: { ...data, updatedAt: new Date() } }
  );
  return result.modifiedCount > 0;
}

export async function deleteIntent(tenantId: string, intentId: string): Promise<boolean> {
  const c = await col("intents");
  const result = await c.deleteOne({ tenantId, id: intentId });
  return result.deletedCount > 0;
}

export async function addIntentInterest(
  tenantId: string,
  intentId: string,
  interested: Interested
): Promise<boolean> {
  const c = await col("intents");
  const result = await c.updateOne(
    { tenantId, id: intentId, status: "open", "interested.userId": { $ne: interested.userId } },
    { $push: { interested: interested as any }, $set: { updatedAt: new Date() } }
  );
  return result.modifiedCount > 0;
}

export async function removeIntentInterest(
  tenantId: string,
  intentId: string,
  userId: string
): Promise<boolean> {
  const c = await col("intents");
  const result = await c.updateOne(
    { tenantId, id: intentId },
    { $pull: { interested: { userId } as any }, $set: { updatedAt: new Date() } }
  );
  return result.modifiedCount > 0;
}

// Cheap in-handler abuse caps (no vendor rate-limit infra at this scale).
export async function countOpenIntents(tenantId: string, userId: string): Promise<number> {
  const c = await col("intents");
  return c.countDocuments({ tenantId, userId, status: "open" });
}

export async function countRecentIntents(
  tenantId: string,
  userId: string,
  since: Date
): Promise<number> {
  const c = await col("intents");
  return c.countDocuments({ tenantId, userId, createdAt: { $gte: since } });
}

export async function getUserByHandle(
  tenantId: string,
  handle: string
): Promise<SerializedUser | null> {
  const c = await col("users");
  const doc = await c.findOne({ tenantId, handle: handle.toLowerCase() });
  if (!doc) return null;
  return serializeUser(parseOne(withId(UserSchema), doc) as any);
}

// ── Follows (friends = mutual follow) ───────────────────────────────────────

export async function followUser(
  tenantId: string,
  followerId: string,
  followeeId: string
): Promise<boolean> {
  const c = await col("follows");
  const doc = FollowSchema.parse({ tenantId, followerId, followeeId });
  const result = await c.updateOne(
    { tenantId, followerId, followeeId },
    { $setOnInsert: doc },
    { upsert: true }
  );
  return result.upsertedCount > 0;
}

export async function unfollowUser(
  tenantId: string,
  followerId: string,
  followeeId: string
): Promise<boolean> {
  const c = await col("follows");
  const result = await c.deleteOne({ tenantId, followerId, followeeId });
  return result.deletedCount > 0;
}

export async function getFollowState(
  tenantId: string,
  viewerId: string,
  targetId: string
): Promise<FollowState> {
  const c = await col("follows");
  const [following, followedBy] = await Promise.all([
    c.findOne({ tenantId, followerId: viewerId, followeeId: targetId }),
    c.findOne({ tenantId, followerId: targetId, followeeId: viewerId }),
  ]);
  return { following: !!following, followedBy: !!followedBy };
}

// Two indexed queries, intersected in app code — fine at friends scale.
export async function getMutualIds(tenantId: string, userId: string): Promise<string[]> {
  const c = await col("follows");
  const [followees, followers] = await Promise.all([
    c.find({ tenantId, followerId: userId }).project({ followeeId: 1 }).toArray(),
    c.find({ tenantId, followeeId: userId }).project({ followerId: 1 }).toArray(),
  ]);
  const followerSet = new Set(followers.map((f) => f.followerId));
  return followees.map((f) => f.followeeId).filter((id) => followerSet.has(id));
}

// ── Notifications ───────────────────────────────────────────────────────────

export async function addNotifications(
  tenantId: string,
  notifications: Omit<Notification, "tenantId" | "readAt" | "createdAt">[]
): Promise<void> {
  if (notifications.length === 0) return;
  const c = await col("notifications");
  const docs = notifications.map((n) => ({
    _id: new ObjectId(),
    ...NotificationSchema.parse({ ...n, tenantId }),
  }));
  await c.insertMany(docs as any);
}

export async function getNotifications(
  tenantId: string,
  userId: string,
  limit = 30
): Promise<SerializedNotification[]> {
  const c = await col("notifications");
  const docs = await c.find({ tenantId, userId }).sort({ createdAt: -1 }).limit(limit).toArray();
  return parseMany(withId(NotificationSchema), docs).map(serializeNotification as any);
}

export async function getUnreadNotificationCount(
  tenantId: string,
  userId: string
): Promise<number> {
  const c = await col("notifications");
  return c.countDocuments({ tenantId, userId, readAt: null });
}

export async function markNotificationsRead(tenantId: string, userId: string): Promise<void> {
  const c = await col("notifications");
  await c.updateMany({ tenantId, userId, readAt: null }, { $set: { readAt: new Date() } });
}

// ── Push subscriptions ──────────────────────────────────────────────────────

export async function upsertPushSubscription(
  tenantId: string,
  data: Omit<PushSubscription, "tenantId" | "createdAt">
): Promise<void> {
  const c = await col("pushSubscriptions");
  const doc = PushSubscriptionSchema.parse({ ...data, tenantId });
  const { createdAt, ...rest } = doc;
  await c.updateOne(
    { tenantId, endpoint: doc.endpoint },
    { $set: rest, $setOnInsert: { createdAt } },
    { upsert: true }
  );
}

// Without a userId this prunes a dead endpoint for whoever owned it (send
// path); with one, a user can only remove their own subscription.
export async function deletePushSubscription(
  tenantId: string,
  endpoint: string,
  userId?: string
): Promise<boolean> {
  const c = await col("pushSubscriptions");
  const result = await c.deleteMany({ tenantId, endpoint, ...(userId ? { userId } : {}) });
  return result.deletedCount > 0;
}

export async function getPushSubscriptionsForUsers(
  tenantId: string,
  userIds: string[]
): Promise<PushSubscription[]> {
  if (userIds.length === 0) return [];
  const c = await col("pushSubscriptions");
  const docs = await c.find({ tenantId, userId: { $in: userIds } }).toArray();
  return parseMany(PushSubscriptionSchema, docs);
}

// ── Analytics ───────────────────────────────────────────────────────────────

export async function addPageView(
  tenantId: string,
  data: Omit<PageView, "tenantId" | "createdAt">
): Promise<void> {
  const c = await col("pageViews");
  await c.insertOne(PageViewSchema.parse({ ...data, tenantId }) as any);
}

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

function utcDayKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

// Zero-fills missing days so the chart never shows a broken time axis.
function fillTrafficDays(
  rows: { _id: string; accounts: number; guests: number }[],
  days: number
): TrafficDay[] {
  const byDay = new Map(rows.map((r) => [r._id, r]));
  const out: TrafficDay[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = utcDayKey(daysAgo(i));
    const row = byDay.get(day);
    out.push({ day, accounts: row?.accounts ?? 0, guests: row?.guests ?? 0 });
  }
  return out;
}

async function getTraffic(tenantId: string, days: number): Promise<TrafficDay[]> {
  const c = await col("pageViews");
  const rows = await c
    .aggregate<{ _id: string; accounts: number; guests: number }>([
      { $match: { tenantId, createdAt: { $gte: daysAgo(days - 1) } } },
      {
        $group: {
          _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
          accounts: { $sum: { $cond: [{ $ifNull: ["$userId", false] }, 1, 0] } },
          guests: { $sum: { $cond: [{ $ifNull: ["$userId", false] }, 0, 1] } },
        },
      },
    ])
    .toArray();
  return fillTrafficDays(rows, days);
}

async function getTrafficSummary(tenantId: string, days: number) {
  const c = await col("pageViews");
  const [row] = await c
    .aggregate<{
      views: number;
      uniqueVisitors: string[];
      accountViews: number;
      guestViews: number;
      standaloneViews: number;
    }>([
      { $match: { tenantId, createdAt: { $gte: daysAgo(days) } } },
      {
        $group: {
          _id: null,
          views: { $sum: 1 },
          uniqueVisitors: { $addToSet: "$visitorHash" },
          accountViews: { $sum: { $cond: [{ $ifNull: ["$userId", false] }, 1, 0] } },
          guestViews: { $sum: { $cond: [{ $ifNull: ["$userId", false] }, 0, 1] } },
          standaloneViews: { $sum: { $cond: ["$standalone", 1, 0] } },
        },
      },
    ])
    .toArray();

  return {
    views: row?.views ?? 0,
    uniqueVisitors: row?.uniqueVisitors?.length ?? 0,
    accountViews: row?.accountViews ?? 0,
    guestViews: row?.guestViews ?? 0,
    standaloneViews: row?.standaloneViews ?? 0,
  };
}

async function getLocations(tenantId: string, days: number): Promise<LocationStat[]> {
  const c = await col("pageViews");
  const rows = await c
    .aggregate<LocationStat & { _id: unknown }>([
      { $match: { tenantId, createdAt: { $gte: daysAgo(days) } } },
      {
        $group: {
          _id: { city: "$city", region: "$region", country: "$country" },
          lat: { $avg: "$lat" },
          lon: { $avg: "$lon" },
          accounts: { $sum: { $cond: [{ $ifNull: ["$userId", false] }, 1, 0] } },
          guests: { $sum: { $cond: [{ $ifNull: ["$userId", false] }, 0, 1] } },
          total: { $sum: 1 },
        },
      },
      { $sort: { total: -1 } },
      { $limit: 200 },
      {
        $project: {
          _id: 0,
          city: "$_id.city",
          region: "$_id.region",
          country: "$_id.country",
          lat: 1,
          lon: 1,
          accounts: 1,
          guests: 1,
          total: 1,
        },
      },
    ])
    .toArray();
  return rows;
}

async function getTopPaths(tenantId: string, days: number): Promise<PathStat[]> {
  const c = await col("pageViews");
  return c
    .aggregate<PathStat>([
      { $match: { tenantId, createdAt: { $gte: daysAgo(days) } } },
      { $group: { _id: "$path", views: { $sum: 1 }, visitors: { $addToSet: "$visitorHash" } } },
      { $sort: { views: -1 } },
      { $limit: 15 },
      { $project: { _id: 0, path: "$_id", views: 1, uniques: { $size: "$visitors" } } },
    ])
    .toArray();
}

async function getDevices(tenantId: string, days: number) {
  const c = await col("pageViews");
  return c
    .aggregate<{
      device: string;
      views: number;
    }>([
      { $match: { tenantId, createdAt: { $gte: daysAgo(days) } } },
      { $group: { _id: "$device", views: { $sum: 1 } } },
      { $sort: { views: -1 } },
      { $project: { _id: 0, device: "$_id", views: 1 } },
    ])
    .toArray();
}

async function getLoopFunnel(tenantId: string) {
  const [intents, polls, guests] = await Promise.all([
    col("intents"),
    col("datePolls"),
    col("guests"),
  ]);

  const [rallies, withInterest, convertedDocs, pollsCreated, pollsLocked, votedPollEventIds] =
    await Promise.all([
      intents.countDocuments({ tenantId }),
      intents.countDocuments({ tenantId, "interested.0": { $exists: true } }),
      intents
        .find({ tenantId, status: "converted", convertedEventId: { $ne: null } })
        .project({ convertedEventId: 1 })
        .toArray(),
      polls.countDocuments({ tenantId }),
      polls.countDocuments({ tenantId, status: "locked" }),
      (await col("datePollVotes")).distinct("eventId", { tenantId }),
    ]);

  const convertedEventIds = convertedDocs.map((d) => d.convertedEventId as string).filter(Boolean);

  const [headcount] = convertedEventIds.length
    ? await guests
        .aggregate<{
          total: number;
        }>([
          { $match: { tenantId, eventId: { $in: convertedEventIds }, ...IS_GOING } },
          { $group: { _id: null, total: { $sum: "$totalCount" } } },
        ])
        .toArray()
    : [];

  return {
    rallies,
    withInterest,
    converted: convertedEventIds.length,
    pollsCreated,
    pollsVotedOn: votedPollEventIds.length,
    pollsLocked,
    rsvpsFromRallies: headcount?.total ?? 0,
  };
}

// Every tenant with data in this database. The admin panel is deploy-agnostic:
// one deploy can inspect another tenant's numbers (e.g. legacy "cody" data)
// without redeploying with a different NEXT_PUBLIC_TENANT_ID.
export async function getKnownTenants(): Promise<{ tenantId: string; events: number }[]> {
  const events = await col("events");
  const rows = await events
    .aggregate<{
      _id: string | null;
      events: number;
    }>([
      { $match: { deletedAt: { $exists: false } } },
      { $group: { _id: "$tenantId", events: { $sum: 1 } } },
      { $sort: { events: -1 } },
    ])
    .toArray();
  return rows
    .filter((r) => typeof r._id === "string" && r._id.length > 0)
    .map((r) => ({ tenantId: r._id as string, events: r.events }));
}

export async function getAdminDashboard(
  tenantId: string,
  windowDays = 30
): Promise<AdminDashboard> {
  const [users, events, guests, intents, follows, pushSubs] = await Promise.all([
    col("users"),
    col("events"),
    col("guests"),
    col("intents"),
    col("follows"),
    col("pushSubscriptions"),
  ]);

  const now = new Date();
  const liveEvents = { tenantId, deletedAt: { $exists: false } };

  const [
    totalUsers,
    newUsers7d,
    totalEvents,
    upcomingEvents,
    pollingEvents,
    rsvpAgg,
    totalRallies,
    openRallies,
    totalFollows,
    totalPushSubs,
    traffic,
    trafficSummary,
    locations,
    topPaths,
    devices,
    recentUserDocs,
    recentEventDocs,
    recentRallyDocs,
    funnel,
  ] = await Promise.all([
    users.countDocuments({ tenantId }),
    users.countDocuments({ tenantId, createdAt: { $gte: daysAgo(7) } }),
    events.countDocuments(liveEvents),
    events.countDocuments({ ...liveEvents, date: { $gte: now } }),
    events.countDocuments({ ...liveEvents, dateStatus: "polling" }),
    guests
      .aggregate<{
        total: number;
      }>([
        { $match: { tenantId, ...IS_GOING } },
        { $group: { _id: null, total: { $sum: "$totalCount" } } },
      ])
      .toArray(),
    intents.countDocuments({ tenantId }),
    intents.countDocuments({ tenantId, status: "open" }),
    follows.countDocuments({ tenantId }),
    pushSubs.countDocuments({ tenantId }),
    getTraffic(tenantId, windowDays),
    getTrafficSummary(tenantId, windowDays),
    getLocations(tenantId, windowDays),
    getTopPaths(tenantId, windowDays),
    getDevices(tenantId, windowDays),
    users.find({ tenantId }).sort({ createdAt: -1 }).limit(12).toArray(),
    events.find(liveEvents).sort({ _id: -1 }).limit(10).toArray(),
    intents.find({ tenantId }).sort({ createdAt: -1 }).limit(10).toArray(),
    getLoopFunnel(tenantId),
  ]);

  // Headcount per recent event, in one grouped query rather than N.
  const recentEventIds = recentEventDocs.map((e) => e.id as string);
  const headcounts = recentEventIds.length
    ? await guests
        .aggregate<{
          _id: string;
          total: number;
        }>([
          { $match: { tenantId, eventId: { $in: recentEventIds }, ...IS_GOING } },
          { $group: { _id: "$eventId", total: { $sum: "$totalCount" } } },
        ])
        .toArray()
    : [];
  const headcountByEvent = new Map(headcounts.map((h) => [h._id, h.total]));

  const hostIds = [
    ...new Set(recentEventDocs.map((e) => e.createdBy as string | undefined).filter(Boolean)),
  ] as string[];
  const hostDocs = hostIds.length
    ? await users
        .find({ tenantId, userId: { $in: hostIds } })
        .project({ userId: 1, name: 1 })
        .toArray()
    : [];
  const hostNameById = new Map(hostDocs.map((u) => [u.userId as string, u.name as string]));

  const iso = (value: unknown): string | null =>
    value instanceof Date ? value.toISOString() : value ? String(value) : null;

  return {
    windowDays,
    totals: {
      users: totalUsers,
      newUsers7d,
      events: totalEvents,
      upcomingEvents,
      pollingEvents,
      rsvpHeadcount: rsvpAgg[0]?.total ?? 0,
      rallies: totalRallies,
      openRallies,
      follows: totalFollows,
      pushSubscribers: totalPushSubs,
    },
    traffic,
    trafficSummary,
    locations,
    topPaths,
    devices,
    recentUsers: recentUserDocs.map((u) => ({
      userId: u.userId,
      name: u.name ?? "—",
      email: u.email ?? "—",
      handle: u.handle ?? null,
      image: u.image ?? null,
      city: u.city ?? null,
      state: u.state ?? null,
      createdAt: iso(u.createdAt) ?? "",
    })),
    recentEvents: recentEventDocs.map((e) => ({
      id: e.id,
      title: e.title,
      date: iso(e.date) ?? "",
      dateStatus: e.dateStatus ?? "confirmed",
      isPrivate: !!e.isPrivate,
      createdAt: iso(e.createdAt),
      hostName: e.createdBy ? (hostNameById.get(e.createdBy) ?? null) : null,
      headcount: headcountByEvent.get(e.id) ?? 0,
    })),
    recentRallies: recentRallyDocs.map((i) => ({
      id: i.id,
      activity: i.activity,
      authorName: i.authorName ?? "—",
      authorHandle: i.authorHandle ?? null,
      interested: Array.isArray(i.interested) ? i.interested.length : 0,
      status: i.status ?? "open",
      visibility: i.visibility ?? "public",
      createdAt: iso(i.createdAt) ?? "",
    })),
    funnel,
    geoAvailable: locations.some((l) => l.lat !== null && l.lon !== null),
  };
}

export async function getTenant(tenantId: string) {
  const c = await col("tenants");
  return c.findOne({ tenantId });
}
