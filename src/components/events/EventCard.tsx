import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Card from "@mui/material/Card";
import CardActionArea from "@mui/material/CardActionArea";
import Chip from "@mui/material/Chip";
import Typography from "@mui/material/Typography";
import dayjs from "dayjs";
import Link from "next/link";
import React from "react";

import type { SerializedEvent } from "../../models";
import { tokens } from "../../styles/theme";

interface EventCardProps {
  event: SerializedEvent;
}

export function EventCard({ event }: EventCardProps) {
  const isPolling = event.dateStatus === "polling";
  const isPast = !isPolling && dayjs(event.date).isBefore(dayjs());
  // Calendar days, not 24h blocks: tomorrow evening is "1d away", not "Today!".
  const daysUntil = dayjs(event.date).startOf("day").diff(dayjs().startOf("day"), "day");
  const countdownLabel = isPast
    ? `${Math.abs(daysUntil)}d ago`
    : daysUntil === 0
      ? "Today!"
      : `${daysUntil}d away`;

  const thumbnail = event.image || event.flyer || null;

  return (
    <Link href={`/events/${event.id}`} style={{ textDecoration: "none", display: "block" }}>
      <Card
        sx={{
          display: "flex",
          overflow: "hidden",
          opacity: isPast ? 0.65 : 1,
          cursor: "pointer",
        }}
      >
        <CardActionArea sx={{ display: "flex", alignItems: "stretch" }}>
          <Box
            sx={{
              width: 100,
              flexShrink: 0,
              background: `linear-gradient(135deg, ${tokens.navy}, ${tokens.orange})`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "2.2rem",
              alignSelf: "stretch",
              position: "relative",
              overflow: "hidden",
            }}
          >
            {thumbnail ? (
              <Box
                alt=""
                component="img"
                loading="lazy"
                src={thumbnail}
                sx={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  objectFit: "cover",
                  display: "block",
                }}
              />
            ) : (
              getEventEmoji(event.title)
            )}
          </Box>

          <Box sx={{ flex: 1, p: "14px 16px", minWidth: 0 }}>
            <Box sx={{ display: "flex", gap: 1, mb: 0.75, flexWrap: "wrap" }}>
              <Chip
                label={isPast ? "PAST" : "UPCOMING"}
                size="small"
                sx={{
                  background: isPast ? "rgba(122,127,153,0.1)" : tokens.greenBg,
                  color: isPast ? tokens.muted : tokens.green,
                  fontWeight: 700,
                  fontSize: "0.65rem",
                  letterSpacing: "0.04em",
                }}
              />
              {isPolling && (
                <Chip
                  label="DATE TBD — VOTE"
                  size="small"
                  sx={{
                    background: "rgba(255,209,102,0.28)",
                    color: "#8A6400",
                    fontWeight: 700,
                    fontSize: "0.65rem",
                    letterSpacing: "0.04em",
                  }}
                />
              )}
              {!isPast && !isPolling && (
                <Chip
                  label={countdownLabel}
                  size="small"
                  sx={{
                    background: tokens.orangeGlow,
                    color: tokens.orange,
                    fontWeight: 600,
                    fontSize: "0.65rem",
                  }}
                />
              )}
            </Box>

            <Typography
              sx={{
                fontSize: "1.05rem",
                mb: 0.375,
                overflow: "hidden",
                textOverflow: "ellipsis",
                whiteSpace: "nowrap",
              }}
              variant="h6"
            >
              {event.title}
            </Typography>

            <Typography sx={{ display: "block", mb: 1.25 }} variant="caption">
              {isPolling ? "Date TBD" : dayjs(event.date).format("ddd, MMM D · h:mm A")} ·{" "}
              {event.location.replace("--", " / ")}
            </Typography>

            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
              <Typography sx={{ color: tokens.mutedLight, ml: "auto" }} variant="caption">
                View event →
              </Typography>
            </Box>
          </Box>
        </CardActionArea>
      </Card>
    </Link>
  );
}

interface EventListProps {
  events: SerializedEvent[];
  showFilters?: boolean;
}

type Filter = "all" | "upcoming" | "past";

export function EventList({ events, showFilters = true }: EventListProps) {
  const [filter, setFilter] = React.useState<Filter>("all");
  const [search, setSearch] = React.useState("");

  const filtered = events
    .filter((e) => {
      if (filter === "upcoming") return dayjs(e.date).isAfter(dayjs());
      if (filter === "past") return dayjs(e.date).isBefore(dayjs());
      return true;
    })
    .filter((e) => !search || e.title.toLowerCase().includes(search.toLowerCase()));

  const upcoming = filtered.filter((e) => !dayjs(e.date).isBefore(dayjs()));
  const past = filtered.filter((e) => dayjs(e.date).isBefore(dayjs()));

  const FILTERS: { value: Filter; label: string }[] = [
    { value: "all", label: "All" },
    { value: "upcoming", label: "🗓 Upcoming" },
    { value: "past", label: "⏪ Past" },
  ];

  return (
    <Box>
      {showFilters && (
        <Box sx={{ mb: 3, display: "flex", flexDirection: "column", gap: 1.5 }}>
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
            {FILTERS.map((f) => (
              <Button
                key={f.value}
                size="small"
                sx={{
                  borderRadius: 100,
                  px: 2,
                  py: 0.75,
                  fontSize: "0.8125rem",
                  ...(filter !== f.value && {
                    color: tokens.muted,
                    borderColor: tokens.border,
                    "&:hover": { borderColor: tokens.navy },
                  }),
                }}
                variant={filter === f.value ? "contained" : "outlined"}
                onClick={() => setFilter(f.value)}
              >
                {f.label}
              </Button>
            ))}
          </Box>

          <Box
            component="input"
            placeholder="Search events…"
            sx={{
              width: "100%",
              border: `1.5px solid ${tokens.border}`,
              borderRadius: "10px",
              padding: "10px 16px",
              fontSize: "0.875rem",
              fontFamily: "inherit",
              outline: "none",
              background: "#fff",
              color: tokens.navy,
              "&:focus": { borderColor: tokens.orange },
            }}
            value={search}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearch(e.target.value)}
          />
        </Box>
      )}

      {upcoming.length > 0 && (
        <Box sx={{ mb: 2 }}>
          {filter === "all" && <SectionDivider count={upcoming.length} label="UPCOMING" />}
          <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
            {upcoming.map((event) => (
              <EventCard key={event._id} event={event} />
            ))}
          </Box>
        </Box>
      )}

      {past.length > 0 && (
        <Box>
          {filter === "all" && <SectionDivider count={past.length} label="PAST EVENTS" />}
          <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
            {past.map((event) => (
              <EventCard key={event._id} event={event} />
            ))}
          </Box>
        </Box>
      )}

      {filtered.length === 0 && (
        <Box sx={{ textAlign: "center", py: 10, color: tokens.muted }}>
          <Typography sx={{ fontSize: "3rem", mb: 1.5 }}>🎈</Typography>
          <Typography>No events found</Typography>
        </Box>
      )}
    </Box>
  );
}

function SectionDivider({ label, count }: { label: string; count: number }) {
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, mb: 2, mt: 3 }}>
      <Typography
        sx={{
          fontFamily: '"Bebas Neue", sans-serif',
          fontSize: "0.875rem",
          letterSpacing: "0.12em",
          color: tokens.muted,
          whiteSpace: "nowrap",
        }}
        variant="caption"
      >
        {label}
      </Typography>
      <Chip
        label={count}
        size="small"
        sx={{
          background: tokens.creamDark,
          color: tokens.muted,
          height: 20,
          fontSize: "0.7rem",
        }}
      />
      <Box sx={{ flex: 1, height: "1px", background: tokens.border }} />
    </Box>
  );
}

function getEventEmoji(title: string): string {
  const t = title.toLowerCase();
  if (t.includes("halloween") || t.includes("costume")) return "🎃";
  if (t.includes("bbq") || t.includes("barbecue") || t.includes("grill")) return "🍖";
  if (t.includes("new year")) return "🥂";
  if (t.includes("christmas") || t.includes("xmas")) return "🎄";
  if (t.includes("birthday")) return "🎂";
  if (t.includes("crawfish") || t.includes("boil")) return "🦞";
  if (t.includes("july") || t.includes("independence")) return "🎆";
  if (t.includes("80s") || t.includes("retro")) return "🕹️";
  return "🎉";
}
