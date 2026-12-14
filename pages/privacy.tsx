import Box from "@mui/material/Box";
import Typography from "@mui/material/Typography";
import Head from "next/head";
import React from "react";

import { getSiteConfig } from "../src/models";
import { tokens } from "../src/styles/theme";

const LAST_UPDATED = "December 14, 2026";
const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Box component="section" sx={{ mb: 4 }}>
      <Typography
        sx={{ fontSize: "1.375rem", letterSpacing: "0.04em", color: tokens.navy, mb: 1.25 }}
        variant="h2"
      >
        {title}
      </Typography>
      <Box
        sx={{
          "& p": { m: 0, mb: 1.25, lineHeight: 1.7, fontSize: "0.9375rem" },
          "& ul": { m: 0, mb: 1.25, pl: 2.5 },
          "& li": { mb: 0.75, lineHeight: 1.6, fontSize: "0.9375rem" },
        }}
      >
        {children}
      </Box>
    </Box>
  );
}

export default function PrivacyPage() {
  const site = getSiteConfig();

  return (
    <>
      <Head>
        <title>{`Privacy — ${site.name}`}</title>
        <meta content={`What ${site.name} stores about you and why.`} name="description" />
      </Head>

      <Box sx={{ maxWidth: 700, mx: "auto", px: { xs: 2.5, sm: 3 }, py: { xs: 4, sm: 6 } }}>
        <Typography
          sx={{ fontSize: "clamp(32px, 7vw, 48px)", color: tokens.navy, lineHeight: 1, mb: 1 }}
          variant="h1"
        >
          Privacy
        </Typography>
        <Typography sx={{ color: tokens.muted, mb: 4 }} variant="body2">
          Last updated {LAST_UPDATED}
        </Typography>

        <Section title="The short version">
          <p>
            {site.name} is a small site for planning get-togethers with people you know. It stores
            what it needs to run events and nothing more. There are no ads, nothing is sold or
            shared for marketing, and there are no third-party trackers.
          </p>
        </Section>

        <Section title="What is stored">
          <ul>
            <li>
              <strong>If you sign in with Google:</strong> your name, email address, profile picture
              and Google account ID. Your email is used to identify your account and is not shown to
              other people.
            </li>
            <li>
              <strong>Profile details you choose to add:</strong> phone number, city and state,
              dietary preferences and notification settings.
            </li>
            <li>
              <strong>What you do on events:</strong> RSVPs (your name and the names of any
              plus-ones you enter), what you sign up to bring, comments, date-poll votes, and links
              to photos you attach.
            </li>
            <li>
              <strong>Social features:</strong> things you post that you want to do, who you follow,
              and notifications sent to you.
            </li>
            <li>
              <strong>Push notifications:</strong> if you turn them on, the address your browser
              gives us for delivering them to that device.
            </li>
          </ul>
          <p>
            You don&apos;t need an account to RSVP where a host allows it. In that case only the
            name you type is stored.
          </p>
        </Section>

        <Section title="Who can see it">
          <ul>
            <li>
              On an event, your name, plus-ones, what you&apos;re bringing, your comments and your
              votes are visible to anyone who can open that event. Private events can only be opened
              with their invite link or code.
            </li>
            <li>
              Dietary preferences appear on events you&apos;ve RSVP&apos;d to as a combined heads-up
              for the group, without your name attached.
            </li>
            <li>
              Your profile is visible according to its setting: everyone who is signed in, only
              people you mutually follow, or nobody.
            </li>
            <li>Hosts can see and manage the guest list for their own events.</li>
          </ul>
        </Section>

        <Section title="Visit statistics">
          <p>
            To see whether the site is being used, each page view records the page, the site you
            came from, your device type, and an approximate location (city level) supplied by the
            hosting provider. Your IP address is never stored. Repeat visits are counted with a
            scrambled value that changes every day and can&apos;t be turned back into an IP address
            or followed from one day to the next. These records are deleted after 180 days.
          </p>
        </Section>

        <Section title="Cookies">
          <p>Only cookies the site needs to work are used:</p>
          <ul>
            <li>a sign-in cookie that keeps you logged in;</li>
            <li>a cookie that remembers you&apos;ve unlocked a private event;</li>
            <li>
              a cookie that lets you edit an RSVP, sign-up or vote you made without an account, from
              the same browser.
            </li>
          </ul>
        </Section>

        <Section title="Services involved">
          <ul>
            <li>Google, for signing in.</li>
            <li>Vercel, which hosts the site, and MongoDB Atlas, which stores the data.</li>
            <li>
              Photos and flyers you upload are stored with Vercel. If you paste an Imgur link
              instead, that image stays with Imgur under its own terms and only the link is stored
              here.
            </li>
            <li>
              Your browser&apos;s push service (Google, Mozilla, Apple or Microsoft), if you turn on
              notifications.
            </li>
          </ul>
        </Section>

        <Section title="Changing or deleting your data">
          <p>
            You can edit your profile at any time, and change or cancel your own RSVPs and sign-ups
            from the event page. Hosts can remove anything on their own events.
          </p>
          <p>
            {CONTACT_EMAIL ? (
              <>
                To have your account and its data deleted, or to ask what is stored about you, email{" "}
                <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
              </>
            ) : (
              <>
                To have your account and its data deleted, or to ask what is stored about you,
                contact the person who runs this site.
              </>
            )}
          </p>
        </Section>
      </Box>
    </>
  );
}
