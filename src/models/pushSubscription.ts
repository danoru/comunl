import { z } from "zod";

// One doc per (user, browser) push endpoint. Dead endpoints are pruned when a
// send returns 404/410.
export const PushSubscriptionSchema = z.object({
  tenantId: z.string(),
  userId: z.string(),
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string(),
    auth: z.string(),
  }),
  createdAt: z.coerce.date().default(() => new Date()),
});

// The server POSTs to this URL, so it must be a real browser push service —
// never an arbitrary (possibly internal) address supplied by the client.
const PUSH_HOSTS = [
  "fcm.googleapis.com",
  "android.googleapis.com",
  "push.services.mozilla.com",
  "notify.windows.com",
  "push.apple.com",
];

function isPushServiceUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      url.protocol === "https:" &&
      PUSH_HOSTS.some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`))
    );
  } catch {
    return false;
  }
}

export const RegisterPushSchema = z.object({
  endpoint: z.string().url().max(2048).refine(isPushServiceUrl, "Not a recognised push service"),
  keys: z.object({
    p256dh: z.string(),
    auth: z.string(),
  }),
});

export type PushSubscription = z.infer<typeof PushSubscriptionSchema>;
export type RegisterPush = z.infer<typeof RegisterPushSchema>;
