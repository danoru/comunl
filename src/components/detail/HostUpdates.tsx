import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import IconButton from "@mui/material/IconButton";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import dayjs from "dayjs";
import relativeTime from "dayjs/plugin/relativeTime";
import { useSession } from "next-auth/react";
import React, { useState } from "react";

import type { SerializedComment } from "../../models";
import { tokens } from "../../styles/theme";
import ConfirmDialog from "../ConfirmDialog";
import { apiErrorMessage, useToast } from "../Toast";

dayjs.extend(relativeTime);

const MAX_LENGTH = 1000;

interface HostUpdatesProps {
  eventId: string;
  // Hosts and admins can post and delete updates.
  canPost: boolean;
  announcements: SerializedComment[];
  onPosted: (comment: SerializedComment) => void;
  onDeleted: (commentId: string) => void;
}

export default function HostUpdates({
  eventId,
  canPost,
  announcements,
  onPosted,
  onDeleted,
}: HostUpdatesProps) {
  const { data: session } = useSession();
  const toast = useToast();
  const [body, setBody] = useState("");
  const [posting, setPosting] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  if (announcements.length === 0 && !canPost) return null;

  const sorted = [...announcements].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  async function handlePost() {
    const trimmed = body.trim();
    if (!trimmed || posting) return;
    setPosting(true);
    try {
      const res = await fetch(`/api/${eventId}/comments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: session?.user?.name || "Host",
          body: trimmed,
          announcement: true,
        }),
      });
      if (!res.ok) {
        toast.error(await apiErrorMessage(res, "Couldn't post your update. Try again."));
        return;
      }
      const comment: SerializedComment = await res.json();
      onPosted(comment);
      setBody("");
      toast.success("Update posted");
    } catch {
      toast.error("Couldn't post your update. Try again.");
    } finally {
      setPosting(false);
    }
  }

  async function handleDelete(commentId: string) {
    setDeleting(true);
    try {
      const res = await fetch(`/api/${eventId}/comments`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ commentId }),
      });
      if (!res.ok) {
        toast.error(await apiErrorMessage(res, "Couldn't delete that update. Try again."));
        return;
      }
      onDeleted(commentId);
      setPendingDelete(null);
    } catch {
      toast.error("Couldn't delete that update. Try again.");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Box sx={{ mb: 1 }}>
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
        Updates from the host
      </Typography>

      {sorted.length > 0 && (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, mb: canPost ? 2 : 0 }}>
          {sorted.map((update) => (
            <Box
              key={update._id}
              sx={{
                background: tokens.orangeGlow,
                border: `1.5px solid ${tokens.border}`,
                borderLeft: `4px solid ${tokens.orange}`,
                borderRadius: "12px",
                p: "12px 16px",
              }}
            >
              <Box sx={{ display: "flex", alignItems: "baseline", gap: 1, flexWrap: "wrap" }}>
                <Typography sx={{ fontSize: "0.875rem", fontWeight: 600 }}>
                  {update.displayName}
                </Typography>
                <Typography sx={{ color: tokens.muted }} variant="caption">
                  {dayjs(update.createdAt).fromNow()}
                </Typography>
                {canPost && (
                  <IconButton
                    aria-label="Delete update"
                    size="small"
                    sx={{
                      ml: "auto",
                      p: 0.25,
                      color: tokens.mutedLight,
                      "&:hover": { color: "error.main" },
                    }}
                    onClick={() => setPendingDelete(update._id)}
                  >
                    <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
                  </IconButton>
                )}
              </Box>
              <Typography
                sx={{ fontSize: "0.9375rem", lineHeight: 1.6, mt: 0.25, whiteSpace: "pre-wrap" }}
              >
                {update.body}
              </Typography>
            </Box>
          ))}
        </Box>
      )}

      {canPost && (
        <Box
          sx={{
            background: "#fff",
            border: `1.5px solid ${tokens.border}`,
            borderRadius: "16px",
            p: 2,
          }}
        >
          <TextField
            fullWidth
            multiline
            helperText="Pinned on this page and sent as a notification to guests who RSVP'd with an account."
            label="Post an update to guests"
            minRows={2}
            slotProps={{ htmlInput: { maxLength: MAX_LENGTH } }}
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
          <Box
            sx={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              mt: 1.5,
            }}
          >
            <Typography sx={{ color: tokens.muted }} variant="caption">
              {body.length}/{MAX_LENGTH}
            </Typography>
            <Button
              disabled={posting || !body.trim()}
              size="small"
              sx={{ borderRadius: 100, px: 2.5 }}
              variant="contained"
              onClick={handlePost}
            >
              {posting ? "Posting…" : "Post update"}
            </Button>
          </Box>
        </Box>
      )}

      <ConfirmDialog
        destructive
        body="It will be removed from the event page. Guests who already got a notification keep it."
        busy={deleting}
        confirmLabel="Delete"
        open={pendingDelete !== null}
        title="Delete this update?"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => pendingDelete && handleDelete(pendingDelete)}
      />
    </Box>
  );
}
