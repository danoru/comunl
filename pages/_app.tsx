import CssBaseline from "@mui/material/CssBaseline";
import { ThemeProvider } from "@mui/material/styles";
import { LocalizationProvider } from "@mui/x-date-pickers";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import App, { type AppContext, type AppProps } from "next/app";
import Head from "next/head";
import { useRouter } from "next/router";
import type { Session } from "next-auth";
import { SessionProvider } from "next-auth/react";
import * as React from "react";

import Layout from "@/components/layout/Layout";
import OpenGraph from "@/components/OpenGraph";
import { ToastProvider } from "@/components/Toast";
import { getSiteConfig } from "@/models";
import theme from "@/styles/theme";

import "@/styles/global.css";

type AppPropsWithSession = AppProps<{
  session: Session | null;
}>;

export default function MyApp({ Component, pageProps }: AppPropsWithSession) {
  const site = getSiteConfig();

  // PWA: register the service worker (push + installability).
  React.useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }
  }, []);

  // Analytics beacon: one call per page view, including client-side route changes.
  const router = useRouter();
  React.useEffect(() => {
    // document.referrer never changes on client-side navigation, so only the
    // first beacon (the real landing) carries it.
    let sentReferrer = false;
    function track(url: string) {
      const path = url.split("?")[0];
      const referrer = sentReferrer ? undefined : document.referrer || undefined;
      sentReferrer = true;
      if (path.startsWith("/admin")) return;
      const standalone =
        window.matchMedia?.("(display-mode: standalone)").matches ||
        (window.navigator as { standalone?: boolean }).standalone === true;
      fetch("/api/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ path, referrer, standalone }),
        keepalive: true,
      }).catch(() => undefined);
    }

    track(window.location.pathname);
    router.events.on("routeChangeComplete", track);
    return () => router.events.off("routeChangeComplete", track);
  }, [router.events]);

  return (
    <SessionProvider session={pageProps.session}>
      <ThemeProvider theme={theme}>
        <CssBaseline />
        <LocalizationProvider dateAdapter={AdapterDayjs}>
          <Head>
            <meta charSet="utf-8" />
            <meta content="width=device-width, initial-scale=1" name="viewport" />
            <meta content={theme.palette.secondary.main} name="theme-color" />
            <link href="/favicon.ico" rel="shortcut icon" />
            <link href="/manifest.webmanifest" rel="manifest" />
            <link href="/icons/apple-touch-icon.png" rel="apple-touch-icon" />
            <meta content="yes" name="apple-mobile-web-app-capable" />
            <meta content={site.name} name="apple-mobile-web-app-title" />
            <meta content="black-translucent" name="apple-mobile-web-app-status-bar-style" />
          </Head>
          <OpenGraph />
          <ToastProvider>
            <Layout siteConfig={site}>
              <Component {...pageProps} />
            </Layout>
          </ToastProvider>
        </LocalizationProvider>
      </ThemeProvider>
    </SessionProvider>
  );
}

// Read the session on the server so the very first render already knows who
// is signed in. Without this every page starts signed-out and flips once the
// browser has fetched /api/auth/session — the "Sign In" flash.
//
// Only runs for the initial page load (there is a request); client-side
// navigations keep the session the provider already holds. The session is
// rebuilt from the sign-in token exactly as the `session` callback in
// pages/api/auth/[...nextauth].ts does — keep the two in step.
MyApp.getInitialProps = async (appContext: AppContext) => {
  const appProps = await App.getInitialProps(appContext);
  const { req } = appContext.ctx;
  if (!req) return appProps;

  let session: Session | null = null;
  try {
    const { getToken } = await import("next-auth/jwt");
    const token = await getToken({
      req: req as Parameters<typeof getToken>[0]["req"],
      secret: process.env.NEXTAUTH_SECRET,
    });
    if (token) {
      const expires =
        typeof token.exp === "number"
          ? new Date(token.exp * 1000)
          : new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
      session = {
        user: {
          name: token.name ?? null,
          email: token.email ?? null,
          image: token.picture ?? null,
        },
        expires: expires.toISOString(),
        userId: token.userId,
        isAdmin: token.isAdmin ?? false,
      } as Session;
    }
  } catch {
    // Leave it undefined: the provider falls back to fetching the session.
    return appProps;
  }

  return { ...appProps, pageProps: { ...appProps.pageProps, session } };
};
