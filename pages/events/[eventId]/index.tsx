import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import Grid from "@mui/material/Grid";
import Typography from "@mui/material/Typography";
import { parse as parseCookies } from "cookie";
import dayjs from "dayjs";
import type { GetServerSideProps } from "next";
import Head from "next/head";
import Link from "next/link";
import { getServerSession } from "next-auth/next";
import { useSession } from "next-auth/react";
import React, { useState } from "react";

import CommentSection from "../../../src/components/detail/CommentSection";
import DatePollSection from "../../../src/components/detail/DatePollSection";
import EventFlyer from "../../../src/components/detail/EventFlyer";
import EventLocked from "../../../src/components/detail/EventLocked";
import FoodSection from "../../../src/components/detail/FoodSection";
import { GuestList, RSVPBar } from "../../../src/components/detail/GuestList";
import HostRecsWishlist from "../../../src/components/detail/HostRecsWishlist";
import HostUpdates from "../../../src/components/detail/HostUpdates";
import PhotoAlbum from "../../../src/components/detail/PhotoAlbum";
import ShareButton from "../../../src/components/detail/ShareButton";
import EnvelopeOverlay from "../../../src/components/events/EnvelopeOverlay";
import OpenGraph from "../../../src/components/OpenGraph";
import { daysUntil, siteTime } from "../../../src/lib/dates";
import {
  getDietaryAlerts,
  getEvent,
  getItems,
  getGuests,
  getGuestCount,
  getComments,
  getTenant,
  getPhotos,
  getDatePoll,
  getDatePollVotes,
  findOwnGuest,
  getOwnItemIds,
} from "../../../src/lib/db";
import { hasEventAccess } from "../../../src/lib/eventAccess";
import { readGuestToken } from "../../../src/lib/guestToken";
import { inviteCodeMatches, inviteCookies, inviteCookieName } from "../../../src/lib/invite";
import { canEditEvent } from "../../../src/lib/permissions";
import { getSiteConfig, resolveAnonymousGuests } from "../../../src/models";
import type {
  SerializedEvent,
  SerializedItem,
  SerializedGuest,
  SerializedComment,
  SerializedDatePoll,
  SerializedDatePollVote,
  ItemType,
} from "../../../src/models";
import { tokens } from "../../../src/styles/theme";
import { authOptions } from "../../api/auth/[...nextauth]";

const FOOD_CATEGORIES: ItemType[] = ["main", "side", "snack", "dessert", "drink", "supply"];
const CATEGORY_LABELS: Record<ItemType, string> = {
  main: "Mains",
  side: "Sides",
  snack: "Snacks",
  dessert: "Desserts",
  drink: "Drinks",
  supply: "Supplies",
  "host-rec": "Host Recs",
};
const CATEGORY_ICONS: Record<ItemType, string> = {
  main: "🍖",
  side: "🥗",
  snack: "🍿",
  dessert: "🍰",
  drink: "🍺",
  supply: "🛒",
  "host-rec": "⭐",
};

type EventDetailPageProps =
  | {
      isLocked: true;
      event: { id: string; title: string };
    }
  | {
      isLocked: false;
      event: SerializedEvent;
      initialItems: SerializedItem[];
      initialGuests: SerializedGuest[];
      initialComments: SerializedComment[];
      initialPhotos: SerializedComment[];
      guestCount: number;
      allowAnonymous: boolean;
      showInvite: boolean;
      dietaryAlerts: string[];
      datePoll: SerializedDatePoll | null;
      datePollVotes: SerializedDatePollVote[];
      myGuest: SerializedGuest | null;
      myItemIds: string[];
    };

type UnlockedEventProps = Extract<EventDetailPageProps, { isLocked: false }>;

function pluralDays(n: number): string {
  return `${n} ${n === 1 ? "day" : "days"}`;
}

// The locked and unlocked views are separate components so the unlocked view's
// hooks always run in the same order (no hooks after an early return).
export default function EventDetailPage(props: EventDetailPageProps) {
  if (props.isLocked) {
    return (
      <>
        <Head>
          <title>{`${props.event.title} — ${getSiteConfig().name}`}</title>
        </Head>
        <EventLocked eventId={props.event.id} eventTitle={props.event.title} />
      </>
    );
  }
  // Keyed on the event so client-side navigation between events starts from
  // fresh state instead of reusing the previous event's guests and items.
  return <EventDetail key={props.event.id} {...props} />;
}

function EventDetail(props: UnlockedEventProps) {
  const {
    event,
    initialItems,
    initialGuests,
    initialComments,
    initialPhotos,
    guestCount,
    allowAnonymous,
    showInvite,
    dietaryAlerts,
    datePoll,
    datePollVotes,
    myGuest: initialMyGuest,
    myItemIds: initialMyItemIds,
  } = props;
  const [items, setItems] = useState<SerializedItem[]>(initialItems);
  const [guests, setGuests] = useState<SerializedGuest[]>(initialGuests);
  const [myGuest, setMyGuest] = useState<SerializedGuest | null>(initialMyGuest);
  const [myItemIds, setMyItemIds] = useState<string[]>(initialMyItemIds);
  // Host announcements live apart from the regular comment list.
  const [announcements, setAnnouncements] = useState<SerializedComment[]>(
    initialComments.filter((c) => c.kind === "announcement")
  );
  const regularComments = initialComments.filter((c) => c.kind !== "announcement");
  const [inviteVisible, setInviteVisible] = useState(showInvite);
  const [flyerFailed, setFlyerFailed] = useState(false);
  const [total, setTotal] = useState(guestCount);
  // The name this visitor RSVP'd with, so items they add are attributed to it.
  const [rsvpName, setRsvpName] = useState<string | undefined>(undefined);
  const { data: session } = useSession();
  const sessionUserId = ((session as any)?.userId as string | undefined) ?? null;
  const isEditor = canEditEvent(event, session);

  const isPolling = event.dateStatus === "polling" && !!datePoll && datePoll.status === "open";
  const eventDate = siteTime(event.date);
  const isPast = !isPolling && eventDate.isBefore(dayjs());
  const daysAway = daysUntil(event.date);
  const humanDate = eventDate.format("dddd, MMMM D, YYYY");
  const timeRange = eventDate.format("h:mm A");
  const shortDate = eventDate.format("MMM D · h:mm A");

  const hostRecs = items.filter((i) => i.itemType === "host-rec");
  const [expandedCats, setExpandedCats] = useState<Set<ItemType>>(
    new Set(FOOD_CATEGORIES.filter((cat) => items.some((i) => i.itemType === cat)))
  );
  const visibleCats = FOOD_CATEGORIES.filter(
    (cat) => expandedCats.has(cat) || items.some((i) => i.itemType === cat)
  );
  const hiddenCats = FOOD_CATEGORIES.filter(
    (cat) => !expandedCats.has(cat) && !items.some((i) => i.itemType === cat)
  );

  function handleRSVP(guest: SerializedGuest) {
    setGuests((prev) => [...prev, guest]);
    setTotal((prev) => prev + guest.totalCount);
    setRsvpName(guest.displayName);
    setMyGuest(guest);
  }

  function handleRsvpUpdated(updated: SerializedGuest) {
    const previous = guests.find((g) => g._id === updated._id) ?? myGuest;
    setGuests((prev) => prev.map((g) => (g._id === updated._id ? updated : g)));
    setTotal((prev) => prev - (previous?.totalCount ?? 0) + updated.totalCount);
    setMyGuest(updated);
    setRsvpName(updated.displayName);
  }

  function handleRsvpCancelled(guestId: string) {
    const removed = guests.find((g) => g._id === guestId) ?? myGuest;
    setGuests((prev) => prev.filter((g) => g._id !== guestId));
    setTotal((prev) => Math.max(0, prev - (removed?.totalCount ?? 0)));
    setMyGuest(null);
  }

  // With a flyer the page leads with one card (flyer + facts + note) under a
  // slim banner; without one it keeps the tall banner and separate boxes.
  const hasFlyer = !!event.flyer && !flyerFailed;

  const infoCells = (
    <>
      {isPolling ? (
        <InfoCell accent icon="🗳️" label="Date" value="TBD — vote below" />
      ) : (
        <>
          <InfoCell icon="📅" label="Date" value={humanDate} />
          <InfoCell icon="🕔" label="Time" value={timeRange} />
        </>
      )}
      <InfoCell
        href={`https://maps.google.com/?q=${encodeURIComponent(event.location)}`}
        icon="📍"
        label="Location"
        value={event.location.replace("--", " / ")}
      />
      {!isPast && !isPolling && (
        <InfoCell
          accent
          icon="⏰"
          label="Countdown"
          value={daysAway <= 0 ? "Today!" : `${pluralDays(daysAway)} away`}
        />
      )}
      {isPast && (
        <InfoCell
          icon="✅"
          label="Status"
          value={daysAway === 0 ? "Earlier today" : `${pluralDays(Math.abs(daysAway))} ago`}
        />
      )}
      <Box sx={{ ml: "auto", alignSelf: "center" }}>
        <ShareButton inviteCode={event.isPrivate ? event.inviteCode : null} title={event.title} />
      </Box>
    </>
  );

  const descriptionText = (
    <Typography
      sx={{
        fontFamily: '"Playfair Display", serif',
        fontStyle: "italic",
        fontSize: "0.9375rem",
        lineHeight: 1.7,
      }}
    >
      {event.description}
    </Typography>
  );

  return (
    <>
      <Head>
        <title>{`${event.title} — ${getSiteConfig().name}`}</title>
        <meta content={event.description || event.title} name="description" />
      </Head>
      <OpenGraph
        description={event.description || `${event.title} · ${event.location}`}
        image={`/api/og/${event.id}`}
        title={event.title}
        type="article"
        url={`/events/${event.id}`}
      />

      {inviteVisible && (
        <EnvelopeOverlay eventTitle={event.title} onReveal={() => setInviteVisible(false)} />
      )}

      <Box
        sx={{
          height: hasFlyer ? { xs: 200, sm: 240 } : { xs: 300, sm: 380 },
          position: "relative",
          display: "flex",
          alignItems: "flex-end",
          overflow: "hidden",
          background: `linear-gradient(135deg, ${tokens.navy} 0%, #2D1B4E 50%, ${tokens.orange} 100%)`,
        }}
      >
        <Box
          aria-hidden
          sx={{
            position: "absolute",
            inset: 0,
            background:
              "linear-gradient(to top, rgba(26,31,58,0.95) 0%, rgba(26,31,58,0.4) 50%, rgba(26,31,58,0.1) 100%)",
          }}
        />

        <Box
          sx={{
            position: "absolute",
            top: 16,
            left: 16,
            right: 16,
            display: "flex",
            justifyContent: "space-between",
            zIndex: 2,
          }}
        >
          <Button
            component="a"
            href="/events"
            size="small"
            sx={{
              color: "rgba(255,255,255,0.9)",
              background: "rgba(0,0,0,0.35)",
              backdropFilter: "blur(8px)",
              borderRadius: 100,
            }}
          >
            ← Events
          </Button>
          {isEditor && (
            <Link href={`/events/${event.id}/admin`} style={{ textDecoration: "none" }}>
              <Button
                size="small"
                sx={{
                  color: "rgba(255,255,255,0.9)",
                  background: "rgba(0,0,0,0.35)",
                  backdropFilter: "blur(8px)",
                  borderRadius: 100,
                }}
              >
                ⚙ Admin
              </Button>
            </Link>
          )}
        </Box>

        <Box
          sx={{
            position: "relative",
            zIndex: 2,
            // Leave room for the invitation card that overlaps the banner.
            p: hasFlyer
              ? { xs: "0 20px 52px", sm: "0 32px 56px" }
              : { xs: "0 20px 24px", sm: "0 32px 32px" },
          }}
        >
          <Typography
            sx={{
              fontSize: "clamp(28px, 7vw, 52px)",
              color: "#fff",
              mb: hasFlyer ? 0 : 0.75,
              lineHeight: 1,
            }}
            variant="h1"
          >
            {event.title}
          </Typography>
          {!hasFlyer && (
            <Typography sx={{ color: "rgba(255,255,255,0.7)", fontSize: "0.9375rem" }}>
              {event.location.replace("--", " / ")}
            </Typography>
          )}
        </Box>
      </Box>

      <Box sx={{ maxWidth: 700, mx: "auto", px: { xs: 2.5, sm: 3 }, pb: 8 }}>
        {hasFlyer ? (
          // One invitation card: the whole flyer, then the facts, then the
          // host's note. It overlaps the slim banner so the page reads as a
          // single piece rather than a banner plus separate boxes.
          <Box
            sx={{
              position: "relative",
              zIndex: 3,
              mt: "-36px",
              mb: 2.5,
              background: "#fff",
              borderRadius: "20px",
              overflow: "hidden",
              border: `1.5px solid ${tokens.border}`,
              boxShadow: "0 4px 18px rgba(26,31,58,0.12)",
            }}
          >
            <EventFlyer
              embedded
              src={event.flyer}
              title={event.title}
              onFailed={() => setFlyerFailed(true)}
            />
            <Box sx={{ p: "16px 20px", display: "flex", flexWrap: "wrap", gap: "14px 32px" }}>
              {infoCells}
            </Box>
            {event.description && (
              <Box sx={{ p: "14px 20px", borderTop: `1.5px solid ${tokens.border}` }}>
                {descriptionText}
              </Box>
            )}
          </Box>
        ) : (
          <>
            <Box
              sx={{
                background: "#fff",
                borderRadius: "20px",
                p: "16px 20px",
                my: 2.5,
                border: `1.5px solid ${tokens.border}`,
                boxShadow: "0 1px 4px rgba(26,31,58,0.06)",
                display: "flex",
                flexWrap: "wrap",
                gap: "14px 32px",
              }}
            >
              {infoCells}
            </Box>

            {event.description && (
              <Box
                sx={{
                  background: tokens.creamDark,
                  borderRadius: "16px",
                  p: "14px 18px",
                  mb: 2.5,
                  border: `1.5px solid ${tokens.border}`,
                }}
              >
                {descriptionText}
              </Box>
            )}
          </>
        )}

        <HostUpdates
          announcements={announcements}
          canPost={isEditor}
          eventId={event.id}
          onDeleted={(id) => setAnnouncements((prev) => prev.filter((c) => c._id !== id))}
          onPosted={(comment) => setAnnouncements((prev) => [...prev, comment])}
        />

        {isPolling && datePoll && (
          <DatePollSection
            allowAnonymous={allowAnonymous}
            canLock={isEditor}
            eventId={event.id}
            initialVotes={datePollVotes}
            isSignedIn={!!session}
            poll={datePoll}
            sessionName={session?.user?.name ?? null}
            sessionUserId={sessionUserId}
          />
        )}

        {!isPast && !isPolling && (
          <RSVPBar
            allowAnonymous={allowAnonymous}
            eventDate={shortDate}
            eventId={event.id}
            eventTitle={event.title}
            myGuest={myGuest}
            totalCount={total}
            onCancelled={handleRsvpCancelled}
            onRSVP={handleRSVP}
            onUpdated={handleRsvpUpdated}
          />
        )}

        <SectionTitle>
          Guest List ({total} {total === 1 ? "person" : "people"})
        </SectionTitle>
        <GuestList guests={guests} totalCount={total} />

        {!event.isGuestOnly && (
          <>
            <SectionTitle>Food & Drinks</SectionTitle>
            {dietaryAlerts.length > 0 && (
              <Box
                sx={{
                  background: "rgba(234, 179, 8, 0.08)",
                  border: "1.5px solid rgba(234, 179, 8, 0.3)",
                  borderRadius: "10px",
                  p: "8px 12px",
                  mb: 1.5,
                }}
              >
                <Typography sx={{ fontSize: "0.8125rem", lineHeight: 1.5, color: tokens.navy }}>
                  <Box component="span" sx={{ mr: 0.5 }}>
                    ⚠️
                  </Box>
                  <Box component="span" sx={{ fontWeight: 600 }}>
                    Dietary heads-up:{" "}
                  </Box>
                  {dietaryAlerts.join(", ")}
                </Typography>
              </Box>
            )}
            <Grid container spacing={1.5} sx={{ mb: 1.5 }}>
              {visibleCats.map((cat) => (
                <Grid key={cat} size={{ xs: 12, sm: 6 }}>
                  <FoodSection
                    category={cat}
                    eventId={event.id}
                    guestName={rsvpName}
                    isEditor={isEditor}
                    items={items}
                    myItemIds={myItemIds}
                    onItemAdded={(item) => {
                      setItems((prev) => [...prev, item]);
                      setMyItemIds((prev) => [...prev, item._id]);
                    }}
                    onItemRemoved={(id) => setItems((prev) => prev.filter((i) => i._id !== id))}
                    onItemUpdated={(item) =>
                      setItems((prev) => prev.map((i) => (i._id === item._id ? item : i)))
                    }
                  />
                </Grid>
              ))}
            </Grid>
            {hiddenCats.length > 0 && (
              <Box
                sx={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 1,
                  mb: 1,
                  mt: 0.5,
                }}
              >
                <Typography sx={{ alignSelf: "center", color: tokens.muted }} variant="caption">
                  Add a category:
                </Typography>
                {hiddenCats.map((cat) => (
                  <Button
                    key={cat}
                    size="small"
                    sx={{
                      borderStyle: "dashed",
                      borderRadius: "10px",
                      color: tokens.muted,
                      borderColor: tokens.border,
                      fontSize: "0.8125rem",
                      "&:hover": {
                        borderColor: tokens.orange,
                        color: tokens.orange,
                      },
                    }}
                    variant="outlined"
                    onClick={() => setExpandedCats((prev) => new Set([...prev, cat]))}
                  >
                    {CATEGORY_ICONS[cat]} {CATEGORY_LABELS[cat]}
                  </Button>
                ))}
              </Box>
            )}
          </>
        )}

        {hostRecs.length > 0 && (
          <>
            <SectionTitle>Host Recommendations</SectionTitle>
            <HostRecsWishlist eventId={event.id} items={items} onChange={setItems} />
          </>
        )}
        {initialPhotos.length > 0 && (
          <>
            <Divider sx={{ my: 4 }} />
            <SectionTitle>📸 Photo Album</SectionTitle>
            <PhotoAlbum comments={initialPhotos} />
          </>
        )}

        <Divider sx={{ my: 4 }} />
        <SectionTitle>Comments</SectionTitle>
        <CommentSection
          canModerate={isEditor}
          eventId={event.id}
          initialComments={regularComments}
        />
      </Box>
    </>
  );
}

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <Typography
      sx={{
        fontSize: "1.375rem",
        letterSpacing: "0.04em",
        color: tokens.navy,
        mt: 3.5,
        mb: 1.75,
      }}
      variant="h3"
    >
      {children}
    </Typography>
  );
}

function InfoCell({
  icon,
  label,
  value,
  href,
  accent,
}: {
  icon: string;
  label: string;
  value: string;
  href?: string;
  accent?: boolean;
}) {
  const content = (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1.25 }}>
      <Box sx={{ fontSize: "1.25rem", flexShrink: 0 }}>{icon}</Box>
      <Box>
        <Typography
          sx={{
            display: "block",
            fontWeight: 700,
            letterSpacing: "0.04em",
            textTransform: "uppercase",
            mb: 0.125,
          }}
          variant="caption"
        >
          {label}
        </Typography>
        <Typography
          sx={{
            fontSize: "0.875rem",
            fontWeight: 600,
            color: accent ? tokens.orange : tokens.navy,
          }}
        >
          {value}
        </Typography>
      </Box>
    </Box>
  );
  return href ? (
    <Box
      component="a"
      href={href}
      rel="noopener noreferrer"
      sx={{ textDecoration: "none", "&:hover": { opacity: 0.8 } }}
      target="_blank"
    >
      {content}
    </Box>
  ) : (
    content
  );
}

export const getServerSideProps: GetServerSideProps = async ({ params, req, res, query }) => {
  const eventId = params?.eventId as string;
  const site = getSiteConfig();

  const event = await getEvent(site.tenantId, eventId);
  if (!event) return { notFound: true };

  // ── Private event access check ────────────────────────────────────────────
  if (event.isPrivate && event.inviteCode) {
    // Opened from an invite link: remember the unlock on this device, then
    // redirect so the code doesn't linger in the address bar or history.
    const linkCode = typeof query.invite === "string" ? query.invite : undefined;
    if (linkCode && linkCode !== "true" && inviteCodeMatches(event, linkCode)) {
      res.setHeader("Set-Cookie", inviteCookies(eventId, linkCode));
      return { redirect: { destination: `/events/${eventId}?invite=true`, permanent: false } };
    }

    const cookieCode = parseCookies(req.headers.cookie ?? "")[inviteCookieName(eventId)];
    let hasAccess = inviteCodeMatches(event, cookieCode);

    if (hasAccess && cookieCode) {
      // Re-issue the cookie: older ones were scoped to this page's path and
      // never reached the API routes, which now apply the same gate.
      res.setHeader("Set-Cookie", inviteCookies(eventId, cookieCode));
    } else {
      // Hosts and admins own the code, and signed-in guests already RSVP'd —
      // neither should be asked for it, on any device.
      const session = await getServerSession(req, res, authOptions);
      hasAccess = await hasEventAccess(event, undefined, session);
    }

    if (!hasAccess) {
      // Lock screen: return only the title; the page renders <EventLocked/>.
      return {
        props: {
          isLocked: true,
          event: { id: event.id, title: event.title },
        },
      };
    }
  }

  // ── Full data fetch for unlocked events ───────────────────────────────────
  const session = await getServerSession(req, res, authOptions);
  const viewerId = ((session as any)?.userId as string | undefined) ?? undefined;
  const editToken = readGuestToken(req.cookies, eventId);
  const [
    initialItems,
    initialGuests,
    initialComments,
    initialPhotos,
    guestCount,
    tenant,
    dietaryAlerts,
    myGuest,
    myItemIds,
  ] = await Promise.all([
    getItems(site.tenantId, eventId),
    getGuests(site.tenantId, eventId),
    getComments(site.tenantId, eventId),
    getPhotos(site.tenantId, eventId),
    getGuestCount(site.tenantId, eventId),
    getTenant(site.tenantId),
    event.isGuestOnly ? Promise.resolve([]) : getDietaryAlerts(site.tenantId, eventId),
    findOwnGuest(site.tenantId, eventId, viewerId, editToken),
    getOwnItemIds(site.tenantId, eventId, viewerId, editToken),
  ]);

  const isPolling = event.dateStatus === "polling";
  const [datePoll, datePollVotes] = await Promise.all([
    isPolling ? getDatePoll(site.tenantId, eventId) : Promise.resolve(null),
    isPolling ? getDatePollVotes(site.tenantId, eventId) : Promise.resolve([]),
  ]);

  const tenantDefault = tenant?.allowAnonymousGuests ?? true;
  const allowAnonymous = resolveAnonymousGuests(event, tenantDefault);

  return {
    props: {
      isLocked: false,
      event,
      initialItems,
      initialGuests,
      initialPhotos,
      initialComments,
      guestCount,
      allowAnonymous,
      showInvite: query?.invite === "true",
      dietaryAlerts,
      datePoll,
      datePollVotes,
      myGuest: myGuest ?? null,
      myItemIds,
    },
  };
};
