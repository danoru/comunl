// Where an image shown on the site may come from: something uploaded here
// (Vercel Blob) or an Imgur link pasted in. Safe to import on the client.

const IMGUR_RE = /^https?:\/\/(i\.)?imgur\.com\/.+/i;

export function isUploadedImageUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.endsWith(".public.blob.vercel-storage.com");
  } catch {
    return false;
  }
}

export function isAllowedImageUrl(value: string): boolean {
  return IMGUR_RE.test(value) || isUploadedImageUrl(value);
}

export const IMAGE_URL_HINT = "Upload an image, or paste an Imgur link";

// Uploads are shrunk in the browser first, so anything near this is suspect.
export const MAX_UPLOAD_BYTES = 1_500_000;
