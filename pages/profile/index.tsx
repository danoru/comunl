import CelebrationRoundedIcon from "@mui/icons-material/CelebrationRounded";
import EditRoundedIcon from "@mui/icons-material/EditRounded";
import LogoutRoundedIcon from "@mui/icons-material/LogoutRounded";
import { Chip } from "@mui/material";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Divider from "@mui/material/Divider";
import Skeleton from "@mui/material/Skeleton";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import type { GetServerSideProps } from "next";
import Head from "next/head";
import Link from "next/link";
import { useSession, signIn, signOut } from "next-auth/react";
import React, { useState, useEffect } from "react";

import { apiErrorMessage, useToast } from "../../src/components/Toast";
import type { SerializedUser, SerializedGuest } from "../../src/models";
import { tokens } from "../../src/styles/theme";

import { siteTime } from "@/lib/dates";
import { DIETARY_OPTIONS } from "@/lib/dietary";

// ─── Profile fields config ────────────────────────────────────────────────────

const FIELDS: {
  key: keyof Pick<SerializedUser, "name" | "phone" | "city" | "state" | "dietaryPreferences">;
  label: string;
  placeholder: string;
  type?: string;
}[] = [
  { key: "name", label: "Display name", placeholder: "How you appear on RSVPs" },
  { key: "phone", label: "Phone number", placeholder: "Optional — for event updates", type: "tel" },
  { key: "city", label: "City", placeholder: "e.g. Los Angeles" },
  { key: "state", label: "State / Region", placeholder: "e.g. CA" },
];

export default function ProfilePage() {
  const { data: session, status } = useSession();
  const toast = useToast();
  const [profile, setProfile] = useState<SerializedUser | null>(null);
  const [rsvps, setRsvps] = useState<SerializedGuest[]>([]);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Partial<SerializedUser>>({});
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [otherDiet, setOtherDiet] = useState("");

  // Fetch profile + RSVP history on mount
  useEffect(() => {
    if (status !== "authenticated") return;

    Promise.all([
      fetch("/api/users/profile").then(async (r) => {
        if (!r.ok) throw new Error(await apiErrorMessage(r, "Couldn't load your profile."));
        return r.json();
      }),
      fetch("/api/users/rsvps")
        .then((r) => r.json())
        .catch(() => []),
    ])
      .then(([profileData, rsvpData]) => {
        setProfile(profileData);
        setForm(profileData);
        setRsvps(Array.isArray(rsvpData) ? rsvpData : []);
      })
      .catch(() => toast.error("Couldn't load your profile."))
      .finally(() => setLoading(false));
  }, [status, toast]);

  async function handleSave() {
    setSaving(true);
    try {
      const res = await fetch("/api/users/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name,
          phone: form.phone,
          city: form.city,
          state: form.state,
          dietaryPreferences: form.dietaryPreferences,
        }),
      });
      if (!res.ok) {
        toast.error(await apiErrorMessage(res, "Couldn't save your profile. Try again."));
        return;
      }
      const updated = await res.json();
      setProfile(updated);
      setForm(updated);
      setEditing(false);
      toast.success("Profile updated");
    } catch {
      toast.error("Couldn't save your profile. Try again.");
    } finally {
      setSaving(false);
    }
  }

  // Not signed in
  if (status === "unauthenticated") {
    return (
      <>
        <Head>
          <title>Profile — Comunl</title>
        </Head>
        <Box
          sx={{
            minHeight: "80svh",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            px: 3,
            gap: 2,
          }}
        >
          <Typography sx={{ fontSize: "3rem" }}>👤</Typography>
          <Typography sx={{ fontSize: "clamp(28px, 6vw, 40px)" }} variant="h2">
            Your Profile
          </Typography>
          <Typography sx={{ color: tokens.muted, maxWidth: 320 }}>
            Sign in to manage your profile, track your RSVPs, and more.
          </Typography>
          <Button size="large" variant="contained" onClick={() => signIn("google")}>
            Sign in with Google
          </Button>
        </Box>
      </>
    );
  }

  const userImage = session?.user?.image ?? undefined;
  const userName = profile?.name ?? session?.user?.name ?? "You";

  return (
    <>
      <Head>
        <title>Profile — Comunl</title>
      </Head>

      <Box sx={{ maxWidth: 600, mx: "auto", px: { xs: 2.5, sm: 3 }, py: 5 }}>
        {/* Header */}
        <Box sx={{ display: "flex", alignItems: "center", gap: 2.5, mb: 4 }}>
          <Avatar
            src={userImage}
            sx={{ width: 72, height: 72, fontSize: "1.75rem", background: tokens.orange }}
          >
            {userName[0]?.toUpperCase()}
          </Avatar>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontSize: "clamp(24px, 6vw, 36px)", lineHeight: 1.1 }} variant="h2">
              {loading ? <Skeleton width={200} /> : userName}
            </Typography>
            <Typography sx={{ color: tokens.muted }} variant="caption">
              {session?.user?.email}
            </Typography>
          </Box>
          <Button
            size="small"
            startIcon={<LogoutRoundedIcon />}
            sx={{
              borderRadius: 100,
              borderColor: tokens.border,
              color: tokens.muted,
              flexShrink: 0,
            }}
            variant="outlined"
            onClick={() => signOut({ callbackUrl: "/" })}
          >
            Sign out
          </Button>
        </Box>

        {/* Profile fields */}
        <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 2 }}>
          <SectionLabel>Profile Info</SectionLabel>
          {!editing && (
            <Button
              size="small"
              startIcon={<EditRoundedIcon />}
              sx={{ borderRadius: 100, color: tokens.muted, fontSize: "0.8125rem" }}
              onClick={() => setEditing(true)}
            >
              Edit
            </Button>
          )}
        </Box>

        <Box
          sx={{
            background: "#fff",
            border: `1.5px solid ${tokens.border}`,
            borderRadius: "16px",
            overflow: "hidden",
            mb: 4,
          }}
        >
          {FIELDS.map((field, i) => (
            <Box key={field.key}>
              {i > 0 && <Divider />}
              <Box sx={{ px: 2.5, py: 1.75 }}>
                <Typography
                  sx={{
                    fontWeight: 700,
                    letterSpacing: "0.04em",
                    textTransform: "uppercase",
                    color: tokens.muted,
                    display: "block",
                    mb: 0.5,
                  }}
                  variant="caption"
                >
                  {field.label}
                </Typography>
                {editing ? (
                  <TextField
                    fullWidth
                    InputProps={{ disableUnderline: false }}
                    placeholder={field.placeholder}
                    size="small"
                    type={field.type ?? "text"}
                    value={(form as any)[field.key] ?? ""}
                    variant="standard"
                    onChange={(e) => setForm((prev) => ({ ...prev, [field.key]: e.target.value }))}
                  />
                ) : loading ? (
                  <Skeleton height={20} width={160} />
                ) : (
                  <Typography
                    sx={{
                      fontSize: "0.9375rem",
                      color: (profile as any)?.[field.key] ? tokens.navy : tokens.mutedLight,
                      fontStyle: (profile as any)?.[field.key] ? "normal" : "italic",
                    }}
                  >
                    {(profile as any)?.[field.key] || field.placeholder}
                  </Typography>
                )}
              </Box>
            </Box>
          ))}
        </Box>
        <Box sx={{ mb: editing ? 0 : 4 }}>
          <Box
            sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 1.5 }}
          >
            <SectionLabel>Dietary Preferences</SectionLabel>
          </Box>

          {editing ? (
            <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
                {DIETARY_OPTIONS.map((opt) => {
                  const selected = (form.dietaryPreferences ?? []).includes(opt);
                  return (
                    <Chip
                      key={opt}
                      label={opt}
                      sx={{
                        cursor: "pointer",
                        background: selected ? tokens.orangeGlow : "#fff",
                        border: `1.5px solid ${selected ? tokens.orange : tokens.border}`,
                        color: selected ? tokens.orange : tokens.navy,
                        fontWeight: selected ? 600 : 400,
                        "&:hover": { borderColor: tokens.orange },
                      }}
                      onClick={() =>
                        setForm((prev) => {
                          const current = prev.dietaryPreferences ?? [];
                          return {
                            ...prev,
                            dietaryPreferences: selected
                              ? current.filter((v) => v !== opt)
                              : [...current, opt],
                          };
                        })
                      }
                    />
                  );
                })}
              </Box>

              {/* Custom / other */}
              <Box sx={{ display: "flex", gap: 1 }}>
                <TextField
                  placeholder="Other (e.g. no cilantro)"
                  size="small"
                  sx={{ flex: 1 }}
                  value={otherDiet}
                  onChange={(e) => setOtherDiet(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && otherDiet.trim()) {
                      const val = otherDiet.trim();
                      setForm((prev) => ({
                        ...prev,
                        dietaryPreferences: [...new Set([...(prev.dietaryPreferences ?? []), val])],
                      }));
                      setOtherDiet("");
                    }
                  }}
                />
                <Button
                  disabled={!otherDiet.trim()}
                  size="small"
                  sx={{ borderRadius: 100, borderColor: tokens.border, color: tokens.muted }}
                  variant="outlined"
                  onClick={() => {
                    const val = otherDiet.trim();
                    if (!val) return;
                    setForm((prev) => ({
                      ...prev,
                      dietaryPreferences: [...new Set([...(prev.dietaryPreferences ?? []), val])],
                    }));
                    setOtherDiet("");
                  }}
                >
                  Add
                </Button>
              </Box>

              {/* Show custom (non-predefined) values as removable chips */}
              {(form.dietaryPreferences ?? [])
                .filter((v) => !(DIETARY_OPTIONS as readonly string[]).includes(v))
                .map((custom) => (
                  <Chip
                    key={custom}
                    label={custom}
                    sx={{
                      alignSelf: "flex-start",
                      background: tokens.creamDark,
                      border: `1.5px solid ${tokens.border}`,
                      fontWeight: 500,
                    }}
                    onDelete={() =>
                      setForm((prev) => ({
                        ...prev,
                        dietaryPreferences: (prev.dietaryPreferences ?? []).filter(
                          (v) => v !== custom
                        ),
                      }))
                    }
                  />
                ))}
            </Box>
          ) : (
            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
              {(profile?.dietaryPreferences ?? []).length === 0 ? (
                <Typography
                  sx={{ color: tokens.mutedLight, fontStyle: "italic" }}
                  variant="caption"
                >
                  None set
                </Typography>
              ) : (
                (profile?.dietaryPreferences ?? []).map((pref) => (
                  <Chip
                    key={pref}
                    label={pref}
                    size="small"
                    sx={{
                      background: tokens.orangeGlow,
                      border: `1.5px solid ${tokens.orange}`,
                      color: tokens.orange,
                      fontWeight: 600,
                      fontSize: "0.8125rem",
                    }}
                  />
                ))
              )}
            </Box>
          )}
        </Box>

        {editing && (
          <Box sx={{ display: "flex", gap: 1.5, mb: 4 }}>
            <Button disabled={saving} sx={{ flex: 1 }} variant="contained" onClick={handleSave}>
              {saving ? "Saving…" : "Save Changes"}
            </Button>
            <Button
              sx={{ borderRadius: 100, borderColor: tokens.border, color: tokens.muted }}
              variant="outlined"
              onClick={() => {
                setEditing(false);
                setForm(profile ?? {});
              }}
            >
              Cancel
            </Button>
          </Box>
        )}

        <Divider sx={{ mb: 4 }} />

        {/* Event history */}
        <SectionLabel>Events I've Attended</SectionLabel>

        {loading ? (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} height={72} sx={{ borderRadius: "12px" }} />
            ))}
          </Box>
        ) : rsvps.length === 0 ? (
          <Box sx={{ textAlign: "center", py: 6, color: tokens.muted }}>
            <CelebrationRoundedIcon sx={{ fontSize: 40, mb: 1.5, opacity: 0.3 }} />
            <Typography>No events yet — RSVP to one!</Typography>
            <Link href="/events" style={{ textDecoration: "none" }}>
              <Button
                size="small"
                sx={{ mt: 2, borderRadius: 100, borderColor: tokens.border, color: tokens.muted }}
                variant="outlined"
              >
                Browse Events
              </Button>
            </Link>
          </Box>
        ) : (
          <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
            {rsvps.map((rsvp) => (
              <Box
                key={rsvp._id}
                sx={{
                  background: "#fff",
                  border: `1.5px solid ${tokens.border}`,
                  borderRadius: "14px",
                  p: "14px 18px",
                  display: "flex",
                  alignItems: "center",
                  gap: 2,
                }}
              >
                <CelebrationRoundedIcon sx={{ color: tokens.orange, flexShrink: 0 }} />
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography
                    sx={{
                      fontWeight: 600,
                      fontSize: "0.9375rem",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {/* eventTitle would be joined from the events collection — see rsvps API below */}
                    {(rsvp as any).eventTitle ?? rsvp.eventId}
                  </Typography>
                  <Typography sx={{ color: tokens.muted }} variant="caption">
                    {rsvp.status === "invited"
                      ? "Invited · waiting for your answer"
                      : `${
                          rsvp.status === "maybe"
                            ? "Maybe"
                            : rsvp.status === "declined"
                              ? "Can't make it"
                              : "Going"
                        } · RSVP'd ${siteTime(rsvp.createdAt).format("MMM D, YYYY")}`}
                    {rsvp.status !== "declined" &&
                      rsvp.totalCount > 1 &&
                      ` · +${rsvp.totalCount - 1} guests`}
                  </Typography>
                </Box>
                <Link href={`/events/${rsvp.eventId}`} style={{ textDecoration: "none" }}>
                  <Button
                    size="small"
                    sx={{
                      borderRadius: 100,
                      color: tokens.muted,
                      fontSize: "0.75rem",
                      flexShrink: 0,
                    }}
                  >
                    View →
                  </Button>
                </Link>
              </Box>
            ))}
          </Box>
        )}
      </Box>
    </>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <Typography
      sx={{
        fontFamily: '"Bebas Neue", sans-serif',
        fontSize: "0.8125rem",
        letterSpacing: "0.2em",
        color: tokens.muted,
        display: "block",
        mb: 1.5,
      }}
      variant="caption"
    >
      {children}
    </Typography>
  );
}

// Profile page is client-rendered — session loaded client-side
export const getServerSideProps: GetServerSideProps = async () => {
  return { props: {} };
};
