import AddPhotoAlternateRoundedIcon from "@mui/icons-material/AddPhotoAlternateRounded";
import Button from "@mui/material/Button";
import CircularProgress from "@mui/material/CircularProgress";
import IconButton from "@mui/material/IconButton";
import React from "react";

import { uploadImage } from "../lib/imageResize";

import { useToast } from "./Toast";

type UploadTarget = Parameters<typeof uploadImage>[1];

// Whether this deploy has image storage connected. Asked once per page load and
// shared by every button on the page.
let enabledPromise: Promise<boolean> | null = null;

function uploadsEnabled(): Promise<boolean> {
  if (!enabledPromise) {
    enabledPromise = fetch("/api/upload")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => data?.enabled === true)
      .catch(() => {
        // Let a later mount try again rather than hiding uploads for good.
        enabledPromise = null;
        return false;
      });
  }
  return enabledPromise;
}

interface ImageUploadButtonProps {
  target: UploadTarget;
  label: string;
  onUploaded: (url: string) => void;
  ariaLabel?: string;
  disabled?: boolean;
  iconOnly?: boolean;
  size?: "small" | "medium" | "large";
  variant?: "text" | "outlined" | "contained";
}

export default function ImageUploadButton({
  target,
  label,
  onUploaded,
  ariaLabel,
  disabled,
  iconOnly,
  size = "small",
  variant = "outlined",
}: ImageUploadButtonProps) {
  const toast = useToast();
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [enabled, setEnabled] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    uploadsEnabled().then((value) => {
      if (active) setEnabled(value);
    });
    return () => {
      active = false;
    };
  }, []);

  if (!enabled) return null;

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const input = e.target;
    const file = input.files?.[0];
    // Reset so picking the same file again still fires onChange.
    input.value = "";
    if (!file || busy) return;
    setBusy(true);
    try {
      onUploaded(await uploadImage(file, target));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't upload that image. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const pick = () => inputRef.current?.click();
  const icon = busy ? (
    <CircularProgress color="inherit" size={16} />
  ) : (
    <AddPhotoAlternateRoundedIcon />
  );

  return (
    <>
      <input
        ref={inputRef}
        hidden
        accept="image/*"
        aria-hidden="true"
        tabIndex={-1}
        type="file"
        onChange={handleFile}
      />
      {iconOnly ? (
        <IconButton
          aria-label={ariaLabel ?? label}
          disabled={disabled || busy}
          size={size}
          title={busy ? "Uploading…" : label}
          onClick={pick}
        >
          {busy ? (
            <CircularProgress color="inherit" size={18} />
          ) : (
            <AddPhotoAlternateRoundedIcon fontSize="small" />
          )}
        </IconButton>
      ) : (
        <Button
          aria-label={ariaLabel}
          disabled={disabled || busy}
          size={size}
          startIcon={icon}
          sx={{ flexShrink: 0 }}
          variant={variant}
          onClick={pick}
        >
          {busy ? "Uploading…" : label}
        </Button>
      )}
    </>
  );
}
