import AddRoundedIcon from "@mui/icons-material/AddRounded";
import CloseIcon from "@mui/icons-material/Close";
import ExpandLessRoundedIcon from "@mui/icons-material/ExpandLessRounded";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import Alert from "@mui/material/Alert";
import Avatar from "@mui/material/Avatar";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Chip from "@mui/material/Chip";
import Collapse from "@mui/material/Collapse";
import Dialog from "@mui/material/Dialog";
import DialogActions from "@mui/material/DialogActions";
import DialogContent from "@mui/material/DialogContent";
import DialogTitle from "@mui/material/DialogTitle";
import Divider from "@mui/material/Divider";
import IconButton from "@mui/material/IconButton";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useSession, signIn } from "next-auth/react";
import React, { useState } from "react";

import type { SerializedGuest } from "../../models";
import { tokens } from "../../styles/theme";
import ConfirmDialog from "../ConfirmDialog";
import { apiErrorMessage, useToast } from "../Toast";

const MAX_ADDITIONAL = 20;

const PIP_COLORS = [
  tokens.orange,
  tokens.pink,
  tokens.green,
  "#6C63FF",
  tokens.yellow,
  "#00BCD4",
  "#FF5722",
  "#4CAF50",
];

interface GuestListProps {
  guests: SerializedGuest[];
  totalCount: number;
}

export function GuestList({ guests }: GuestListProps) {
  const [expandedGuest, setExpandedGuest] = useState<string | null>(null);

  if (guests.length === 0) {
    return (
      <Typography sx={{ fontStyle: "italic", color: tokens.mutedLight }} variant="caption">
        No one yet — be the first!
      </Typography>
    );
  }

  return (
    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
      {guests.map((guest, i) => {
        const additionalGuests = guest.additionalGuests ?? [];
        const hasAdditional = additionalGuests.length > 0;
        const namedAdditional = additionalGuests.filter((g) => g.name);
        const isExpanded = expandedGuest === guest._id;

        return (
          <Box key={guest._id}>
            <Box
              sx={{
                display: "flex",
                alignItems: "center",
                gap: 0.75,
                background: "#fff",
                border: `1.5px solid ${tokens.border}`,
                borderRadius: "100px",
                pl: 0.625,
                pr: hasAdditional ? 0.75 : 1.75,
                py: 0.5,
                cursor: hasAdditional ? "pointer" : "default",
              }}
              onClick={() => hasAdditional && setExpandedGuest(isExpanded ? null : guest._id)}
            >
              {guest.userId ? (
                <Avatar
                  src={undefined}
                  sx={{
                    width: 26,
                    height: 26,
                    fontSize: "0.6875rem",
                    background: PIP_COLORS[i % PIP_COLORS.length],
                  }}
                >
                  {guest.displayName[0]?.toUpperCase()}
                </Avatar>
              ) : (
                <Box
                  sx={{
                    width: 26,
                    height: 26,
                    borderRadius: "50%",
                    background: PIP_COLORS[i % PIP_COLORS.length],
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: "0.6875rem",
                    fontWeight: 700,
                    color: "#fff",
                    flexShrink: 0,
                  }}
                >
                  {guest.displayName[0]?.toUpperCase() ?? "?"}
                </Box>
              )}

              <Typography sx={{ fontSize: "0.875rem", fontWeight: 500 }}>
                {guest.displayName}
              </Typography>

              {hasAdditional && (
                <Chip
                  label={`+${additionalGuests.length}`}
                  size="small"
                  sx={{
                    height: 20,
                    fontSize: "0.7rem",
                    fontWeight: 700,
                    background: tokens.orangeGlow,
                    color: tokens.orange,
                    ml: 0.25,
                  }}
                />
              )}

              {namedAdditional.length > 0 && (
                <IconButton
                  aria-label={
                    isExpanded
                      ? `Hide ${guest.displayName}'s guests`
                      : `Show ${guest.displayName}'s guests`
                  }
                  size="small"
                  sx={{ p: 0.25, ml: -0.25 }}
                >
                  {isExpanded ? (
                    <ExpandLessRoundedIcon sx={{ fontSize: 16, color: tokens.muted }} />
                  ) : (
                    <ExpandMoreRoundedIcon sx={{ fontSize: 16, color: tokens.muted }} />
                  )}
                </IconButton>
              )}
            </Box>

            {namedAdditional.length > 0 && (
              <Collapse in={isExpanded}>
                <Box
                  sx={{
                    pl: 4,
                    pt: 0.75,
                    display: "flex",
                    flexDirection: "column",
                    gap: 0.5,
                  }}
                >
                  {namedAdditional.map((g, j) => (
                    <Typography key={j} sx={{ color: tokens.muted }} variant="caption">
                      + {g.name}
                    </Typography>
                  ))}
                </Box>
              </Collapse>
            )}
          </Box>
        );
      })}
    </Box>
  );
}

interface RSVPBarProps {
  eventId: string;
  totalCount: number;
  eventTitle: string;
  eventDate: string;
  allowAnonymous: boolean;
  // This visitor's own RSVP, if they have one (they can then edit or cancel it).
  myGuest: SerializedGuest | null;
  onRSVP: (guest: SerializedGuest) => void;
  onUpdated: (guest: SerializedGuest) => void;
  onCancelled: (guestId: string) => void;
  // Compact single-row version, for when the bar is pinned to the bottom of
  // the screen on a phone.
  compact?: boolean;
}

interface EditRsvpDialogProps {
  open: boolean;
  eventId: string;
  guest: SerializedGuest;
  onClose: () => void;
  onSaved: (guest: SerializedGuest) => void;
}

// Change the plus-ones (and, for guests without an account, the name) on an
// RSVP the viewer already made.
function EditRsvpDialog({ open, eventId, guest, onClose, onSaved }: EditRsvpDialogProps) {
  const toast = useToast();
  const hasAccount = !!guest.userId;
  const [name, setName] = useState(guest.displayName);
  const [additional, setAdditional] = useState<{ name: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  React.useEffect(() => {
    if (!open) return;
    setName(guest.displayName);
    setAdditional((guest.additionalGuests ?? []).map((g) => ({ name: g.name ?? "" })));
    setError("");
  }, [open, guest]);

  async function handleSave() {
    if (saving) return;
    const displayName = name.trim();
    if (!hasAccount && !displayName) {
      setError("Please enter your name.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/${eventId}/rsvp`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guestId: guest._id,
          ...(hasAccount ? {} : { displayName }),
          additionalGuests: additional.map((g) => ({ name: g.name.trim() || undefined })),
        }),
      });
      if (!res.ok) {
        toast.error(await apiErrorMessage(res, "Couldn't update your RSVP. Try again."));
        return;
      }
      const updated: SerializedGuest = await res.json();
      onSaved(updated);
      toast.success("RSVP updated");
      onClose();
    } catch {
      toast.error("Couldn't update your RSVP. Try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog fullWidth maxWidth="xs" open={open} onClose={saving ? undefined : onClose}>
      <DialogTitle
        sx={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}
      >
        <Typography sx={{ fontSize: "1.5rem" }} variant="h3">
          Edit your RSVP
        </Typography>
        <IconButton aria-label="Close" disabled={saving} size="small" onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent>
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, pt: 1 }}>
          {!hasAccount && (
            <TextField
              fullWidth
              error={!!error}
              label="Your name *"
              slotProps={{ htmlInput: { maxLength: 100 } }}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          )}

          <Typography sx={{ color: tokens.muted, fontSize: "0.9375rem" }}>
            Who else is coming with you? Leave names blank for anonymous guests.
          </Typography>

          {additional.map((g, i) => (
            <Box key={i} sx={{ display: "flex", gap: 1, alignItems: "center" }}>
              <TextField
                fullWidth
                placeholder={`Guest ${i + 1} name (optional)`}
                size="small"
                value={g.name}
                onChange={(e) =>
                  setAdditional((prev) =>
                    prev.map((x, j) => (j === i ? { name: e.target.value } : x))
                  )
                }
              />
              <IconButton
                aria-label={`Remove guest ${i + 1}`}
                size="small"
                onClick={() => setAdditional((prev) => prev.filter((_, j) => j !== i))}
              >
                <CloseIcon fontSize="small" />
              </IconButton>
            </Box>
          ))}

          <Button
            disabled={additional.length >= MAX_ADDITIONAL}
            size="small"
            startIcon={<AddRoundedIcon />}
            sx={{
              alignSelf: "flex-start",
              borderRadius: 100,
              borderColor: tokens.border,
              color: tokens.muted,
            }}
            variant="outlined"
            onClick={() => setAdditional((prev) => [...prev, { name: "" }])}
          >
            Add another guest
          </Button>

          {error && (
            <Alert severity="error" sx={{ borderRadius: "10px" }}>
              {error}
            </Alert>
          )}
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button disabled={saving} onClick={onClose}>
          Cancel
        </Button>
        <Button disabled={saving} variant="contained" onClick={handleSave}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function RSVPBar({
  eventId,
  totalCount,
  eventTitle,
  eventDate,
  allowAnonymous,
  myGuest,
  onRSVP,
  onUpdated,
  onCancelled,
  compact = false,
}: RSVPBarProps) {
  const toast = useToast();
  const { data: session } = useSession();
  const userId = (session as any)?.userId as string | undefined;
  const isSignedIn = !!userId;
  const userName = session?.user?.name ?? "";
  const userImage = session?.user?.image ?? undefined;

  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"rsvp" | "additional" | "done">("rsvp");
  const [anonName, setAnonName] = useState("");
  const [additional, setAdditional] = useState<{ name: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [keyboardHeight, setKeyboardHeight] = React.useState(0);
  const [editOpen, setEditOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  React.useEffect(() => {
    if (!open) return;

    const onResize = () => {
      const viewport = window.visualViewport;
      if (!viewport) return;
      const keyboardH = window.innerHeight - viewport.height - viewport.offsetTop;
      setKeyboardHeight(Math.max(0, keyboardH));
    };

    window.visualViewport?.addEventListener("resize", onResize);
    window.visualViewport?.addEventListener("scroll", onResize);
    return () => {
      window.visualViewport?.removeEventListener("resize", onResize);
      window.visualViewport?.removeEventListener("scroll", onResize);
      setKeyboardHeight(0);
    };
  }, [open]);

  function handleOpen() {
    setStep("rsvp");
    setOpen(true);
    setError("");
  }
  function handleClose() {
    setOpen(false);
    setTimeout(() => {
      setStep("rsvp");
      setAnonName("");
      setAdditional([]);
      setError("");
    }, 300);
  }

  function addAdditionalSlot() {
    setAdditional((prev) => [...prev, { name: "" }]);
  }

  function updateAdditional(index: number, name: string) {
    setAdditional((prev) => prev.map((g, i) => (i === index ? { name } : g)));
  }

  function removeAdditional(index: number) {
    setAdditional((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSubmit() {
    if (loading) return;
    const displayName = isSignedIn ? userName : anonName.trim();
    if (!displayName) {
      setError("Please enter your name.");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const res = await fetch(`/api/${eventId}/rsvp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName,
          additionalGuests: additional.map((g) => ({
            name: g.name.trim() || undefined,
          })),
        }),
      });

      if (res.status === 409) {
        toast.error("You've already RSVP'd to this event!");
        return;
      }
      if (!res.ok) {
        toast.error(await apiErrorMessage(res, "Couldn't save your RSVP. Try again."));
        return;
      }

      const guest: SerializedGuest = await res.json();
      onRSVP(guest);
      setStep("done");
    } catch {
      toast.error("Couldn't save your RSVP. Try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleCancelRsvp() {
    if (!myGuest || cancelling) return;
    setCancelling(true);
    try {
      const res = await fetch(`/api/${eventId}/rsvp`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guestId: myGuest._id }),
      });
      if (!res.ok) {
        toast.error(await apiErrorMessage(res, "Couldn't cancel your RSVP. Try again."));
        return;
      }
      onCancelled(myGuest._id);
      setCancelOpen(false);
      toast.success("RSVP cancelled");
    } catch {
      toast.error("Couldn't cancel your RSVP. Try again.");
    } finally {
      setCancelling(false);
    }
  }

  const plusCount = myGuest?.additionalGuests?.length ?? 0;
  const countLabel = totalCount === 1 ? "1 person has RSVP'd" : `${totalCount} people have RSVP'd`;

  return (
    <>
      <Box
        sx={{
          background: tokens.navy,
          display: "flex",
          justifyContent: "space-between",
          gap: 1.5,
          ...(compact
            ? {
                borderRadius: "18px",
                p: "10px 12px 10px 18px",
                alignItems: "center",
                boxShadow: "0 8px 28px rgba(26,31,58,0.35)",
              }
            : {
                borderRadius: "16px",
                p: "16px 20px",
                // With two buttons the text has no room beside them on a phone.
                flexDirection: { xs: myGuest ? "column" : "row", sm: "row" },
                alignItems: { xs: myGuest ? "stretch" : "center", sm: "center" },
                mb: 3.5,
              }),
        }}
      >
        <Box sx={{ minWidth: 0 }}>
          <Typography
            sx={{
              color: "#fff",
              fontWeight: 600,
              fontSize: compact ? "0.9375rem" : "1rem",
              mb: 0.25,
            }}
          >
            {myGuest
              ? compact
                ? `You're going${plusCount > 0 ? ` +${plusCount}` : ""}`
                : `You're going · ${plusCount > 0 ? `you + ${plusCount}` : "just you"}`
              : "Are you coming?"}
          </Typography>
          <Typography sx={{ color: "rgba(255,255,255,0.5)", fontSize: "0.8125rem" }}>
            {countLabel}
          </Typography>
        </Box>
        {myGuest ? (
          <Box
            sx={{ display: "flex", gap: 1, flexShrink: 0, flexWrap: compact ? "nowrap" : "wrap" }}
          >
            <Button
              size="small"
              sx={{ whiteSpace: "nowrap" }}
              variant="contained"
              onClick={() => setEditOpen(true)}
            >
              Edit
            </Button>
            <Button
              size="small"
              sx={{
                whiteSpace: "nowrap",
                color: "#fff",
                borderColor: "rgba(255,255,255,0.4)",
              }}
              variant="outlined"
              onClick={() => setCancelOpen(true)}
            >
              {compact ? "Can't go" : "Can't make it"}
            </Button>
          </Box>
        ) : (
          <Button
            sx={{ whiteSpace: "nowrap", flexShrink: 0 }}
            variant="contained"
            onClick={handleOpen}
          >
            {compact ? "RSVP" : "I'm Attending →"}
          </Button>
        )}
      </Box>

      {myGuest && (
        <>
          <EditRsvpDialog
            eventId={eventId}
            guest={myGuest}
            open={editOpen}
            onClose={() => setEditOpen(false)}
            onSaved={onUpdated}
          />
          <ConfirmDialog
            destructive
            body="You'll come off the guest list. You can RSVP again any time."
            busy={cancelling}
            confirmLabel="Cancel RSVP"
            open={cancelOpen}
            title="Can't make it?"
            onCancel={() => setCancelOpen(false)}
            onConfirm={handleCancelRsvp}
          />
        </>
      )}

      <Dialog
        fullWidth
        maxWidth="xs"
        open={open}
        PaperProps={{
          sx: {
            borderRadius: "24px 24px 0 0",
            m: 0,
            position: "fixed",
            bottom: keyboardHeight,
            left: 0,
            right: 0,
            maxWidth: "100%",
            maxHeight: "90svh",
            overflowY: "auto",
            transition: "bottom 0.15s ease",
          },
        }}
        onClose={handleClose}
      >
        <DialogTitle
          sx={{
            pb: 0,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
          }}
        >
          <Box>
            <Typography sx={{ fontSize: "1.75rem" }} variant="h3">
              {step === "done" ? "You're in! 🎉" : "RSVP"}
            </Typography>
            {step !== "done" && (
              <Typography variant="caption">
                {eventTitle} · {eventDate}
              </Typography>
            )}
          </Box>
          <IconButton aria-label="Close" size="small" onClick={handleClose}>
            <CloseIcon />
          </IconButton>
        </DialogTitle>

        <DialogContent sx={{ pt: 2, pb: "env(safe-area-inset-bottom, 16px)" }}>
          {step === "done" ? (
            <Box sx={{ textAlign: "center", py: 3 }}>
              <Typography sx={{ fontSize: "3rem", mb: 1.5 }}>🎉</Typography>
              <Typography sx={{ color: tokens.muted, mb: 3 }}>
                See you at {eventTitle}!
                {additional.length > 0 &&
                  ` You're bringing ${additional.length} additional ${additional.length === 1 ? "guest" : "guests"}.`}
              </Typography>
              <Button fullWidth variant="contained" onClick={handleClose}>
                Close
              </Button>
            </Box>
          ) : step === "additional" ? (
            <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, pb: 2 }}>
              <Typography sx={{ color: tokens.muted, fontSize: "0.9375rem" }}>
                Are you bringing anyone else? Add them below, or leave names blank for anonymous
                guests.
              </Typography>

              {additional.map((g, i) => (
                <Box key={i} sx={{ display: "flex", gap: 1, alignItems: "center" }}>
                  <TextField
                    fullWidth
                    placeholder={`Guest ${i + 1} name (optional)`}
                    size="small"
                    value={g.name}
                    onChange={(e) => updateAdditional(i, e.target.value)}
                  />
                  <IconButton
                    aria-label={`Remove guest ${i + 1}`}
                    size="small"
                    onClick={() => removeAdditional(i)}
                  >
                    <CloseIcon fontSize="small" />
                  </IconButton>
                </Box>
              ))}

              <Button
                size="small"
                startIcon={<AddRoundedIcon />}
                sx={{
                  alignSelf: "flex-start",
                  borderRadius: 100,
                  borderColor: tokens.border,
                  color: tokens.muted,
                }}
                variant="outlined"
                onClick={addAdditionalSlot}
              >
                Add another guest
              </Button>

              <Divider sx={{ my: 0.5 }} />

              <Button
                fullWidth
                disabled={loading}
                size="large"
                variant="contained"
                onClick={handleSubmit}
              >
                {loading ? "Saving…" : "Confirm RSVP →"}
              </Button>
              <Button
                disabled={loading}
                sx={{ color: tokens.muted, fontSize: "0.8125rem" }}
                variant="text"
                onClick={handleSubmit}
              >
                Just me — skip this
              </Button>
            </Box>
          ) : (
            <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, pb: 2 }}>
              {isSignedIn ? (
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1.5,
                    background: tokens.creamDark,
                    borderRadius: "12px",
                    p: "12px 16px",
                  }}
                >
                  <Avatar src={userImage} sx={{ width: 40, height: 40 }}>
                    {userName[0]?.toUpperCase()}
                  </Avatar>
                  <Box>
                    <Typography sx={{ fontWeight: 600, fontSize: "0.9375rem" }}>
                      {userName}
                    </Typography>
                    <Typography sx={{ color: tokens.muted }} variant="caption">
                      RSVP'ing as yourself
                    </Typography>
                  </Box>
                </Box>
              ) : allowAnonymous ? (
                <TextField
                  autoFocus
                  fullWidth
                  error={!!error}
                  label="Your name *"
                  value={anonName}
                  onChange={(e) => setAnonName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    if (!anonName.trim()) {
                      setError("Please enter your name.");
                      return;
                    }
                    setError("");
                    setStep("additional");
                  }}
                />
              ) : (
                <Box sx={{ textAlign: "center", py: 2 }}>
                  <Typography sx={{ mb: 2, color: tokens.muted }}>
                    You need to sign in to RSVP for this event.
                  </Typography>
                  <Button fullWidth variant="contained" onClick={() => signIn("google")}>
                    Sign in with Google
                  </Button>
                </Box>
              )}

              {!isSignedIn && allowAnonymous && (
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    gap: 1,
                    background: tokens.creamDark,
                    borderRadius: "10px",
                    p: "10px 14px",
                  }}
                >
                  <Typography sx={{ color: tokens.muted, flex: 1 }} variant="caption">
                    Sign in to track your event history and save your info.
                  </Typography>
                  <Button
                    size="small"
                    sx={{
                      whiteSpace: "nowrap",
                      borderRadius: 100,
                      borderColor: tokens.border,
                      color: tokens.navy,
                      fontSize: "0.75rem",
                    }}
                    variant="outlined"
                    onClick={() => signIn("google")}
                  >
                    Sign in
                  </Button>
                </Box>
              )}

              {error && (
                <Alert severity="error" sx={{ borderRadius: "10px" }}>
                  {error}
                </Alert>
              )}

              {(isSignedIn || allowAnonymous) && (
                <Button
                  fullWidth
                  size="large"
                  variant="contained"
                  onClick={() => {
                    if (!isSignedIn && !anonName.trim()) {
                      setError("Please enter your name.");
                      return;
                    }
                    setError("");
                    setStep("additional");
                  }}
                >
                  Next →
                </Button>
              )}
            </Box>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
