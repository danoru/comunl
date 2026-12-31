import AddRoundedIcon from "@mui/icons-material/AddRounded";
import ContentCopyRoundedIcon from "@mui/icons-material/ContentCopyRounded";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import LinkRoundedIcon from "@mui/icons-material/LinkRounded";
import OpenInNewRoundedIcon from "@mui/icons-material/OpenInNewRounded";
import PersonRoundedIcon from "@mui/icons-material/PersonRounded";
import {
  Autocomplete,
  Avatar,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  IconButton,
  InputAdornment,
  MenuItem,
  Switch,
  TextField,
  ToggleButton,
  ToggleButtonGroup,
  Tooltip,
  Typography,
} from "@mui/material";
import { DateTimePicker } from "@mui/x-date-pickers/DateTimePicker";
import type { Dayjs } from "dayjs";
import type { GetServerSideProps } from "next";
import Head from "next/head";
import { useRouter } from "next/router";
import { useSession } from "next-auth/react";
import React from "react";

import ConfirmDialog from "../../../src/components/ConfirmDialog";
import CoHostPicker, { type HostUser } from "../../../src/components/events/CoHostPicker";
import ImageUploadButton from "../../../src/components/ImageUploadButton";
import { apiErrorMessage, useToast } from "../../../src/components/Toast";
import { adminGuard, getSession } from "../../../src/lib/auth";
import { SITE_TIMEZONE, siteTime } from "../../../src/lib/dates";
import { getEvent, getGuests, getItems, getPersonalInviteTokens } from "../../../src/lib/db";
import type { GuestSuggestion } from "../../../src/lib/db";
import { IMAGE_URL_HINT, isAllowedImageUrl } from "../../../src/lib/images";
import { inviteUrl, personalInviteUrl } from "../../../src/lib/invite";
import { canEditEvent } from "../../../src/lib/permissions";
import { getSiteConfig, isGoing } from "../../../src/models";
import type {
  GuestStatus,
  SerializedEvent,
  SerializedGuest,
  SerializedItem,
} from "../../../src/models";
import { tokens } from "../../../src/styles/theme";

interface AdminPageProps {
  event: SerializedEvent;
  initialGuests: SerializedGuest[];
  initialItems: SerializedItem[];
  // Guest id → the token in that guest's personal invite link.
  initialInviteTokens: Record<string, string>;
}

const STATUS_LABELS: Record<GuestStatus, string> = {
  going: "Going",
  maybe: "Maybe",
  declined: "Can't make it",
  invited: "Invited, no reply yet",
};

export default function AdminPage({
  event,
  initialGuests,
  initialItems,
  initialInviteTokens,
}: AdminPageProps) {
  const router = useRouter();
  const toast = useToast();

  const [title, setTitle] = React.useState(event.title);
  const [description, setDescription] = React.useState(event.description ?? "");
  const [location, setLocation] = React.useState(event.location);
  const [date, setDate] = React.useState<Dayjs | null>(siteTime(event.date));
  const [flyer, setFlyer] = React.useState(event.flyer ?? "");
  const [image, setImage] = React.useState(event.image ?? "");
  const [isFeatured, setIsFeatured] = React.useState(event.isFeatured);
  const [isGuestOnly, setIsGuestOnly] = React.useState(event.isGuestOnly);
  const [isPrivate, setIsPrivate] = React.useState(event.isPrivate);
  const { data: session } = useSession();
  const currentUserId = (session as any)?.userId as string | undefined;
  const isAdmin = (session as any)?.isAdmin ?? false;
  const canManageHosts = isAdmin || event.createdBy === currentUserId;

  const [saving, setSaving] = React.useState(false);

  const [hosts, setHosts] = React.useState<HostUser[]>([]);
  // Hosts load asynchronously; until they have, `hosts` is not the real list
  // and must not be saved (it would wipe the co-hosts).
  const [hostsLoaded, setHostsLoaded] = React.useState(!event.hosts?.length);
  // Hosts the lookup couldn't resolve to a profile are kept as they are rather
  // than silently dropped on the next save.
  const [unresolvedHostIds, setUnresolvedHostIds] = React.useState<string[]>([]);
  const [items, setItems] = React.useState<SerializedItem[]>(initialItems);
  const [guests, setGuests] = React.useState<SerializedGuest[]>(initialGuests);
  const [newGuest, setNewGuest] = React.useState("");
  // A past guest picked from the suggestions; null while the host types a plain name.
  const [selectedMember, setSelectedMember] = React.useState<GuestSuggestion | null>(null);
  const [suggestions, setSuggestions] = React.useState<GuestSuggestion[]>([]);
  const [suggestEnabled, setSuggestEnabled] = React.useState(false);
  const [suggestOpen, setSuggestOpen] = React.useState(false);
  const highlightedRef = React.useRef(false);
  const [newGuestPlus, setNewGuestPlus] = React.useState(0);
  const [addingGuest, setAddingGuest] = React.useState(false);
  // "invite": they answer for themselves. "going": the host already knows
  // they're coming and puts them straight on the list.
  const [addMode, setAddMode] = React.useState<"invite" | "going">("invite");
  const [inviteTokens, setInviteTokens] =
    React.useState<Record<string, string>>(initialInviteTokens);
  const [copiedGuestId, setCopiedGuestId] = React.useState<string | null>(null);
  const headcount = guests.filter(isGoing).reduce((sum, g) => sum + (g.totalCount ?? 1), 0);
  const goingGuests = guests.filter((g) => g.status === "going");
  const maybeGuests = guests.filter((g) => g.status === "maybe");
  const declinedGuests = guests.filter((g) => g.status === "declined");
  const invitedGuests = guests.filter((g) => g.status === "invited");
  const [newRec, setNewRec] = React.useState("");
  const [addingRec, setAddingRec] = React.useState(false);

  // A guest or item the host tapped remove on, waiting for confirmation.
  const [pendingRemoval, setPendingRemoval] = React.useState<
    { kind: "guest"; guest: SerializedGuest } | { kind: "item"; item: SerializedItem } | null
  >(null);
  const [removing, setRemoving] = React.useState(false);

  // The guest whose name / plus-ones the host is editing.
  const [editingGuest, setEditingGuest] = React.useState<SerializedGuest | null>(null);
  const [editName, setEditName] = React.useState("");
  const [editPlus, setEditPlus] = React.useState(0);
  const [editStatus, setEditStatus] = React.useState<GuestStatus>("going");
  const [savingGuest, setSavingGuest] = React.useState(false);

  const [deleteOpen, setDeleteOpen] = React.useState(false);
  const [deleteConfirm, setDeleteConfirm] = React.useState("");
  const [deleting, setDeleting] = React.useState(false);
  const [inviteCode, setInviteCode] = React.useState(event.inviteCode);
  // The code is generated server-side when an event becomes private; pick it up
  // when the page data is reloaded after a save.
  React.useEffect(() => {
    setInviteCode(event.inviteCode);
  }, [event.inviteCode]);
  const [resetOpen, setResetOpen] = React.useState(false);
  const [resetting, setResetting] = React.useState(false);
  const [eventUrl, setEventUrl] = React.useState("");
  React.useEffect(() => {
    setEventUrl(
      inviteUrl(window.location.origin, { id: event.id, isPrivate: event.isPrivate, inviteCode })
    );
  }, [event.id, event.isPrivate, inviteCode]);

  const hostRecs = items.filter((i) => i.itemType === "host-rec");
  const flyerValid = isAllowedImageUrl(flyer);

  const visibleSuggestions = suggestions.filter((s) => !guests.some((g) => g.userId === s.userId));

  // Past guests matching what the host is typing (members with accounts).
  React.useEffect(() => {
    if (!suggestEnabled || selectedMember) return;
    let cancelled = false;
    const timer = setTimeout(
      async () => {
        try {
          const res = await fetch(
            `/api/${event.id}/guest-suggestions?q=${encodeURIComponent(newGuest.trim())}`
          );
          if (!res.ok) return;
          const data = await res.json();
          if (!cancelled && Array.isArray(data)) setSuggestions(data);
        } catch {
          // Suggestions are a convenience; stay quiet if they fail.
        }
      },
      newGuest.trim() ? 250 : 0
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [event.id, newGuest, selectedMember, suggestEnabled]);

  async function handleResetInvite() {
    setResetting(true);
    try {
      const res = await fetch(`/api/${event.id}/invite-code`, { method: "POST" });
      if (!res.ok) {
        toast.error(await apiErrorMessage(res, "Couldn't reset the invite link. Try again."));
        return;
      }
      const data = await res.json();
      setInviteCode(data.inviteCode);
      setResetOpen(false);
    } catch {
      toast.error("Couldn't reset the invite link. Try again.");
    } finally {
      setResetting(false);
    }
  }

  async function handleSave() {
    setSaving(true);

    try {
      const res = await fetch(`/api/${event.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          location: location.trim(),
          date: date?.toISOString(),
          flyer: flyer.trim(),
          image: image.trim() || flyer.trim(),
          isFeatured,
          isGuestOnly,
          isPrivate,
          ...(canManageHosts && hostsLoaded
            ? { hosts: [...hosts.map((h) => h.userId), ...unresolvedHostIds] }
            : {}),
        }),
      });

      if (!res.ok) {
        toast.error(await apiErrorMessage(res, "Couldn't save your changes. Try again."));
        return;
      }

      toast.success("Changes saved");
      // The invite link / code section reads isPrivate and inviteCode from the
      // page props, so reload them when privacy changed.
      if (isPrivate !== event.isPrivate) router.replace(router.asPath);
    } catch {
      toast.error("Couldn't save your changes. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleAddRec() {
    const trimmed = newRec.trim();
    if (!trimmed || addingRec) return;
    setAddingRec(true);

    try {
      const res = await fetch(`/api/${event.id}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ item: trimmed, itemType: "host-rec" }),
      });
      if (!res.ok) {
        toast.error(await apiErrorMessage(res, "Couldn't add that recommendation. Try again."));
        return;
      }
      const item: SerializedItem = await res.json();
      setItems((prev) => [...prev, item]);
      setNewRec("");
    } catch {
      toast.error("Couldn't add that recommendation. Try again.");
    } finally {
      setAddingRec(false);
    }
  }

  async function handleRemoveItem(itemId: string) {
    setRemoving(true);
    try {
      const res = await fetch(`/api/${event.id}/items/${itemId}`, { method: "DELETE" });
      if (!res.ok) {
        toast.error(await apiErrorMessage(res, "Couldn't remove that item. Try again."));
        return;
      }
      setItems((prev) => prev.filter((i) => i._id !== itemId));
      toast.success("Item removed");
    } catch {
      toast.error("Couldn't remove that item. Try again.");
    } finally {
      setRemoving(false);
      setPendingRemoval(null);
    }
  }

  async function handleAddGuest() {
    const member = selectedMember;
    const name = member ? member.name : newGuest.trim();
    if (!name || addingGuest) return;
    const invite = addMode === "invite";
    setAddingGuest(true);
    try {
      const res = await fetch(`/api/${event.id}/rsvp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: name,
          additionalGuests: invite ? [] : Array.from({ length: newGuestPlus }, () => ({})),
          addedByHost: true,
          invite,
          ...(member ? { userId: member.userId } : {}),
        }),
      });
      if (!res.ok) {
        toast.error(await apiErrorMessage(res, "Couldn't add that guest. Try again."));
        return;
      }
      const { inviteToken, ...guest }: SerializedGuest & { inviteToken?: string } =
        await res.json();
      setGuests((prev) => [...prev, guest]);
      if (inviteToken) setInviteTokens((prev) => ({ ...prev, [guest._id]: inviteToken }));
      setNewGuest("");
      setSelectedMember(null);
      setNewGuestPlus(0);
      toast.success(
        !invite
          ? `Added ${name}`
          : member
            ? `Invited ${name} — they've been notified`
            : `Invited ${name} — copy their link below and send it to them`
      );
    } catch {
      toast.error("Couldn't add that guest. Try again.");
    } finally {
      setAddingGuest(false);
    }
  }

  function openGuestEditor(guest: SerializedGuest) {
    setEditingGuest(guest);
    setEditName(guest.displayName);
    setEditPlus(guest.additionalGuests?.length ?? 0);
    setEditStatus(guest.status);
  }

  async function copyInviteLink(guest: SerializedGuest) {
    const token = inviteTokens[guest._id];
    if (!token) return;
    try {
      await navigator.clipboard.writeText(
        personalInviteUrl(window.location.origin, event.id, token)
      );
      setCopiedGuestId(guest._id);
      setTimeout(() => setCopiedGuestId((id) => (id === guest._id ? null : id)), 1500);
      toast.success(`Link for ${guest.displayName} copied`);
    } catch {
      toast.error("Couldn't copy the link. Try again.");
    }
  }

  async function handleSaveGuest() {
    if (!editingGuest || savingGuest) return;
    const name = editName.trim();
    if (!name) return;
    const existing = editingGuest.additionalGuests ?? [];
    setSavingGuest(true);
    try {
      const res = await fetch(`/api/${event.id}/rsvp`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          guestId: editingGuest._id,
          displayName: name,
          // An invitation stays one until the host (or the guest) answers it.
          ...(editStatus !== "invited" ? { status: editStatus } : {}),
          // Keep existing plus-one names; extra slots are added or dropped at the end.
          additionalGuests: Array.from(
            { length: countsPlusOnes(editStatus) ? editPlus : 0 },
            (_, i) => ({
              name: existing[i]?.name,
            })
          ),
        }),
      });
      if (!res.ok) {
        toast.error(await apiErrorMessage(res, "Couldn't update that guest. Try again."));
        return;
      }
      const updated: SerializedGuest = await res.json();
      setGuests((prev) => prev.map((g) => (g._id === updated._id ? updated : g)));
      setEditingGuest(null);
      toast.success("Guest updated");
    } catch {
      toast.error("Couldn't update that guest. Try again.");
    } finally {
      setSavingGuest(false);
    }
  }

  async function handleRemoveGuest(guestId: string) {
    setRemoving(true);
    try {
      const res = await fetch(`/api/${event.id}/rsvp`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ guestId }),
      });
      if (!res.ok) {
        toast.error(await apiErrorMessage(res, "Couldn't remove that guest. Try again."));
        return;
      }
      setGuests((prev) => prev.filter((g) => g._id !== guestId));
      toast.success("Guest removed");
    } catch {
      toast.error("Couldn't remove that guest. Try again.");
    } finally {
      setRemoving(false);
      setPendingRemoval(null);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    try {
      const res = await fetch(`/api/${event.id}`, { method: "DELETE" });
      if (!res.ok) {
        toast.error(await apiErrorMessage(res, "Couldn't delete the event. Try again."));
        setDeleting(false);
        setDeleteOpen(false);
        return;
      }
      router.push("/events");
    } catch {
      toast.error("Couldn't delete the event. Try again.");
      setDeleting(false);
      setDeleteOpen(false);
    }
  }

  React.useEffect(() => {
    if (!event.hosts?.length) return;
    fetch(`/api/users/search?ids=${event.hosts.join(",")}`)
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setHosts(data);
          setUnresolvedHostIds(
            (event.hosts ?? []).filter((id) => !data.some((u: HostUser) => u.userId === id))
          );
          setHostsLoaded(true);
        }
      })
      .catch(() => {});
  }, []);

  return (
    <>
      <Head>
        <title>Admin — {event.title}</title>
      </Head>

      <Box sx={{ maxWidth: 680, mx: "auto", px: { xs: 2.5, sm: 3 }, py: 5 }}>
        <Box
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            mb: 4,
            flexWrap: "wrap",
            gap: 2,
          }}
        >
          <Box>
            <Typography
              sx={{
                fontFamily: '"Bebas Neue", sans-serif',
                letterSpacing: "0.25em",
                color: tokens.orange,
                display: "block",
                mb: 0.5,
              }}
              variant="caption"
            >
              ADMIN
            </Typography>
            <Typography sx={{ fontSize: "clamp(28px, 7vw, 44px)", lineHeight: 1 }} variant="h1">
              {event.title}
            </Typography>
          </Box>

          <Button
            component="a"
            endIcon={<OpenInNewRoundedIcon />}
            href={`/events/${event.id}`}
            size="small"
            sx={{
              borderRadius: 100,
              borderColor: tokens.border,
              color: tokens.muted,
              "&:hover": { borderColor: tokens.navy, color: tokens.navy },
            }}
            variant="outlined"
          >
            View Event
          </Button>
        </Box>

        <SectionLabel>Sharing</SectionLabel>

        <Box
          sx={{
            background: "#fff",
            border: `1.5px solid ${tokens.border}`,
            borderRadius: "16px",
            p: "16px 20px",
            mb: 3,
            display: "flex",
            flexDirection: "column",
            gap: 2,
          }}
        >
          <CopyableField
            helperText={
              event.isPrivate && inviteCode
                ? "Anyone with this link can see the event, and guests can reshare it."
                : undefined
            }
            label={event.isPrivate && inviteCode ? "Invite link" : "Event link"}
            value={eventUrl}
          />

          {event.isPrivate && inviteCode && (
            <>
              <CopyableField
                mono
                helperText="Guests can also type this code on the event page."
                label="Invite code"
                value={inviteCode}
              />
              <Box>
                <Button
                  color="error"
                  size="small"
                  variant="outlined"
                  onClick={() => setResetOpen(true)}
                >
                  Reset invite link
                </Button>
              </Box>
            </>
          )}
        </Box>

        <SectionLabel>Event Details</SectionLabel>

        <Box sx={{ display: "flex", flexDirection: "column", gap: 2, mb: 3 }}>
          <TextField
            fullWidth
            label="Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <TextField
            fullWidth
            multiline
            label="Description"
            minRows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <TextField
            fullWidth
            label="Location"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
          />
          <DateTimePicker
            label="Date & time"
            slotProps={{ textField: { fullWidth: true } }}
            timezone={SITE_TIMEZONE}
            value={date}
            onChange={setDate}
          />
          <Box sx={{ alignItems: "flex-start", display: "flex", flexWrap: "wrap", gap: 1 }}>
            <TextField
              error={!!flyer && !flyerValid}
              helperText={IMAGE_URL_HINT}
              label="Flyer URL"
              sx={{ flex: "1 1 220px" }}
              value={flyer}
              onChange={(e) => setFlyer(e.target.value)}
            />
            <Box sx={{ pt: "8px" }}>
              <ImageUploadButton
                label="Upload flyer"
                target={{ kind: "flyer" }}
                onUploaded={setFlyer}
              />
            </Box>
          </Box>

          {flyerValid && (
            <Box
              sx={{
                borderRadius: "12px",
                overflow: "hidden",
                border: `1.5px solid ${tokens.border}`,
                maxHeight: 200,
              }}
            >
              <Box
                alt="Flyer preview"
                component="img"
                src={flyer}
                sx={{ width: "100%", objectFit: "cover", display: "block" }}
              />
            </Box>
          )}

          <TextField
            fullWidth
            helperText="Leave blank to use flyer as thumbnail"
            label="Thumbnail URL (optional)"
            value={image}
            onChange={(e) => setImage(e.target.value)}
          />
        </Box>

        <Divider sx={{ my: 3 }} />

        <SectionLabel>Options</SectionLabel>

        <Box
          sx={{
            background: "#fff",
            border: `1.5px solid ${tokens.border}`,
            borderRadius: "16px",
            p: "8px 20px",
            mb: 3,
          }}
        >
          {isAdmin && (
            <>
              <FormControlLabel
                control={
                  <Switch
                    checked={isFeatured}
                    sx={{
                      "& .MuiSwitch-switchBase.Mui-checked": {
                        color: tokens.orange,
                      },
                      "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
                        backgroundColor: tokens.orange,
                      },
                    }}
                    onChange={(e) => setIsFeatured(e.target.checked)}
                  />
                }
                label={
                  <Box>
                    <Typography sx={{ fontSize: "0.9375rem", fontWeight: 500 }}>
                      Featured event
                    </Typography>
                    <Typography variant="caption">Shows on the homepage hero</Typography>
                  </Box>
                }
                sx={{ py: 1 }}
              />
              <Divider />
            </>
          )}
          <FormControlLabel
            control={
              <Switch
                checked={isGuestOnly}
                sx={{
                  "& .MuiSwitch-switchBase.Mui-checked": {
                    color: tokens.orange,
                  },
                  "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
                    backgroundColor: tokens.orange,
                  },
                }}
                onChange={(e) => setIsGuestOnly(e.target.checked)}
              />
            }
            label={
              <Box>
                <Typography sx={{ fontSize: "0.9375rem", fontWeight: 500 }}>
                  Guest list only
                </Typography>
                <Typography variant="caption">Hides food/drink sections</Typography>
              </Box>
            }
            sx={{ py: 1 }}
          />
          <Divider />
          <FormControlLabel
            control={
              <Switch
                checked={isPrivate}
                sx={{
                  "& .MuiSwitch-switchBase.Mui-checked": {
                    color: tokens.orange,
                  },
                  "& .MuiSwitch-switchBase.Mui-checked + .MuiSwitch-track": {
                    backgroundColor: tokens.orange,
                  },
                }}
                onChange={(e) => setIsPrivate(e.target.checked)}
              />
            }
            label={
              <Box>
                <Typography sx={{ fontSize: "0.9375rem", fontWeight: 500 }}>
                  Private event
                </Typography>
                <Typography variant="caption">
                  {isPrivate
                    ? "Hidden from the events list. People need the invite link or code to see it. Guests who RSVP'd while signed in keep access; anyone else will need the link."
                    : "Anyone with the link can view this event."}
                </Typography>
              </Box>
            }
            sx={{ py: 1 }}
          />
        </Box>

        <Button
          fullWidth
          disabled={saving}
          size="large"
          sx={{ mb: 4 }}
          variant="contained"
          onClick={handleSave}
        >
          {saving ? "Saving…" : "Save Changes"}
        </Button>

        <Divider sx={{ my: 3 }} />
        <SectionLabel>Co-Hosts</SectionLabel>

        <CoHostPicker
          disabled={!canManageHosts || !hostsLoaded}
          value={hosts}
          onChange={setHosts}
        />

        <Divider sx={{ my: 3 }} />

        <SectionLabel>Host Recommendations</SectionLabel>
        <Typography
          sx={{ color: tokens.muted, mt: -1, mb: 1.5, display: "block" }}
          variant="caption"
        >
          Things you'd like guests to bring. They'll see a "still needed" list and can claim items
          from the event page.
        </Typography>

        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mb: 2 }}>
          {hostRecs.length === 0 && (
            <Typography sx={{ color: tokens.muted, fontStyle: "italic" }} variant="caption">
              No recommendations yet
            </Typography>
          )}
          {hostRecs.map((rec) => {
            const claimed = !!(rec.userId || rec.guestName);
            const who = rec.guestName ?? "someone";
            return (
              <Chip
                key={rec._id}
                label={
                  claimed ? (
                    <Box component="span">
                      <Box component="span" sx={{ fontWeight: 600 }}>
                        {rec.item}
                      </Box>
                      <Box component="span" sx={{ color: tokens.muted, ml: 0.75 }}>
                        · {who}
                      </Box>
                    </Box>
                  ) : (
                    rec.item
                  )
                }
                sx={{
                  background: claimed ? tokens.greenBg : "#fff",
                  border: `1.5px solid ${claimed ? "rgba(6, 214, 160, 0.35)" : tokens.border}`,
                  fontWeight: 500,
                }}
                onDelete={() => setPendingRemoval({ kind: "item", item: rec })}
              />
            );
          })}
        </Box>

        <Box sx={{ display: "flex", gap: 1 }}>
          <TextField
            placeholder="e.g. Beer, Ice, Lime…"
            size="small"
            sx={{ flex: 1 }}
            value={newRec}
            onChange={(e) => setNewRec(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleAddRec()}
          />
          <Button
            disabled={addingRec || !newRec.trim()}
            size="small"
            startIcon={<AddRoundedIcon />}
            sx={{ borderRadius: 100, px: 2 }}
            variant="contained"
            onClick={handleAddRec}
          >
            Add
          </Button>
        </Box>

        <Divider sx={{ my: 3 }} />

        <SectionLabel>
          Guest List ({headcount} {headcount === 1 ? "person" : "people"})
        </SectionLabel>
        <Typography
          sx={{ color: tokens.muted, mt: -1, mb: 1.5, display: "block" }}
          variant="caption"
        >
          {addMode === "invite"
            ? "Invite people to answer for themselves. Someone with an account is notified in the app; for anyone else, type a name and you get a link made just for them to send however you like."
            : "Put someone straight on the list as going. Someone with an account is notified; a typed name is for anyone who won't use the site."}
        </Typography>

        <ToggleButtonGroup
          exclusive
          aria-label="How to add this guest"
          size="small"
          sx={{ mb: 1.5 }}
          value={addMode}
          onChange={(_, next: "invite" | "going" | null) => next && setAddMode(next)}
        >
          <ToggleButton sx={{ textTransform: "none", px: 2 }} value="invite">
            Invite
          </ToggleButton>
          <ToggleButton sx={{ textTransform: "none", px: 2 }} value="going">
            Already coming
          </ToggleButton>
        </ToggleButtonGroup>

        <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, mb: 1.5, alignItems: "flex-start" }}>
          <Autocomplete<GuestSuggestion, false, false, true>
            freeSolo
            disabled={addingGuest}
            filterOptions={(options) => options}
            getOptionKey={(option) => (typeof option === "string" ? option : option.userId)}
            getOptionLabel={(option) => (typeof option === "string" ? option : option.name)}
            inputValue={newGuest}
            open={suggestOpen && visibleSuggestions.length > 0}
            options={visibleSuggestions}
            renderInput={(params) => (
              <TextField
                {...params}
                helperText={
                  selectedMember
                    ? addMode === "invite"
                      ? "Has an account — they'll get an invitation to answer"
                      : "Has an account — they'll be notified when you add them"
                    : undefined
                }
                inputProps={{ ...params.inputProps, maxLength: 100 }}
                label="Guest name"
              />
            )}
            renderOption={({ key, ...optionProps }, option) => (
              <Box
                key={key}
                component="li"
                {...optionProps}
                sx={{ alignItems: "center", display: "flex", gap: 1.25 }}
              >
                <Avatar
                  src={option.image ?? undefined}
                  sx={{ fontSize: "0.8125rem", height: 28, width: 28 }}
                >
                  {option.name[0]?.toUpperCase()}
                </Avatar>
                <Box sx={{ minWidth: 0 }}>
                  <Typography noWrap sx={{ fontSize: "0.9375rem", fontWeight: 600 }}>
                    {option.name}
                  </Typography>
                  <Typography noWrap sx={{ color: tokens.muted }} variant="caption">
                    {option.handle ? `@${option.handle} · ` : ""}
                    {option.events === 0
                      ? "friend"
                      : `came to ${
                          option.events === 1
                            ? "1 of your events"
                            : `${option.events} of your events`
                        }`}
                  </Typography>
                </Box>
              </Box>
            )}
            size="small"
            sx={{ flex: { xs: "1 1 100%", sm: "1 1 0" }, minWidth: 0 }}
            value={selectedMember}
            onChange={(_, value) => {
              if (value && typeof value !== "string") {
                setSelectedMember(value);
                setNewGuest(value.name);
              } else {
                setSelectedMember(null);
              }
            }}
            onClose={() => {
              setSuggestOpen(false);
              highlightedRef.current = false;
            }}
            onFocus={() => {
              setSuggestEnabled(true);
              setSuggestOpen(true);
            }}
            onHighlightChange={(_, option) => {
              highlightedRef.current = option !== null;
            }}
            onInputChange={(_, value, reason) => {
              setNewGuest(value);
              // Typing or clearing after picking someone means it's a plain name again.
              if (reason === "input" || reason === "clear") setSelectedMember(null);
              if (reason === "input") setSuggestOpen(true);
            }}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              // Enter on a highlighted suggestion picks it; otherwise it adds the guest.
              if (suggestOpen && highlightedRef.current) return;
              e.preventDefault();
              (e as typeof e & { defaultMuiPrevented?: boolean }).defaultMuiPrevented = true;
              handleAddGuest();
            }}
            onOpen={() => setSuggestOpen(true)}
          />
          {addMode === "going" && (
            <TextField
              disabled={addingGuest}
              label="Plus-ones"
              size="small"
              slotProps={{ htmlInput: { min: 0, max: 20, inputMode: "numeric" } }}
              sx={{ width: { xs: "auto", sm: 110 }, flex: { xs: "1 1 0", sm: "0 0 auto" } }}
              type="number"
              value={newGuestPlus}
              onChange={(e) =>
                setNewGuestPlus(Math.max(0, Math.min(20, Math.floor(Number(e.target.value) || 0))))
              }
            />
          )}
          <Button
            disabled={addingGuest || (!selectedMember && !newGuest.trim())}
            startIcon={<AddRoundedIcon />}
            sx={{ flexShrink: 0, height: 40 }}
            variant="outlined"
            onClick={handleAddGuest}
          >
            {addMode === "invite" ? "Invite" : "Add"}
          </Button>
        </Box>

        {guests.length === 0 && (
          <Typography
            sx={{ color: tokens.muted, fontStyle: "italic", display: "block", mb: 4 }}
            variant="caption"
          >
            No guests yet
          </Typography>
        )}

        {invitedGuests.length > 0 && (
          <Box sx={{ mb: 2.5 }}>
            <GuestGroupLabel>Invited, no reply yet ({invitedGuests.length})</GuestGroupLabel>
            <Box
              sx={{
                background: "#fff",
                border: `1.5px solid ${tokens.border}`,
                borderRadius: "14px",
                overflow: "hidden",
              }}
            >
              {invitedGuests.map((guest, i) => {
                const hasLink = !!inviteTokens[guest._id];
                return (
                  <Box
                    key={guest._id}
                    sx={{
                      display: "flex",
                      alignItems: "center",
                      gap: 1,
                      px: 1.75,
                      py: 1,
                      borderTop: i === 0 ? "none" : `1px solid ${tokens.border}`,
                    }}
                  >
                    <Box
                      sx={{ flex: 1, minWidth: 0, cursor: "pointer" }}
                      onClick={() => openGuestEditor(guest)}
                    >
                      <Typography noWrap sx={{ fontWeight: 600, fontSize: "0.9375rem" }}>
                        {guest.displayName}
                      </Typography>
                      <Typography noWrap sx={{ color: tokens.muted }} variant="caption">
                        {guest.userId
                          ? "Has an account · notified in the app"
                          : guest.openedAt
                            ? `Opened their invitation ${siteTime(guest.openedAt).format("MMM D")}`
                            : "Link not opened yet"}
                      </Typography>
                    </Box>
                    {hasLink && (
                      <Button
                        size="small"
                        startIcon={<LinkRoundedIcon />}
                        sx={{
                          borderRadius: 100,
                          borderColor: tokens.border,
                          color: tokens.navy,
                          flexShrink: 0,
                          whiteSpace: "nowrap",
                        }}
                        variant="outlined"
                        onClick={() => copyInviteLink(guest)}
                      >
                        {copiedGuestId === guest._id ? "Copied" : "Copy link"}
                      </Button>
                    )}
                    <IconButton
                      aria-label={`Remove ${guest.displayName}`}
                      size="small"
                      onClick={() => setPendingRemoval({ kind: "guest", guest })}
                    >
                      <DeleteOutlineRoundedIcon fontSize="small" />
                    </IconButton>
                  </Box>
                );
              })}
            </Box>
          </Box>
        )}

        {(
          [
            ["Going", goingGuests],
            ["Maybe", maybeGuests],
            ["Can't make it", declinedGuests],
          ] as const
        ).map(([label, list]) =>
          list.length === 0 ? null : (
            <Box key={label} sx={{ mb: 2.5 }}>
              <GuestGroupLabel>
                {label} ({list.length})
              </GuestGroupLabel>
              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
                {list.map((guest) => (
                  <Tooltip key={guest._id} arrow placement="top" title={guest.note ?? ""}>
                    <Chip
                      icon={
                        guest.userId ? (
                          <PersonRoundedIcon
                            sx={{ color: `${tokens.muted} !important`, fontSize: 16 }}
                          />
                        ) : undefined
                      }
                      label={
                        (guest.totalCount > 1
                          ? `${guest.displayName} +${guest.totalCount - 1}`
                          : guest.displayName) + (guest.note ? " 💬" : "")
                      }
                      sx={{
                        background: "#fff",
                        border: `1.5px solid ${tokens.border}`,
                        fontWeight: 500,
                      }}
                      onClick={() => openGuestEditor(guest)}
                      onDelete={() => setPendingRemoval({ kind: "guest", guest })}
                    />
                  </Tooltip>
                ))}
              </Box>
            </Box>
          )
        )}

        <Box sx={{ mb: 4 }} />

        {(["main", "side", "snack", "dessert", "drink", "supply"] as const).map((cat) => {
          const catItems = items.filter((i) => i.itemType === cat);
          if (catItems.length === 0) return null;
          return (
            <Box key={cat} sx={{ mb: 2 }}>
              <Typography
                sx={{
                  fontFamily: '"Bebas Neue", sans-serif',
                  letterSpacing: "0.15em",
                  color: tokens.muted,
                  display: "block",
                  mb: 1,
                }}
                variant="caption"
              >
                {cat.toUpperCase()}
              </Typography>
              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
                {catItems.map((item) => (
                  <Chip
                    key={item._id}
                    label={
                      (item.guestName ?? item.submittedBy)
                        ? `${item.item} (${item.guestName ?? item.submittedBy})`
                        : item.item
                    }
                    sx={{
                      background: "#fff",
                      border: `1.5px solid ${tokens.border}`,
                      fontWeight: 500,
                    }}
                    onDelete={() => setPendingRemoval({ kind: "item", item })}
                  />
                ))}
              </Box>
            </Box>
          );
        })}

        <Divider sx={{ my: 3 }} />

        <SectionLabel>Danger Zone</SectionLabel>

        <Box
          sx={{
            background: "rgba(211,47,47,0.04)",
            border: "1.5px solid rgba(211,47,47,0.15)",
            borderRadius: "16px",
            p: 2.5,
          }}
        >
          <Typography sx={{ fontWeight: 600, mb: 0.5 }}>Delete this event</Typography>
          <Typography sx={{ mb: 2 }} variant="body2">
            The event will be hidden from all pages. Guest and food history is preserved.
          </Typography>
          <Button
            color="error"
            startIcon={<DeleteOutlineRoundedIcon />}
            sx={{ borderRadius: 100 }}
            variant="outlined"
            onClick={() => setDeleteOpen(true)}
          >
            Delete Event
          </Button>
        </Box>
      </Box>

      <ConfirmDialog
        destructive
        body={
          pendingRemoval?.kind === "guest"
            ? "They'll be taken off the guest list and the headcount."
            : pendingRemoval?.item.itemType === "host-rec"
              ? "Guests will no longer see it on the event page."
              : "It will be taken off the event's food list."
        }
        busy={removing}
        confirmLabel="Remove"
        open={pendingRemoval !== null}
        title={removalTitle(pendingRemoval)}
        onCancel={() => setPendingRemoval(null)}
        onConfirm={() => {
          if (pendingRemoval?.kind === "guest") handleRemoveGuest(pendingRemoval.guest._id);
          else if (pendingRemoval) handleRemoveItem(pendingRemoval.item._id);
        }}
      />

      <Dialog
        fullWidth
        maxWidth="xs"
        open={editingGuest !== null}
        onClose={savingGuest ? undefined : () => setEditingGuest(null)}
      >
        <DialogTitle>Edit guest</DialogTitle>
        <DialogContent>
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2, pt: 1 }}>
            <TextField
              autoFocus
              fullWidth
              disabled={savingGuest}
              label="Guest name"
              slotProps={{ htmlInput: { maxLength: 100 } }}
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleSaveGuest();
                }
              }}
            />
            <TextField
              fullWidth
              select
              disabled={savingGuest}
              helperText={
                editingGuest?.status === "invited"
                  ? "Change this if they've told you their answer another way."
                  : undefined
              }
              label="Answer"
              value={editStatus}
              onChange={(e) => setEditStatus(e.target.value as GuestStatus)}
            >
              {(["going", "maybe", "declined"] as const).map((status) => (
                <MenuItem key={status} value={status}>
                  {STATUS_LABELS[status]}
                </MenuItem>
              ))}
              {editingGuest?.status === "invited" && (
                <MenuItem value="invited">{STATUS_LABELS.invited}</MenuItem>
              )}
            </TextField>
            {countsPlusOnes(editStatus) && (
              <TextField
                fullWidth
                disabled={savingGuest}
                label="Plus-ones"
                slotProps={{ htmlInput: { min: 0, max: 20, inputMode: "numeric" } }}
                type="number"
                value={editPlus}
                onChange={(e) =>
                  setEditPlus(Math.max(0, Math.min(20, Math.floor(Number(e.target.value) || 0))))
                }
              />
            )}
            {editingGuest?.note && (
              <Typography sx={{ color: tokens.muted }} variant="body2">
                Their note: “{editingGuest.note}”
              </Typography>
            )}
          </Box>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2 }}>
          <Button disabled={savingGuest} onClick={() => setEditingGuest(null)}>
            Cancel
          </Button>
          <Button
            disabled={savingGuest || !editName.trim()}
            variant="contained"
            onClick={handleSaveGuest}
          >
            {savingGuest ? "Saving…" : "Save"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={deleteOpen}
        PaperProps={{ sx: { borderRadius: "20px", p: 1 } }}
        onClose={() => setDeleteOpen(false)}
      >
        <DialogTitle sx={{ fontFamily: '"Bebas Neue", sans-serif', fontSize: "1.5rem" }}>
          Delete "{event.title}"?
        </DialogTitle>
        <DialogContent>
          <Typography sx={{ mb: 2 }}>
            Type <strong>{event.title}</strong> to confirm.
          </Typography>
          <TextField
            fullWidth
            placeholder={event.title}
            size="small"
            value={deleteConfirm}
            onChange={(e) => setDeleteConfirm(e.target.value)}
          />
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button sx={{ borderRadius: 100 }} onClick={() => setDeleteOpen(false)}>
            Cancel
          </Button>
          <Button
            color="error"
            disabled={deleteConfirm !== event.title || deleting}
            sx={{ borderRadius: 100 }}
            variant="contained"
            onClick={handleDelete}
          >
            {deleting ? "Deleting…" : "Delete Forever"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        open={resetOpen}
        PaperProps={{ sx: { borderRadius: "20px", p: 1 } }}
        onClose={() => setResetOpen(false)}
      >
        <DialogTitle sx={{ fontFamily: '"Bebas Neue", sans-serif', fontSize: "1.5rem" }}>
          Reset invite link?
        </DialogTitle>
        <DialogContent>
          <Typography>
            The current link and code stop working right away. Guests who RSVP&apos;d while signed
            in keep access, and so do the personal links you made for people by name; anyone else
            will need the new link.
          </Typography>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button sx={{ borderRadius: 100 }} onClick={() => setResetOpen(false)}>
            Cancel
          </Button>
          <Button
            color="error"
            disabled={resetting}
            sx={{ borderRadius: 100 }}
            variant="contained"
            onClick={handleResetInvite}
          >
            {resetting ? "Resetting…" : "Reset Link"}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

function removalTitle(
  pending: { kind: "guest"; guest: SerializedGuest } | { kind: "item"; item: SerializedItem } | null
): string {
  if (!pending) return "";
  if (pending.kind === "item") return `Remove "${pending.item.item}"?`;
  const { displayName, totalCount } = pending.guest;
  return `Remove ${displayName}${totalCount > 1 ? ` +${totalCount - 1}` : ""} from the guest list?`;
}

// Plus-ones only mean something for people who are, or may be, coming.
function countsPlusOnes(status: GuestStatus): boolean {
  return status === "going" || status === "maybe";
}

function GuestGroupLabel({ children }: { children: React.ReactNode }) {
  return (
    <Typography
      sx={{
        color: tokens.muted,
        display: "block",
        fontWeight: 700,
        letterSpacing: "0.04em",
        mb: 1,
        textTransform: "uppercase",
      }}
      variant="caption"
    >
      {children}
    </Typography>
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

function CopyableField({
  label,
  value,
  mono,
  helperText,
}: {
  label: string;
  value: string;
  mono?: boolean;
  helperText?: string;
}) {
  const toast = useToast();
  const [copied, setCopied] = React.useState(false);

  async function copy() {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // The Clipboard API can fail in insecure contexts.
      toast.error("Couldn't copy. Select the text and copy it instead.");
    }
  }

  return (
    <Box>
      <Typography
        sx={{
          fontWeight: 700,
          letterSpacing: "0.04em",
          textTransform: "uppercase",
          color: tokens.muted,
          display: "block",
          mb: 0.75,
        }}
        variant="caption"
      >
        {label}
      </Typography>
      <TextField
        fullWidth
        InputProps={{
          readOnly: true,
          sx: mono
            ? { fontFamily: "monospace", letterSpacing: "0.15em", fontWeight: 600 }
            : undefined,
          endAdornment: (
            <InputAdornment position="end">
              <Tooltip arrow placement="top" title={copied ? "Copied!" : "Copy"}>
                <span>
                  <IconButton disabled={!value} size="small" onClick={copy}>
                    <ContentCopyRoundedIcon fontSize="small" />
                  </IconButton>
                </span>
              </Tooltip>
            </InputAdornment>
          ),
        }}
        size="small"
        value={value}
      />
      {helperText && (
        <Typography sx={{ color: tokens.muted, mt: 0.5, display: "block" }} variant="caption">
          {helperText}
        </Typography>
      )}
    </Box>
  );
}

export const getServerSideProps: GetServerSideProps = async (context) => {
  const eventId = context.params?.eventId as string;
  const site = getSiteConfig();

  const event = await getEvent(site.tenantId, eventId);
  if (!event) return { notFound: true };

  const guard = await adminGuard(context);

  if (guard !== null) {
    const session = await getSession(context);
    if (!canEditEvent(event, session)) return guard;
  }

  const [initialGuests, initialItems, initialInviteTokens] = await Promise.all([
    getGuests(site.tenantId, eventId),
    getItems(site.tenantId, eventId),
    getPersonalInviteTokens(site.tenantId, eventId),
  ]);

  return { props: { event, initialGuests, initialItems, initialInviteTokens } };
};
