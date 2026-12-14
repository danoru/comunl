// Host-recommended items that guests can claim ("I'll bring this").
// Splits into "Still needed" (unclaimed, clickable) and "Got it covered"
// (claimed, with attribution). Anonymous viewers are nudged to sign in.

import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import Box from "@mui/material/Box";
import Chip from "@mui/material/Chip";
import Tooltip from "@mui/material/Tooltip";
import Typography from "@mui/material/Typography";
import { signIn, useSession } from "next-auth/react";
import React, { useState } from "react";

import type { SerializedItem } from "../../models";
import { tokens } from "../../styles/theme";
import { apiErrorMessage, useToast } from "../Toast";

interface HostRecsWishlistProps {
  eventId: string;
  items: SerializedItem[];
  onChange: (next: SerializedItem[]) => void;
}

export default function HostRecsWishlist({ eventId, items, onChange }: HostRecsWishlistProps) {
  const { data: session } = useSession();
  const toast = useToast();
  const userId = (session as any)?.userId as string | undefined;
  const [pending, setPending] = useState<Set<string>>(new Set());

  const recs = items.filter((i) => i.itemType === "host-rec");
  if (recs.length === 0) return null;

  const needed = recs.filter((r) => !r.userId && !r.guestName);
  const claimed = recs.filter((r) => r.userId || r.guestName);

  function setBusy(id: string, busy: boolean) {
    setPending((prev) => {
      const next = new Set(prev);
      if (busy) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  async function patch(itemId: string, action: "claim" | "unclaim") {
    setBusy(itemId, true);
    try {
      const res = await fetch(`/api/${eventId}/items/${itemId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (!res.ok) {
        const fallback =
          action === "claim"
            ? "Couldn't claim that item. Try again."
            : "Couldn't release that item. Try again.";
        toast.error(await apiErrorMessage(res, fallback));
        return;
      }
      const updated: SerializedItem = await res.json();
      onChange(items.map((i) => (i._id === itemId ? updated : i)));
      toast.success(action === "claim" ? "You're bringing that" : "Released");
    } catch {
      toast.error(
        action === "claim"
          ? "Couldn't claim that item. Try again."
          : "Couldn't release that item. Try again."
      );
    } finally {
      setBusy(itemId, false);
    }
  }

  function handleClaim(itemId: string) {
    if (!userId) {
      signIn("google");
      return;
    }
    patch(itemId, "claim");
  }

  return (
    <Box>
      <Typography sx={{ color: tokens.muted, display: "block", mb: 2, mt: -1 }} variant="caption">
        Things the host would love someone to bring.
      </Typography>

      {needed.length > 0 && (
        <Box sx={{ mb: claimed.length > 0 ? 2.5 : 0 }}>
          <Typography
            sx={{
              fontWeight: 700,
              letterSpacing: "0.04em",
              textTransform: "uppercase",
              color: tokens.muted,
              display: "block",
              mb: 1,
            }}
            variant="caption"
          >
            Still needed ({needed.length})
          </Typography>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
            {needed.map((rec) => {
              const busy = pending.has(rec._id);
              const label = userId
                ? busy
                  ? `${rec.item} · saving…`
                  : `${rec.item} · I'll bring →`
                : `${rec.item} · sign in to claim`;
              return (
                <Tooltip
                  key={rec._id}
                  arrow
                  placement="top"
                  title={userId ? "Tap to claim" : "Sign in to claim this"}
                >
                  <Chip
                    disabled={busy}
                    label={label}
                    sx={{
                      background: tokens.orangeGlow,
                      border: `1.5px solid ${tokens.orange}`,
                      color: tokens.orange,
                      borderRadius: "100px",
                      fontWeight: 600,
                      fontSize: "0.875rem",
                      height: 36,
                      px: 0.75,
                      cursor: busy ? "default" : "pointer",
                      "&:hover": busy
                        ? {}
                        : {
                            background: "rgba(244,99,30,0.22)",
                            transform: "translateY(-1px)",
                          },
                      transition: "transform 0.15s, background 0.15s",
                    }}
                    onClick={() => !busy && handleClaim(rec._id)}
                  />
                </Tooltip>
              );
            })}
          </Box>
        </Box>
      )}

      {claimed.length > 0 && (
        <Box>
          <Typography
            sx={{
              fontWeight: 700,
              letterSpacing: "0.04em",
              textTransform: "uppercase",
              color: tokens.muted,
              display: "block",
              mb: 1,
            }}
            variant="caption"
          >
            Got it covered ({claimed.length})
          </Typography>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
            {claimed.map((rec) => {
              const mine = !!userId && rec.userId === userId;
              const busy = pending.has(rec._id);
              const who = rec.guestName ?? "Someone";
              return (
                <Chip
                  key={rec._id}
                  deleteIcon={<CloseRoundedIcon sx={{ fontSize: 16 }} />}
                  icon={<CheckRoundedIcon sx={{ fontSize: 16 }} />}
                  label={
                    <Box component="span">
                      <Box component="span" sx={{ fontWeight: 600 }}>
                        {rec.item}
                      </Box>
                      <Box component="span" sx={{ color: tokens.muted, ml: 0.75 }}>
                        · {mine ? "you" : who}
                      </Box>
                    </Box>
                  }
                  sx={{
                    background: tokens.greenBg,
                    border: `1.5px solid rgba(6, 214, 160, 0.35)`,
                    color: tokens.navy,
                    borderRadius: "100px",
                    fontSize: "0.875rem",
                    height: 36,
                    px: 0.5,
                    "& .MuiChip-icon": { color: tokens.green },
                  }}
                  onDelete={mine && !busy ? () => patch(rec._id, "unclaim") : undefined}
                />
              );
            })}
          </Box>
        </Box>
      )}
    </Box>
  );
}
