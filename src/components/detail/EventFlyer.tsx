import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import IconButton from "@mui/material/IconButton";
import Modal from "@mui/material/Modal";
import Typography from "@mui/material/Typography";
import React, { useState } from "react";

import { tokens } from "../../styles/theme";

interface EventFlyerProps {
  src: string;
  title: string;
  // Rendered as the top of a larger card: no frame or spacing of its own.
  embedded?: boolean;
  // The image couldn't be loaded, so the page can fall back to its no-flyer layout.
  onFailed?: () => void;
}

// The whole flyer, uncropped. The page banner only shows a darkened slice of
// it, and flyers often carry details (dress code, parking, what to bring) that
// appear nowhere else. Tapping it opens the image full-screen.
export default function EventFlyer({ src, title, embedded, onFailed }: EventFlyerProps) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);

  if (failed) return null;

  return (
    <>
      <ButtonBase
        aria-label={`View the full flyer for ${title}`}
        sx={{
          display: "block",
          width: "100%",
          background: tokens.creamDark,
          ...(embedded
            ? {}
            : {
                mb: 2.5,
                borderRadius: "16px",
                overflow: "hidden",
                border: `1.5px solid ${tokens.border}`,
                boxShadow: "0 1px 4px rgba(26,31,58,0.06)",
              }),
        }}
        onClick={() => setOpen(true)}
      >
        <Box
          alt={`Flyer for ${title}`}
          component="img"
          src={src}
          sx={{
            display: "block",
            width: "100%",
            maxHeight: { xs: 460, sm: 560 },
            objectFit: "contain",
          }}
          onError={() => {
            setFailed(true);
            onFailed?.();
          }}
        />
        <Typography
          sx={{
            fontSize: "0.75rem",
            fontWeight: 600,
            color: tokens.muted,
            py: 0.75,
            borderTop: `1.5px solid ${tokens.border}`,
            background: "#fff",
          }}
        >
          Tap to view the full flyer
        </Typography>
      </ButtonBase>

      <Modal open={open} onClose={() => setOpen(false)}>
        <Box
          sx={{
            position: "fixed",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            p: { xs: 1, sm: 3 },
            overflow: "auto",
          }}
          onClick={() => setOpen(false)}
        >
          <Box
            alt={`Flyer for ${title}`}
            component="img"
            src={src}
            sx={{
              maxWidth: "100%",
              maxHeight: "100%",
              objectFit: "contain",
              borderRadius: "8px",
              boxShadow: "0 12px 48px rgba(0,0,0,0.5)",
            }}
          />
          <IconButton
            aria-label="Close flyer"
            sx={{
              position: "fixed",
              top: 12,
              right: 12,
              color: "#fff",
              background: "rgba(0,0,0,0.55)",
              "&:hover": { background: "rgba(0,0,0,0.75)" },
            }}
            onClick={() => setOpen(false)}
          >
            ✕
          </IconButton>
        </Box>
      </Modal>
    </>
  );
}
