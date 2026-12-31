import CalendarMonthRoundedIcon from "@mui/icons-material/CalendarMonthRounded";
import PlaceRoundedIcon from "@mui/icons-material/PlaceRounded";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import Grid from "@mui/material/Grid";
import type { Theme } from "@mui/material/styles";
import Typography from "@mui/material/Typography";
import useMediaQuery from "@mui/material/useMediaQuery";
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
  claimGuestRows,
  getDietaryAlerts,
  getEvent,
  getItems,
  getGuests,
  getComments,
  getTenant,
  getPhotos,
  getDatePoll,
  getDatePollVotes,
  findOwnGuest,
  getOwnItemIds,
  getUser,
  hasPersonalInvite,
} from "../../../src/lib/db";
import { hasEventAccess } from "../../../src/lib/eventAccess";
import { guestTokenCookie, isGuestToken, readGuestToken } from "../../../src/lib/guestToken";
import { inviteCodeMatches, inviteCookies, inviteCookieName } from "../../../src/lib/invite";
import { canEditEvent } from "../../../src/lib/permissions";
import {
  getSiteConfig,
  isGoing,
  resolveAnonymousGuests,
  toPublicGuests,
} from "../../../src/models";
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
      allowAnonymous: boolean;
      showInvite: boolean;
      dietaryAlerts: string[];
      datePoll: SerializedDatePoll | null;
      datePollVotes: SerializedDatePollVote[];
      myGuest: SerializedGuest | null;
      myItemIds: string[];
      hostNames: string[];
    };

type UnlockedEventProps = Extract<EventDetailPageProps, { isLocked: false }>;

// "Ana", "Ana and Ben", "Ana, Ben and Cy".
function joinNames(names: string[]): string {
  if (names.length <= 2) return names.join(" and ");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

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
        {/* Link-preview crawlers carry no cookies, so a shared invite link to a
            private event always lands here. Give them the event's own card
            rather than the generic site one; the details stay behind the lock. */}
        <OpenGraph
          description="You're invited. Open the link to see the details and RSVP."
          image={`/api/og/${props.event.id}`}
          title={props.event.title}
          type="article"
          url={`/events/${props.event.id}`}
        />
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
    allowAnonymous,
    showInvite,
    dietaryAlerts,
    datePoll,
    datePollVotes,
    myGuest: initialMyGuest,
    myItemIds: initialMyItemIds,
    hostNames,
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
  const isPhone = useMediaQuery((theme: Theme) => theme.breakpoints.down("sm"));
  // Headcount: people going, with their plus-ones. Maybes are told apart.
  const total = guests.filter(isGoing).reduce((sum, g) => sum + g.totalCount, 0);
  const maybeCount = guests
    .filter((g) => g.status === "maybe")
    .reduce((sum, g) => sum + g.totalCount, 0);
  // Someone a host invited by name, opening their own link: the envelope is
  // addressed to them until they answer.
  const invitedName =
    initialMyGuest?.personalInvite && initialMyGuest.status === "invited"
      ? initialMyGuest.displayName
      : null;
  // The name this visitor RSVP'd with, so items they add are attributed to it.
  const [rsvpName, setRsvpName] = useState<string | undefined>(initialMyGuest?.displayName);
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

  // A new RSVP, an answer to an invitation, or a change to either: the row is
  // added to the list or replaces the one already there.
  function handleRsvpSaved(guest: SerializedGuest) {
    setGuests((prev) =>
      prev.some((g) => g._id === guest._id)
        ? prev.map((g) => (g._id === guest._id ? guest : g))
        : [...prev, guest]
    );
    setMyGuest(guest);
    setRsvpName(guest.displayName);
  }

  function handleRsvpCancelled(guestId: string) {
    setGuests((prev) => prev.filter((g) => g._id !== guestId));
    setMyGuest(null);
  }

  // A flyer that loaded gets the left column on wide screens; otherwise the
  // page is the same single column of title and facts.
  const hasFlyer = !!event.flyer && !flyerFailed;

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

  const pillButton = {
    color: tokens.navy,
    background: "#fff",
    border: `1.5px solid ${tokens.border}`,
    borderRadius: 100,
    px: 1.75,
  };
  const topBar = (
    <Box sx={{ display: "flex", justifyContent: "space-between", mb: 2.5 }}>
      <Button component="a" href="/events" size="small" sx={pillButton}>
        ← Events
      </Button>
      {isEditor && (
        <Link href={`/events/${event.id}/admin`} style={{ textDecoration: "none" }}>
          <Button size="small" sx={pillButton}>
            ⚙ Admin
          </Button>
        </Link>
      )}
    </Box>
  );

  const rsvpBar =
    !isPast && !isPolling ? (
      <RSVPBar
        allowAnonymous={allowAnonymous}
        compact={isPhone}
        eventDate={shortDate}
        eventId={event.id}
        eventTitle={event.title}
        maybeCount={maybeCount}
        myGuest={myGuest}
        totalCount={total}
        onCancelled={handleRsvpCancelled}
        onRSVP={handleRsvpSaved}
        onUpdated={handleRsvpSaved}
      />
    ) : null;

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
        <EnvelopeOverlay
          eventTitle={event.title}
          guestName={invitedName}
          onOpened={() => {
            // Lets the host see their invitation was opened. Best-effort.
            if (invitedName)
              fetch(`/api/${event.id}/invite-open`, { method: "POST" }).catch(() => {});
          }}
          onReveal={() => setInviteVisible(false)}
        />
      )}

      {/* No banner: the page opens straight onto the poster (when there is
          one) with the title beside it, their top edges level. On a phone the
          two stack, poster first. */}
      <Box
        sx={{
          maxWidth: hasFlyer ? { xs: 700, md: 940 } : 700,
          mx: "auto",
          px: { xs: 2.5, sm: 3 },
          pt: 2.5,
        }}
      >
        {topBar}

        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: hasFlyer
              ? { xs: "minmax(0, 1fr)", md: "minmax(0, 40%) minmax(0, 1fr)" }
              : "minmax(0, 1fr)",
            gap: { xs: 2.5, md: 4.5 },
            alignItems: "start",
          }}
        >
          {hasFlyer && (
            <Box sx={{ display: "flex", justifyContent: { xs: "center", md: "flex-start" } }}>
              <EventFlyer
                src={event.flyer}
                title={event.title}
                onFailed={() => setFlyerFailed(true)}
              />
            </Box>
          )}

          <Box sx={{ minWidth: 0 }}>
            <Typography
              sx={{
                fontSize: "clamp(30px, 6.4vw, 46px)",
                color: tokens.navy,
                // Trim the line box so the cap height lines up with the
                // poster's top edge.
                lineHeight: 1,
                mb: 1,
                overflowWrap: "break-word",
                textWrap: "balance",
              }}
              variant="h1"
            >
              {event.title}
            </Typography>

            {hostNames.length > 0 && (
              <Typography sx={{ color: tokens.muted, fontSize: "0.9375rem", mb: 2 }}>
                Hosted by{" "}
                <Box component="span" sx={{ color: tokens.navy, fontWeight: 600 }}>
                  {joinNames(hostNames)}
                </Box>
              </Typography>
            )}

            <FactRow
              icon={<CalendarMonthRoundedIcon fontSize="small" />}
              primary={isPolling ? "Date to be decided" : humanDate}
              secondary={
                isPolling
                  ? "Vote below"
                  : `${timeRange} · ${
                      isPast
                        ? daysAway === 0
                          ? "earlier today"
                          : `${pluralDays(Math.abs(daysAway))} ago`
                        : daysAway <= 0
                          ? "today"
                          : `in ${pluralDays(daysAway)}`
                    }`
              }
              secondaryAccent={!isPast}
            />
            <FactRow
              href={`https://maps.google.com/?q=${encodeURIComponent(event.location)}`}
              icon={<PlaceRoundedIcon fontSize="small" />}
              primary={event.location.replace("--", " / ")}
              secondary="Open in Maps"
            />

            <Box sx={{ mt: 1.5 }}>
              <ShareButton
                inviteCode={event.isPrivate ? event.inviteCode : null}
                title={event.title}
              />
            </Box>

            {rsvpBar && (
              // Pinned above the bottom nav on phones so a tall flyer can't
              // push it out of reach; in the flow everywhere else.
              <Box
                sx={{
                  position: { xs: "fixed", sm: "static" },
                  left: 12,
                  right: 12,
                  bottom: "calc(68px + env(safe-area-inset-bottom, 0px))",
                  zIndex: 90,
                  mt: { sm: 2.5 },
                }}
              >
                {rsvpBar}
              </Box>
            )}

            {event.description && (
              <Box sx={{ mt: 2.5, pt: 2, borderTop: `1.5px solid ${tokens.border}` }}>
                {descriptionText}
              </Box>
            )}
          </Box>
        </Box>
      </Box>

      <Box
        sx={{
          maxWidth: 700,
          mx: "auto",
          px: { xs: 2.5, sm: 3 },
          pt: 1,
          // Room for the pinned RSVP bar on phones.
          pb: { xs: rsvpBar ? 18 : 8, sm: 8 },
        }}
      >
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

        <SectionTitle>Guest List ({total} going)</SectionTitle>
        <GuestList guests={guests} showAll={isEditor} />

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

// One fact (date, place) as plain text beside a small icon tile.
function FactRow({
  icon,
  primary,
  secondary,
  href,
  secondaryAccent,
}: {
  icon: React.ReactNode;
  primary: string;
  secondary: string;
  href?: string;
  secondaryAccent?: boolean;
}) {
  const body = (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, py: 0.875 }}>
      <Box
        aria-hidden
        sx={{
          width: 40,
          height: 40,
          flexShrink: 0,
          borderRadius: "12px",
          border: `1.5px solid ${tokens.border}`,
          background: "#fff",
          color: tokens.navy,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        {icon}
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography
          sx={{ fontWeight: 600, fontSize: "0.9375rem", color: tokens.navy, lineHeight: 1.3 }}
        >
          {primary}
        </Typography>
        <Typography
          sx={{
            fontSize: "0.8125rem",
            color: secondaryAccent ? tokens.orange : tokens.muted,
            fontWeight: secondaryAccent ? 600 : 400,
          }}
        >
          {secondary}
        </Typography>
      </Box>
    </Box>
  );
  if (!href) return body;
  return (
    <a href={href} rel="noopener noreferrer" style={{ textDecoration: "none" }} target="_blank">
      {body}
    </a>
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

export const getServerSideProps: GetServerSideProps = async ({ params, req, res, query }) => {
  const eventId = params?.eventId as string;
  const site = getSiteConfig();

  const event = await getEvent(site.tenantId, eventId);
  if (!event) return { notFound: true };

  // ── Personal invite link (`?to=<token>`) ──────────────────────────────────
  // A link a host made for one person by name. Opening it makes this browser
  // the holder of that invitation (the same cookie an anonymous RSVP gets),
  // then redirects so the token doesn't linger in the address bar or history.
  if (typeof query.to === "string") {
    const token = query.to;
    if (isGuestToken(token) && (await hasPersonalInvite(site.tenantId, eventId, token))) {
      // A host checking a link they made must not become its holder: the
      // invitation would then be answered, and marked opened, as them.
      const isHost = canEditEvent(event, await getServerSession(req, res, authOptions));
      // A browser that already RSVP'd here by name keeps that RSVP.
      const current = readGuestToken(req.cookies, eventId);
      const keepCurrent =
        !!current &&
        current !== token &&
        !!(await findOwnGuest(site.tenantId, eventId, undefined, current));
      if (!isHost && !keepCurrent) {
        res.setHeader("Set-Cookie", guestTokenCookie(eventId, token));
      }
    }
    return { redirect: { destination: `/events/${eventId}?invite=true`, permanent: false } };
  }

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
      // A personal invite link gets its holder in too.
      const session = await getServerSession(req, res, authOptions);
      hasAccess = await hasEventAccess(
        event,
        undefined,
        session,
        readGuestToken(req.cookies, eventId)
      );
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
  const isEditor = canEditEvent(event, session);
  // Hosts act through their account only: a guest token in a host's browser
  // (from trying out someone's link) never stands in for them.
  const editToken = isEditor ? undefined : readGuestToken(req.cookies, eventId);

  // An RSVP this browser made by name before its owner signed in joins the
  // account. Best-effort: the page must still load if it fails.
  if (viewerId && editToken) {
    try {
      await claimGuestRows(site.tenantId, viewerId, [{ eventId, token: editToken }]);
    } catch (err) {
      console.warn("[event] claim failed:", err);
    }
  }

  const [
    initialItems,
    initialGuests,
    initialComments,
    initialPhotos,
    tenant,
    dietaryAlerts,
    myGuest,
    myItemIds,
    hostUsers,
  ] = await Promise.all([
    getItems(site.tenantId, eventId),
    getGuests(site.tenantId, eventId),
    getComments(site.tenantId, eventId),
    getPhotos(site.tenantId, eventId),
    getTenant(site.tenantId),
    event.isGuestOnly ? Promise.resolve([]) : getDietaryAlerts(site.tenantId, eventId),
    findOwnGuest(site.tenantId, eventId, viewerId, editToken),
    getOwnItemIds(site.tenantId, eventId, viewerId, editToken),
    // The creator first, then co-hosts, for the "Hosted by" line.
    Promise.all(
      [...new Set([event.createdBy, ...(event.hosts ?? [])])]
        .filter((id): id is string => !!id)
        .slice(0, 8)
        .map((id) => getUser(id).catch(() => null))
    ),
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
      // Who was invited and who said no is for the hosts; everyone else sees
      // who's going and who's a maybe.
      initialGuests: isEditor ? initialGuests : toPublicGuests(initialGuests),
      initialPhotos,
      initialComments,
      allowAnonymous,
      showInvite: query?.invite === "true",
      dietaryAlerts,
      datePoll,
      datePollVotes,
      myGuest: myGuest ?? null,
      myItemIds,
      hostNames: hostUsers.map((u) => u?.name).filter((name): name is string => !!name),
    },
  };
};
