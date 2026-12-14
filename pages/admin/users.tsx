import ArrowBackRoundedIcon from "@mui/icons-material/ArrowBackRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import SearchRoundedIcon from "@mui/icons-material/SearchRounded";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import InputAdornment from "@mui/material/InputAdornment";
import MenuItem from "@mui/material/MenuItem";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import type { GetServerSideProps } from "next";
import Head from "next/head";
import Link from "next/link";
import React from "react";

import { useToast } from "../../src/components/Toast";
import { adminGuard } from "../../src/lib/auth";
import { siteTime } from "../../src/lib/dates";
import { getAdminUsers, getKnownTenants } from "../../src/lib/db";
import type { AdminUserRow } from "../../src/lib/db";
import { getSiteConfig } from "../../src/models";
import { tokens } from "../../src/styles/theme";

interface AdminUsersPageProps {
  siteName: string;
  tenantId: string;
  users: AdminUserRow[];
}

type SortKey = "newest" | "name" | "rsvps" | "hosted" | "lastSeen";

const SORT_OPTIONS: { value: SortKey; label: string }[] = [
  { value: "newest", label: "Newest" },
  { value: "name", label: "Name" },
  { value: "rsvps", label: "Most RSVPs" },
  { value: "hosted", label: "Most events hosted" },
  { value: "lastSeen", label: "Last seen" },
];

// Where each row's cells sit: a 2-column card on phones, one table row from sm up.
const ROW_GRID = {
  columnGap: 1.5,
  display: "grid",
  gridTemplateAreas: {
    xs: '"member member" "email email" "joined seen" "rsvps hosted"',
    sm: '"member email joined seen rsvps hosted"',
  },
  gridTemplateColumns: {
    xs: "1fr 1fr",
    sm: "minmax(0, 1.5fr) minmax(0, 1.5fr) 92px 92px 48px 48px",
  },
  rowGap: 0.5,
};

function formatDate(value: string): string {
  return value ? siteTime(value).format("MMM D, YYYY") : "—";
}

function compare(sort: SortKey, a: AdminUserRow, b: AdminUserRow): number {
  const byName = a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  switch (sort) {
    case "name":
      return byName;
    case "rsvps":
      return b.rsvps - a.rsvps || byName;
    case "hosted":
      return b.hosted - a.hosted || byName;
    case "lastSeen":
      return b.lastSeenAt.localeCompare(a.lastSeenAt) || byName;
    default:
      return b.createdAt.localeCompare(a.createdAt) || byName;
  }
}

export default function AdminUsersPage({ siteName, tenantId, users }: AdminUsersPageProps) {
  const toast = useToast();
  const [query, setQuery] = React.useState("");
  const [sort, setSort] = React.useState<SortKey>("newest");

  const visible = React.useMemo(() => {
    const needle = query.trim().replace(/^@/, "").toLowerCase();
    const matches = needle
      ? users.filter((u) =>
          [u.name, u.email, u.handle ?? ""].some((field) => field.toLowerCase().includes(needle))
        )
      : users;
    return [...matches].sort((a, b) => compare(sort, a, b));
  }, [query, sort, users]);

  const emails = visible.map((u) => u.email).filter((email) => email.includes("@"));

  async function copyEmails() {
    if (emails.length === 0) return;
    try {
      await navigator.clipboard.writeText(emails.join(","));
      toast.success(`Copied ${emails.length} ${emails.length === 1 ? "email" : "emails"}`);
    } catch {
      // The Clipboard API can fail in insecure contexts or when permission is denied.
      toast.error("Couldn't copy the emails. Try again.");
    }
  }

  return (
    <>
      <Head>
        <title>Members — Admin — Comunl</title>
        <meta content="noindex" name="robots" />
      </Head>

      <Box sx={{ maxWidth: 1100, mx: "auto", px: { xs: 2.5, sm: 3 }, py: 5 }}>
        <Box
          component={Link}
          href={`/admin?tenant=${encodeURIComponent(tenantId)}`}
          sx={{
            alignItems: "center",
            color: tokens.muted,
            display: "inline-flex",
            fontSize: "0.875rem",
            fontWeight: 600,
            gap: 0.5,
            mb: 2,
            textDecoration: "none",
            "&:hover": { color: tokens.orange },
          }}
        >
          <ArrowBackRoundedIcon sx={{ fontSize: 18 }} />
          Admin
        </Box>

        <Box sx={{ alignItems: "baseline", display: "flex", flexWrap: "wrap", gap: 1.5, mb: 3 }}>
          <Typography sx={{ fontSize: "clamp(36px, 7vw, 52px)", lineHeight: 1 }} variant="h1">
            Members ({users.length.toLocaleString()})
          </Typography>
          <Typography sx={{ color: tokens.muted }} variant="caption">
            {siteName}
          </Typography>
        </Box>

        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mb: 2 }}>
          <TextField
            placeholder="Search name, email or handle"
            size="small"
            slotProps={{
              htmlInput: { "aria-label": "Search members" },
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchRoundedIcon fontSize="small" />
                  </InputAdornment>
                ),
              },
            }}
            sx={{ flex: { xs: "1 1 100%", sm: "1 1 280px" } }}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <TextField
            select
            label="Sort by"
            size="small"
            sx={{ flex: { xs: "1 1 0", sm: "0 0 210px" }, minWidth: 0 }}
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
          >
            {SORT_OPTIONS.map((o) => (
              <MenuItem key={o.value} value={o.value}>
                {o.label}
              </MenuItem>
            ))}
          </TextField>
          <Button
            disabled={emails.length === 0}
            startIcon={<ContentCopyRoundedIcon />}
            sx={{ flexShrink: 0, height: 40 }}
            variant="outlined"
            onClick={copyEmails}
          >
            Copy emails
          </Button>
        </Box>

        <Typography sx={{ color: tokens.muted, display: "block", mb: 1 }} variant="caption">
          {query.trim()
            ? `${visible.length.toLocaleString()} of ${users.length.toLocaleString()} shown`
            : `${users.length.toLocaleString()} total`}
        </Typography>

        <Box
          sx={{
            background: "#fff",
            border: `1.5px solid ${tokens.border}`,
            borderRadius: "20px",
            boxShadow: "0 1px 4px rgba(26,31,58,0.06)",
            overflow: "hidden",
          }}
        >
          {/* Column headers — only where rows are laid out as a table. */}
          <Box
            sx={{
              ...ROW_GRID,
              borderBottom: `1px solid ${tokens.border}`,
              color: tokens.muted,
              display: { xs: "none", sm: "grid" },
              fontSize: "0.6875rem",
              fontWeight: 700,
              letterSpacing: "0.06em",
              px: 2,
              py: 1,
              textTransform: "uppercase",
            }}
          >
            <Box sx={{ gridArea: "member" }}>Member</Box>
            <Box sx={{ gridArea: "email" }}>Email</Box>
            <Box sx={{ gridArea: "joined" }}>Joined</Box>
            <Box sx={{ gridArea: "seen" }}>Last seen</Box>
            <Box sx={{ gridArea: "rsvps", textAlign: "right" }}>RSVPs</Box>
            <Box sx={{ gridArea: "hosted", textAlign: "right" }}>Hosted</Box>
          </Box>

          {visible.length === 0 ? (
            <Typography sx={{ color: tokens.muted, py: 4, textAlign: "center" }} variant="body2">
              {users.length === 0 ? "No members yet." : "No members match your search."}
            </Typography>
          ) : (
            visible.map((u) => <UserRow key={u.userId} user={u} />)
          )}
        </Box>
      </Box>
    </>
  );
}

function UserRow({ user: u }: { user: AdminUserRow }) {
  const where = [u.city, u.state].filter(Boolean).join(", ");
  const sub = [u.handle ? `@${u.handle}` : "", where].filter(Boolean).join(" · ");
  const xsOnly = { display: { xs: "inline", sm: "none" } };

  return (
    <Box
      sx={{
        ...ROW_GRID,
        alignItems: "center",
        borderBottom: `1px solid rgba(26,31,58,0.06)`,
        fontSize: "0.8125rem",
        px: 2,
        py: 1.5,
        "&:last-of-type": { borderBottom: "none" },
      }}
    >
      <Box
        sx={{ alignItems: "center", display: "flex", gap: 1.25, gridArea: "member", minWidth: 0 }}
      >
        <Avatar src={u.image ?? undefined} sx={{ fontSize: "0.875rem", height: 36, width: 36 }}>
          {u.name[0]?.toUpperCase()}
        </Avatar>
        <Box sx={{ minWidth: 0 }}>
          {u.handle ? (
            <Typography
              noWrap
              component={Link}
              href={`/profile/${u.handle}`}
              sx={{
                color: tokens.orange,
                display: "block",
                fontSize: "0.9375rem",
                fontWeight: 600,
                textDecoration: "none",
                "&:hover": { textDecoration: "underline" },
              }}
            >
              {u.name}
            </Typography>
          ) : (
            <Typography noWrap sx={{ fontSize: "0.9375rem", fontWeight: 600 }}>
              {u.name}
            </Typography>
          )}
          {sub && (
            <Typography noWrap sx={{ color: tokens.muted }} variant="caption">
              {sub}
            </Typography>
          )}
        </Box>
      </Box>

      <Box sx={{ gridArea: "email", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>
        {u.email.includes("@") ? (
          <Box
            component="a"
            href={`mailto:${u.email}`}
            sx={{ color: tokens.navy, overflowWrap: "anywhere", textDecoration: "none" }}
          >
            {u.email}
          </Box>
        ) : (
          u.email
        )}
      </Box>

      <Box sx={{ color: tokens.muted, gridArea: "joined" }}>
        <Box component="span" sx={xsOnly}>
          Joined{" "}
        </Box>
        {formatDate(u.createdAt)}
      </Box>
      <Box sx={{ color: tokens.muted, gridArea: "seen" }}>
        <Box component="span" sx={xsOnly}>
          Seen{" "}
        </Box>
        {formatDate(u.lastSeenAt)}
      </Box>
      <Box
        sx={{
          color: tokens.muted,
          fontVariantNumeric: "tabular-nums",
          gridArea: "rsvps",
          textAlign: { xs: "left", sm: "right" },
        }}
      >
        {u.rsvps}
        <Box component="span" sx={xsOnly}>
          {u.rsvps === 1 ? " RSVP" : " RSVPs"}
        </Box>
      </Box>
      <Box
        sx={{
          color: tokens.muted,
          fontVariantNumeric: "tabular-nums",
          gridArea: "hosted",
          textAlign: { xs: "left", sm: "right" },
        }}
      >
        {u.hosted}
        <Box component="span" sx={xsOnly}>
          {" hosted"}
        </Box>
      </Box>
    </Box>
  );
}

export const getServerSideProps: GetServerSideProps = async (context) => {
  const denied = await adminGuard(context);
  if (denied) return denied;

  const site = getSiteConfig();
  const tenants = await getKnownTenants();
  // Same rule as the dashboard: only communities that actually exist.
  const requested = context.query.tenant as string | undefined;
  const tenantId =
    requested && tenants.some((t) => t.tenantId === requested) ? requested : site.tenantId;

  const users = await getAdminUsers(tenantId);

  return {
    props: {
      siteName: tenantId === site.tenantId ? site.name : tenantId,
      tenantId,
      users,
    },
  };
};
