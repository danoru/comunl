import Box from "@mui/material/Box";
import ButtonBase from "@mui/material/ButtonBase";
import IconButton from "@mui/material/IconButton";
import Modal from "@mui/material/Modal";
import React, { useState } from "react";

interface EventFlyerProps {
  src: string;
  title: string;
  // The image couldn't be loaded, so the page can lay itself out without it.
  onFailed?: () => void;
}

// The whole flyer, uncropped and unframed: a flyer brings its own edges, so it
// only gets rounded corners and a shadow. Flyers often carry details (dress
// code, parking, what to bring) that appear nowhere else; tapping it opens the
// image full-screen.
export default function EventFlyer({ src, title, onFailed }: EventFlyerProps) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);

  if (failed) return null;

  return (
    <>
      <ButtonBase
        aria-label={`View the full flyer for ${title}`}
        sx={{ display: "block", borderRadius: "14px" }}
        onClick={() => setOpen(true)}
      >
        <Box
          alt={`Flyer for ${title}`}
          component="img"
          src={src}
          sx={{
            display: "block",
            maxWidth: "100%",
            maxHeight: { xs: 460, md: 600 },
            borderRadius: "14px",
            boxShadow: "0 10px 30px rgba(26,31,58,0.22)",
          }}
          onError={() => {
            setFailed(true);
            onFailed?.();
          }}
        />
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
