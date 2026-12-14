// Uses the Web Share API on mobile (native share sheet)
// Falls back to clipboard copy on desktop

import CheckRoundedIcon from "@mui/icons-material/CheckRounded";
import ShareRoundedIcon from "@mui/icons-material/ShareRounded";
import Button from "@mui/material/Button";
import Tooltip from "@mui/material/Tooltip";
import React, { useState } from "react";

import { tokens } from "../../styles/theme";
import { useToast } from "../Toast";

interface ShareButtonProps {
  title: string;
  text?: string;
  url?: string; // defaults to window.location.href
  // Set on private events: the shared link carries the code so whoever opens
  // it gets straight in (and can reshare it in turn).
  inviteCode?: string | null;
}

export default function ShareButton({ title, text, url, inviteCode }: ShareButtonProps) {
  const [copied, setCopied] = useState(false);
  const toast = useToast();

  async function handleShare() {
    const baseUrl = url ?? window.location.href;

    const shareUrl = new URL(baseUrl);
    shareUrl.searchParams.set("invite", inviteCode || "true");

    const finalUrl = shareUrl.toString();

    if (navigator.share) {
      try {
        await navigator.share({
          title,
          text,
          url: finalUrl,
        });
      } catch {}
      return;
    }

    try {
      await navigator.clipboard.writeText(finalUrl);
      setCopied(true);
      toast.success("Link copied to clipboard");
      setTimeout(() => setCopied(false), 2500);
    } catch {
      window.prompt("Copy this link:", finalUrl);
    }
  }

  return (
    <>
      <Tooltip title={copied ? "Copied!" : "Share event"}>
        <Button
          size="small"
          startIcon={
            copied ? (
              <CheckRoundedIcon sx={{ fontSize: "1rem !important" }} />
            ) : (
              <ShareRoundedIcon sx={{ fontSize: "1rem !important" }} />
            )
          }
          sx={{
            borderRadius: 100,
            borderColor: tokens.border,
            color: copied ? tokens.green : tokens.muted,
            borderWidth: "1.5px",
            fontSize: "0.8125rem",
            px: 2,
            transition: "all 0.2s",
            ...(copied && {
              borderColor: tokens.green,
              background: tokens.greenBg,
            }),
            "&:hover": {
              borderColor: tokens.orange,
              color: tokens.orange,
              background: tokens.orangeGlow,
            },
          }}
          variant="outlined"
          onClick={handleShare}
        >
          {copied ? "Copied!" : "Share"}
        </Button>
      </Tooltip>
    </>
  );
}
