import AddIcon from "@mui/icons-material/Add";
import CloseIcon from "@mui/icons-material/Close";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import EditRoundedIcon from "@mui/icons-material/EditRounded";
import Box from "@mui/material/Box";
import Button from "@mui/material/Button";
import Collapse from "@mui/material/Collapse";
import Divider from "@mui/material/Divider";
import IconButton from "@mui/material/IconButton";
import TextField from "@mui/material/TextField";
import Typography from "@mui/material/Typography";
import { useSession } from "next-auth/react";
import React, { useState } from "react";

import type { ItemType, SerializedItem } from "../../models";
import { resolveItemAttribution } from "../../models";
import { tokens } from "../../styles/theme";
import ConfirmDialog from "../ConfirmDialog";
import { apiErrorMessage, useToast } from "../Toast";

const CATEGORY_META: Record<ItemType, { label: string; icon: string; placeholder: string }> = {
  main: { label: "Main Dishes", icon: "🍖", placeholder: "e.g. BBQ ribs, pasta salad…" },
  side: { label: "Side Dishes", icon: "🥗", placeholder: "e.g. coleslaw, beans…" },
  snack: { label: "Snacks", icon: "🍿", placeholder: "e.g. chips, dip…" },
  dessert: { label: "Desserts", icon: "🍰", placeholder: "e.g. cake, cookies…" },
  drink: { label: "Drinks", icon: "🍺", placeholder: "e.g. beer, lemonade…" },
  supply: { label: "Supplies", icon: "🛒", placeholder: "e.g. paper plates, cups…" },
  "host-rec": { label: "Host Recs", icon: "⭐", placeholder: "e.g. bring a bottle…" },
};

interface FoodSectionProps {
  category: ItemType;
  items: SerializedItem[];
  eventId: string;
  // The name this visitor RSVP'd with: the default for "who's bringing it".
  guestName?: string;
  // Ids of the items this viewer added; they can rename, re-attribute or
  // remove those.
  myItemIds: string[];
  // Hosts and admins can edit anyone's items, including whose name is on them.
  isEditor: boolean;
  onItemAdded: (item: SerializedItem) => void;
  onItemUpdated: (item: SerializedItem) => void;
  onItemRemoved: (itemId: string) => void;
}

export default function FoodSection({
  category,
  items,
  eventId,
  guestName,
  myItemIds,
  isEditor,
  onItemAdded,
  onItemUpdated,
  onItemRemoved,
}: FoodSectionProps) {
  const { data: session } = useSession();
  const toast = useToast();
  const meta = CATEGORY_META[category];
  const categoryItems = items.filter((i) => i.itemType === category);

  const [adding, setAdding] = useState(false);
  const [value, setValue] = useState("");
  const [who, setWho] = useState("");
  const [loading, setLoading] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValue, setEditValue] = useState("");
  const [editWho, setEditWho] = useState("");
  // Whose name an item gets unless the visitor types another: the name they
  // RSVP'd with, else their account's.
  const defaultWho = guestName ?? session?.user?.name ?? "";
  const [savingEdit, setSavingEdit] = useState(false);
  const [pendingRemoval, setPendingRemoval] = useState<SerializedItem | null>(null);
  const [removing, setRemoving] = useState(false);

  function startEdit(item: SerializedItem) {
    setEditingId(item._id);
    setEditValue(item.item);
    setEditWho(resolveItemAttribution(item) ?? "");
  }

  function toggleAdding() {
    // Start each new item with the visitor's own name on it.
    if (!adding) setWho(defaultWho);
    setAdding((a) => !a);
  }

  async function handleSaveEdit(item: SerializedItem) {
    const trimmed = editValue.trim();
    const name = editWho.trim();
    if (savingEdit) return;
    if (!trimmed) return;
    if (trimmed === item.item && name === (resolveItemAttribution(item) ?? "")) {
      setEditingId(null);
      return;
    }
    setSavingEdit(true);
    try {
      const res = await fetch(`/api/${eventId}/items/${item._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "edit", item: trimmed, guestName: name }),
      });
      if (!res.ok) {
        toast.error(await apiErrorMessage(res, "Couldn't update that item. Try again."));
        return;
      }
      const updated: SerializedItem = await res.json();
      onItemUpdated(updated);
      setEditingId(null);
      toast.success("Item updated");
    } catch {
      toast.error("Couldn't update that item. Try again.");
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleRemove(item: SerializedItem) {
    setRemoving(true);
    try {
      const res = await fetch(`/api/${eventId}/items/${item._id}`, { method: "DELETE" });
      if (!res.ok) {
        toast.error(await apiErrorMessage(res, "Couldn't remove that item. Try again."));
        return;
      }
      onItemRemoved(item._id);
      setPendingRemoval(null);
      toast.success("Item removed");
    } catch {
      toast.error("Couldn't remove that item. Try again.");
    } finally {
      setRemoving(false);
    }
  }

  async function handleSubmit() {
    const trimmed = value.trim();
    const name = who.trim();
    if (!trimmed || !name || loading) return;
    setLoading(true);

    try {
      const res = await fetch(`/api/${eventId}/items`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          item: trimmed,
          itemType: category,
          guestName: name,
        }),
      });

      if (!res.ok) {
        toast.error(await apiErrorMessage(res, "Couldn't add that. Try again."));
        return;
      }

      const newItem: SerializedItem = await res.json();
      onItemAdded(newItem);
      setValue("");
      setAdding(false);
      toast.success("Item added");
    } catch {
      toast.error("Couldn't add that. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Box
      sx={{
        background: "#fff",
        borderRadius: "16px",
        border: `1.5px solid ${tokens.border}`,
        p: "14px 16px",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* Header */}
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          mb: categoryItems.length > 0 || adding ? 1 : 0,
        }}
      >
        <Typography sx={{ fontSize: "0.8125rem", fontWeight: 700, color: tokens.navy }}>
          {meta.icon} {meta.label}
        </Typography>
        <IconButton
          aria-label={adding ? `Close ${meta.label} form` : `Add to ${meta.label}`}
          size="small"
          sx={{
            width: 26,
            height: 26,
            background: tokens.creamDark,
            color: adding ? tokens.muted : tokens.orange,
            "&:hover": { background: tokens.orangeGlow },
          }}
          onClick={toggleAdding}
        >
          {adding ? <CloseIcon sx={{ fontSize: 14 }} /> : <AddIcon sx={{ fontSize: 14 }} />}
        </IconButton>
      </Box>

      {/* Items with attribution */}
      {categoryItems.map((item, i) => {
        const who = resolveItemAttribution(item);
        const canManage = isEditor || myItemIds.includes(item._id);
        const isEditing = editingId === item._id;
        return (
          <Box key={item._id}>
            {i > 0 && <Divider sx={{ my: 0.5 }} />}
            <Box
              sx={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                py: 0.75,
              }}
            >
              {isEditing ? (
                <Box
                  sx={{ display: "flex", flexDirection: "column", gap: 1, width: "100%", py: 0.5 }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleSaveEdit(item);
                    } else if (e.key === "Escape") {
                      setEditingId(null);
                    }
                  }}
                >
                  <TextField
                    autoFocus
                    fullWidth
                    disabled={savingEdit}
                    label="Item"
                    size="small"
                    slotProps={{ htmlInput: { maxLength: 120 } }}
                    value={editValue}
                    onChange={(e) => setEditValue(e.target.value)}
                  />
                  <TextField
                    fullWidth
                    disabled={savingEdit}
                    label="Who's bringing it?"
                    size="small"
                    slotProps={{ htmlInput: { maxLength: 100 } }}
                    value={editWho}
                    onChange={(e) => setEditWho(e.target.value)}
                  />
                  <Box sx={{ display: "flex", gap: 1 }}>
                    <Button
                      disabled={savingEdit || !editValue.trim()}
                      size="small"
                      sx={{ borderRadius: 100, px: 2 }}
                      variant="contained"
                      onClick={() => handleSaveEdit(item)}
                    >
                      {savingEdit ? "Saving…" : "Save"}
                    </Button>
                    <Button
                      disabled={savingEdit}
                      size="small"
                      sx={{ borderRadius: 100, color: tokens.muted }}
                      onClick={() => setEditingId(null)}
                    >
                      Cancel
                    </Button>
                  </Box>
                </Box>
              ) : (
                <Typography sx={{ fontSize: "0.875rem", fontWeight: 500 }}>{item.item}</Typography>
              )}
              {!isEditing && who && (
                <Typography sx={{ color: tokens.muted, flexShrink: 0, ml: 1 }} variant="caption">
                  {who}
                </Typography>
              )}
              {canManage && !isEditing && (
                <Box sx={{ display: "flex", flexShrink: 0, ml: 0.5 }}>
                  <IconButton
                    aria-label={`Edit ${item.item}`}
                    size="small"
                    sx={{ p: 0.25, color: tokens.mutedLight, "&:hover": { color: tokens.navy } }}
                    onClick={() => startEdit(item)}
                  >
                    <EditRoundedIcon sx={{ fontSize: 16 }} />
                  </IconButton>
                  <IconButton
                    aria-label={`Remove ${item.item}`}
                    size="small"
                    sx={{ p: 0.25, color: tokens.mutedLight, "&:hover": { color: "error.main" } }}
                    onClick={() => setPendingRemoval(item)}
                  >
                    <DeleteOutlineRoundedIcon sx={{ fontSize: 16 }} />
                  </IconButton>
                </Box>
              )}
            </Box>
          </Box>
        );
      })}

      {categoryItems.length === 0 && !adding && (
        <Typography
          sx={{ fontStyle: "italic", color: tokens.mutedLight, mt: 0.5 }}
          variant="caption"
        >
          Nothing yet — add something!
        </Typography>
      )}

      {/* Add form */}
      <Collapse in={adding}>
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1, mt: 1.5 }}>
          <TextField
            autoFocus
            fullWidth
            placeholder={meta.placeholder}
            size="small"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
          />
          <TextField
            fullWidth
            label="Who's bringing it?"
            placeholder="Your name"
            size="small"
            slotProps={{ htmlInput: { maxLength: 100 } }}
            value={who}
            onChange={(e) => setWho(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && handleSubmit()}
          />
          <Button
            disabled={loading || !value.trim() || !who.trim()}
            size="small"
            sx={{ alignSelf: "flex-start", borderRadius: 100, px: 2 }}
            variant="contained"
            onClick={handleSubmit}
          >
            {loading ? "Saving…" : "Add"}
          </Button>
        </Box>
      </Collapse>

      <ConfirmDialog
        destructive
        body="It will be taken off the food list."
        busy={removing}
        confirmLabel="Remove"
        open={pendingRemoval !== null}
        title={pendingRemoval ? `Remove "${pendingRemoval.item}"?` : ""}
        onCancel={() => setPendingRemoval(null)}
        onConfirm={() => pendingRemoval && handleRemove(pendingRemoval)}
      />
    </Box>
  );
}
