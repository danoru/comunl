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
import ToggleButton from "@mui/material/ToggleButton";
import ToggleButtonGroup from "@mui/material/ToggleButtonGroup";
import Typography from "@mui/material/Typography";
import { useSession, signIn } from "next-auth/react";
import React, { useState } from "react";

import type { RsvpAnswer, SerializedGuest } from "../../models";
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
  // Hosts also see who can't make it and who hasn't answered yet.
  showAll?: boolean;
}

function GroupLabel({ children }: { children: React.ReactNode }) {
  return (
    <Typography
      sx={{
        color: tokens.muted,
        fontSize: "0.75rem",
        fontWeight: 700,
        letterSpacing: "0.06em",
        textTransform: "uppercase",
        mb: 1,
      }}
    >
      {children}
    </Typography>
  );
}

function headcount(guests: SerializedGuest[]): number {
  return guests.reduce((sum, g) => sum + g.totalCount, 0);
}

export function GuestList({ guests, showAll = false }: GuestListProps) {
  const [expandedGuest, setExpandedGuest] = useState<string | null>(null);

  const going = guests.filter((g) => g.status === "going");
  const maybe = guests.filter((g) => g.status === "maybe");
  const declined = showAll ? guests.filter((g) => g.status === "declined") : [];
  const invited = showAll ? guests.filter((g) => g.status === "invited") : [];

  if (going.length + maybe.length + declined.length + invited.length === 0) {
    return (
      <Typography sx={{ fontStyle: "italic", color: tokens.mutedLight }} variant="caption">
        No one yet — be the first!
      </Typography>
    );
  }

  const chips = (list: SerializedGuest[], tentative: boolean) => (
    <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
      {list.map((guest, i) => (
        <GuestChip
          key={guest._id}
          color={PIP_COLORS[i % PIP_COLORS.length]}
          expanded={expandedGuest === guest._id}
          guest={guest}
          tentative={tentative}
          onToggle={() => setExpandedGuest(expandedGuest === guest._id ? null : guest._id)}
        />
      ))}
    </Box>
  );

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
      {going.length > 0 ? (
        chips(going, false)
      ) : (
        <Typography sx={{ fontStyle: "italic", color: tokens.mutedLight }} variant="caption">
          No one has said yes yet.
        </Typography>
      )}

      {maybe.length > 0 && (
        <Box>
          <GroupLabel>Maybe ({headcount(maybe)})</GroupLabel>
          {chips(maybe, true)}
        </Box>
      )}

      {declined.length > 0 && (
        <Box>
          <GroupLabel>Can&apos;t make it ({declined.length})</GroupLabel>
          <Typography sx={{ color: tokens.muted, fontSize: "0.875rem" }}>
            {declined.map((g) => g.displayName).join(", ")}
          </Typography>
        </Box>
      )}

      {invited.length > 0 && (
        <Box>
          <GroupLabel>Invited, no reply yet ({invited.length})</GroupLabel>
          <Typography sx={{ color: tokens.muted, fontSize: "0.875rem" }}>
            {invited.map((g) => g.displayName).join(", ")}
          </Typography>
        </Box>
      )}

      {declined.length + invited.length > 0 && (
        <Typography sx={{ color: tokens.mutedLight }} variant="caption">
          Only hosts see who was invited and who can&apos;t make it.
        </Typography>
      )}
    </Box>
  );
}

interface GuestChipProps {
  guest: SerializedGuest;
  color: string;
  // A "maybe": drawn lighter, with a dashed outline.
  tentative: boolean;
  expanded: boolean;
  onToggle: () => void;
}

function GuestChip({ guest, color, tentative, expanded, onToggle }: GuestChipProps) {
  const additionalGuests = guest.additionalGuests ?? [];
  const hasAdditional = additionalGuests.length > 0;
  const namedAdditional = additionalGuests.filter((g) => g.name);

  return (
    <Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 0.75,
          background: tentative ? "transparent" : "#fff",
          border: `1.5px ${tentative ? "dashed" : "solid"} ${tokens.border}`,
          borderRadius: "100px",
          pl: 0.625,
          pr: hasAdditional ? 0.75 : 1.75,
          py: 0.5,
          cursor: hasAdditional ? "pointer" : "default",
        }}
        onClick={() => hasAdditional && onToggle()}
      >
        <Avatar
          sx={{
            width: 26,
            height: 26,
            fontSize: "0.6875rem",
            fontWeight: 700,
            background: color,
            opacity: tentative ? 0.6 : 1,
          }}
        >
          {guest.displayName[0]?.toUpperCase() ?? "?"}
        </Avatar>

        <Typography
          sx={{
            fontSize: "0.875rem",
            fontWeight: 500,
            color: tentative ? tokens.muted : undefined,
          }}
        >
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
              expanded ? `Hide ${guest.displayName}'s guests` : `Show ${guest.displayName}'s guests`
            }
            size="small"
            sx={{ p: 0.25, ml: -0.25 }}
          >
            {expanded ? (
              <ExpandLessRoundedIcon sx={{ fontSize: 16, color: tokens.muted }} />
            ) : (
              <ExpandMoreRoundedIcon sx={{ fontSize: 16, color: tokens.muted }} />
            )}
          </IconButton>
        )}
      </Box>

      {namedAdditional.length > 0 && (
        <Collapse in={expanded}>
          <Box sx={{ pl: 4, pt: 0.75, display: "flex", flexDirection: "column", gap: 0.5 }}>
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
}

const ANSWERS: { value: RsvpAnswer; label: string }[] = [
  { value: "going", label: "Going" },
  { value: "maybe", label: "Maybe" },
  { value: "declined", label: "Can't go" },
];

// The three answers, as one row of buttons.
function AnswerToggle({
  value,
  disabled,
  onChange,
}: {
  value: RsvpAnswer;
  disabled?: boolean;
  onChange: (value: RsvpAnswer) => void;
}) {
  return (
    <ToggleButtonGroup
      exclusive
      fullWidth
      aria-label="Your answer"
      disabled={disabled}
      size="small"
      value={value}
      onChange={(_, next: RsvpAnswer | null) => next && onChange(next)}
    >
      {ANSWERS.map((a) => (
        <ToggleButton
          key={a.value}
          sx={{
            textTransform: "none",
            fontWeight: 600,
            fontSize: "0.9375rem",
            py: 1,
            color: tokens.navy,
            borderColor: tokens.border,
            "&.Mui-selected, &.Mui-selected:hover": { background: tokens.navy, color: "#fff" },
          }}
          value={a.value}
        >
          {a.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}

// "Who else is coming" rows, shared by the RSVP sheet and the edit dialog.
function PlusOnes({
  value,
  onChange,
}: {
  value: { name: string }[];
  onChange: (next: { name: string }[]) => void;
}) {
  return (
    <>
      {value.map((g, i) => (
        <Box key={i} sx={{ display: "flex", gap: 1, alignItems: "center" }}>
          <TextField
            fullWidth
            placeholder={`Guest ${i + 1} name (optional)`}
            size="small"
            slotProps={{ htmlInput: { maxLength: 100 } }}
            value={g.name}
            onChange={(e) =>
              onChange(value.map((x, j) => (j === i ? { name: e.target.value } : x)))
            }
          />
          <IconButton
            aria-label={`Remove guest ${i + 1}`}
            size="small"
            onClick={() => onChange(value.filter((_, j) => j !== i))}
          >
            <CloseIcon fontSize="small" />
          </IconButton>
        </Box>
      ))}

      <Button
        disabled={value.length >= MAX_ADDITIONAL}
        size="small"
        startIcon={<AddRoundedIcon />}
        sx={{
          alignSelf: "flex-start",
          borderRadius: 100,
          borderColor: tokens.border,
          color: tokens.muted,
        }}
        variant="outlined"
        onClick={() => onChange([...value, { name: "" }])}
      >
        Add another guest
      </Button>
    </>
  );
}

function NoteField({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  return (
    <TextField
      fullWidth
      label="Note for the host (optional)"
      size="small"
      slotProps={{ htmlInput: { maxLength: 200 } }}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

interface RSVPBarProps {
  eventId: string;
  // People going (with their plus-ones), and people who said maybe.
  totalCount: number;
  maybeCount: number;
  eventTitle: string;
  eventDate: string;
  allowAnonymous: boolean;
  // This visitor's own RSVP or unanswered invitation, if they have one.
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
  // Take the RSVP off the list altogether. Not offered on a personal
  // invitation, whose link would stop working.
  onRemove?: () => void;
}

// Change the answer, the plus-ones and (for guests without an account) the
// name on an RSVP the viewer already made.
function EditRsvpDialog({ open, eventId, guest, onClose, onSaved, onRemove }: EditRsvpDialogProps) {
  const toast = useToast();
  const hasAccount = !!guest.userId;
  const [name, setName] = useState(guest.displayName);
  const [answer, setAnswer] = useState<RsvpAnswer>("going");
  const [note, setNote] = useState("");
  const [additional, setAdditional] = useState<{ name: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  React.useEffect(() => {
    if (!open) return;
    setName(guest.displayName);
    setAnswer(guest.status === "invited" ? "going" : guest.status);
    setNote(guest.note ?? "");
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
          status: answer,
          note: answer === "going" ? "" : note.trim(),
          additionalGuests:
            answer === "declined"
              ? []
              : additional.map((g) => ({ name: g.name.trim() || undefined })),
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
          <AnswerToggle disabled={saving} value={answer} onChange={setAnswer} />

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

          {answer !== "going" && <NoteField value={note} onChange={setNote} />}

          {answer !== "declined" && (
            <>
              <Typography sx={{ color: tokens.muted, fontSize: "0.9375rem" }}>
                Who else is coming with you? Leave names blank for anonymous guests.
              </Typography>
              <PlusOnes value={additional} onChange={setAdditional} />
            </>
          )}

          {error && (
            <Alert severity="error" sx={{ borderRadius: "10px" }}>
              {error}
            </Alert>
          )}

          {onRemove && (
            <Button
              disabled={saving}
              size="small"
              sx={{ alignSelf: "flex-start", color: tokens.muted, fontSize: "0.8125rem", px: 0 }}
              variant="text"
              onClick={onRemove}
            >
              Remove my RSVP altogether
            </Button>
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
  maybeCount,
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
  const [answer, setAnswer] = useState<RsvpAnswer>("going");
  const [note, setNote] = useState("");
  const [additional, setAdditional] = useState<{ name: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [keyboardHeight, setKeyboardHeight] = React.useState(0);
  const [editOpen, setEditOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [removeOpen, setRemoveOpen] = useState(false);
  const [removing, setRemoving] = useState(false);

  // A host's invitation this visitor hasn't answered yet; answering it works
  // like a first RSVP. Anything else in `myGuest` is an answer they gave.
  const invitation = myGuest?.status === "invited" ? myGuest : null;
  const myAnswer = myGuest && !invitation ? myGuest : null;
  // Someone invited by name can answer without an account even when the event
  // otherwise asks guests to sign in.
  const canUseName = allowAnonymous || !!invitation;
  const canAnswer = isSignedIn || canUseName;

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
    setAnswer("going");
    setNote("");
    setAdditional([]);
    setAnonName(invitation && !isSignedIn ? invitation.displayName : "");
    setOpen(true);
    setError("");
  }
  function handleClose() {
    setOpen(false);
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
          status: answer,
          note: answer === "going" ? undefined : note.trim() || undefined,
          additionalGuests:
            answer === "declined"
              ? []
              : additional.map((g) => ({ name: g.name.trim() || undefined })),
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

  // From the first step: a "can't go" is sent straight away; going and maybe
  // go on to the plus-ones.
  function handleNext() {
    if (!isSignedIn && !anonName.trim()) {
      setError("Please enter your name.");
      return;
    }
    setError("");
    if (answer === "declined") handleSubmit();
    else setStep("additional");
  }

  // "Can't make it": the RSVP stays, marked as a no, so the host knows.
  async function handleDecline() {
    if (!myGuest || cancelling) return;
    setCancelling(true);
    try {
      const res = await fetch(`/api/${eventId}/rsvp`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guestId: myGuest._id, status: "declined" }),
      });
      if (!res.ok) {
        toast.error(await apiErrorMessage(res, "Couldn't update your RSVP. Try again."));
        return;
      }
      onUpdated(await res.json());
      setCancelOpen(false);
      toast.success("Got it — you can't make it");
    } catch {
      toast.error("Couldn't update your RSVP. Try again.");
    } finally {
      setCancelling(false);
    }
  }

  async function handleRemoveRsvp() {
    if (!myGuest || removing) return;
    setRemoving(true);
    try {
      const res = await fetch(`/api/${eventId}/rsvp`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guestId: myGuest._id }),
      });
      if (!res.ok) {
        toast.error(await apiErrorMessage(res, "Couldn't remove your RSVP. Try again."));
        return;
      }
      onCancelled(myGuest._id);
      setRemoveOpen(false);
      setEditOpen(false);
      toast.success("RSVP removed");
    } catch {
      toast.error("Couldn't remove your RSVP. Try again.");
    } finally {
      setRemoving(false);
    }
  }

  const plusCount = myGuest?.additionalGuests?.length ?? 0;
  const countLabel =
    totalCount === 0 && maybeCount === 0
      ? "No RSVPs yet"
      : [`${totalCount} going`, maybeCount > 0 ? `${maybeCount} maybe` : null]
          .filter(Boolean)
          .join(" · ");
  // Two buttons (Edit, Can't make it) unless they've already said no.
  const twoButtons = !!myAnswer && myAnswer.status !== "declined";
  const invitedFirstName = invitation?.displayName.trim().split(/\s+/)[0];
  const statusLine = !myAnswer
    ? invitedFirstName
      ? `${invitedFirstName}, are you coming?`
      : "Are you coming?"
    : myAnswer.status === "declined"
      ? "You can't make it"
      : myAnswer.status === "maybe"
        ? `You're a maybe${plusCount > 0 ? ` +${plusCount}` : ""}`
        : compact
          ? `You're going${plusCount > 0 ? ` +${plusCount}` : ""}`
          : `You're going · ${plusCount > 0 ? `you + ${plusCount}` : "just you"}`;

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
                flexDirection: { xs: twoButtons ? "column" : "row", sm: "row" },
                alignItems: { xs: twoButtons ? "stretch" : "center", sm: "center" },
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
            {statusLine}
          </Typography>
          <Typography sx={{ color: "rgba(255,255,255,0.5)", fontSize: "0.8125rem" }}>
            {countLabel}
          </Typography>
        </Box>
        {myAnswer?.status === "declined" ? (
          <Button
            size="small"
            sx={{ whiteSpace: "nowrap", flexShrink: 0 }}
            variant="contained"
            onClick={() => setEditOpen(true)}
          >
            Change
          </Button>
        ) : myAnswer ? (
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
            {compact ? "RSVP" : "RSVP →"}
          </Button>
        )}
      </Box>

      {myAnswer && (
        <>
          <EditRsvpDialog
            eventId={eventId}
            guest={myAnswer}
            open={editOpen}
            onClose={() => setEditOpen(false)}
            onRemove={myAnswer.personalInvite ? undefined : () => setRemoveOpen(true)}
            onSaved={onUpdated}
          />
          <ConfirmDialog
            body="The host will see that you can't come. You can change your answer any time."
            busy={cancelling}
            confirmLabel="Can't make it"
            open={cancelOpen}
            title="Can't make it?"
            onCancel={() => setCancelOpen(false)}
            onConfirm={handleDecline}
          />
          <ConfirmDialog
            destructive
            body="You'll come off the list completely, as if you never answered."
            busy={removing}
            confirmLabel="Remove RSVP"
            open={removeOpen}
            title="Remove your RSVP?"
            onCancel={() => setRemoveOpen(false)}
            onConfirm={handleRemoveRsvp}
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
              {step !== "done"
                ? "RSVP"
                : answer === "going"
                  ? "You're in! 🎉"
                  : answer === "maybe"
                    ? "Maybe it is"
                    : "Sorry you can't make it"}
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
              <Typography sx={{ fontSize: "3rem", mb: 1.5 }}>
                {answer === "going" ? "🎉" : answer === "maybe" ? "🤞" : "💌"}
              </Typography>
              <Typography sx={{ color: tokens.muted, mb: 3 }}>
                {answer === "going"
                  ? `See you at ${eventTitle}!`
                  : answer === "maybe"
                    ? "You're down as a maybe. Change your answer any time."
                    : "Thanks for letting the host know. You can change your answer any time."}
                {answer !== "declined" &&
                  additional.length > 0 &&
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

              <PlusOnes value={additional} onChange={setAdditional} />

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
              {additional.length === 0 && (
                <Button
                  disabled={loading}
                  sx={{ color: tokens.muted, fontSize: "0.8125rem" }}
                  variant="text"
                  onClick={handleSubmit}
                >
                  Just me — skip this
                </Button>
              )}
            </Box>
          ) : (
            <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, pb: 2 }}>
              {canAnswer && <AnswerToggle disabled={loading} value={answer} onChange={setAnswer} />}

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
              ) : canUseName ? (
                <TextField
                  fullWidth
                  autoFocus={!invitation}
                  error={!!error}
                  label="Your name *"
                  slotProps={{ htmlInput: { maxLength: 100 } }}
                  value={anonName}
                  onChange={(e) => setAnonName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleNext();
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

              {canAnswer && answer !== "going" && <NoteField value={note} onChange={setNote} />}

              {!isSignedIn && canUseName && (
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

              {canAnswer && (
                <Button
                  fullWidth
                  disabled={loading}
                  size="large"
                  variant="contained"
                  onClick={handleNext}
                >
                  {answer === "declined" ? (loading ? "Saving…" : "Send my answer") : "Next →"}
                </Button>
              )}
            </Box>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
