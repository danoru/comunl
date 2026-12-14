import Alert from "@mui/material/Alert";
import Snackbar from "@mui/material/Snackbar";
import React from "react";

type Severity = "error" | "success" | "info";

interface ToastApi {
  error: (message: string) => void;
  success: (message: string) => void;
  info: (message: string) => void;
}

interface ToastState {
  key: number;
  message: string;
  severity: Severity;
}

const noop = () => undefined;
const ToastContext = React.createContext<ToastApi>({ error: noop, success: noop, info: noop });

// App-wide toast notifications. Anything that fails after a user action (a
// save, an RSVP, a delete) reports here, so the message shows no matter which
// part of the page the user is looking at.
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = React.useState<ToastState | null>(null);
  const [open, setOpen] = React.useState(false);

  const show = React.useCallback((severity: Severity, message: string) => {
    // A new key remounts the Snackbar so a repeat message restarts its timer.
    setToast({ key: Date.now(), message, severity });
    setOpen(true);
  }, []);

  const api = React.useMemo<ToastApi>(
    () => ({
      error: (message) => show("error", message),
      success: (message) => show("success", message),
      info: (message) => show("info", message),
    }),
    [show]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <Snackbar
        key={toast?.key}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        autoHideDuration={toast?.severity === "error" ? 6000 : 3000}
        open={open}
        // Sit above the mobile bottom nav, which is fixed to the screen edge.
        sx={{ bottom: { xs: 88, sm: 24 } }}
        onClose={(_, reason) => {
          if (reason !== "clickaway") setOpen(false);
        }}
      >
        <Alert
          severity={toast?.severity ?? "info"}
          sx={{ borderRadius: "12px", fontWeight: 500, width: "100%" }}
          variant="filled"
          onClose={() => setOpen(false)}
        >
          {toast?.message}
        </Alert>
      </Snackbar>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  return React.useContext(ToastContext);
}

// The message an API route sent with a failed response ({ message }), or the
// fallback when there isn't one (network error page, empty body, …).
export async function apiErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = await res.json();
    if (typeof data?.message === "string" && data.message) return data.message;
  } catch {}
  return fallback;
}
