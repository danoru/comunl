// Every event date is shown in one site-wide time zone. Pages render first on
// the server (UTC on Vercel) and then in the viewer's browser; formatting with
// the default local zone made those two disagree about the day — and the admin
// date picker could hydrate showing the UTC day, so a save shifted the event.
// Set NEXT_PUBLIC_TIMEZONE per deploy (an IANA name, e.g. "America/New_York").

import dayjs, { type ConfigType, type Dayjs } from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";

dayjs.extend(utc);
dayjs.extend(timezone);

const DEFAULT_TIMEZONE = "America/Los_Angeles";

function resolveTimezone(value: string | undefined): string {
  const tz = value?.trim();
  if (!tz) return DEFAULT_TIMEZONE;
  try {
    // Throws a RangeError for unknown zones, which would otherwise crash dayjs.
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

export const SITE_TIMEZONE = resolveTimezone(process.env.NEXT_PUBLIC_TIMEZONE);

// A date (or now) in the site's time zone. Use this instead of bare dayjs()
// whenever the result is formatted or compared by calendar day.
export function siteTime(date?: ConfigType): Dayjs {
  return dayjs(date).tz(SITE_TIMEZONE);
}

// Calendar days from today to `date` in the site zone: tomorrow evening is 1,
// not 0, and earlier today is 0.
export function daysUntil(date: ConfigType): number {
  return siteTime(date).startOf("day").diff(siteTime().startOf("day"), "day");
}
