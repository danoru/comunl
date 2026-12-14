// Browser-only: shrink a photo before uploading it, so storage stays small no
// matter what a phone camera produces. A 12 MP photo becomes a few hundred KB.

const MAX_EDGE = 1600;
const QUALITY = 0.82;

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That file isn't an image this browser can read."));
    };
    img.src = url;
  });
}

export async function resizeImage(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");

  const img = await loadImage(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(img.naturalWidth, img.naturalHeight));
  const width = Math.max(1, Math.round(img.naturalWidth * scale));
  const height = Math.max(1, Math.round(img.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Couldn't process that image.");
  // JPEG has no transparency; flatten onto white rather than black.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", QUALITY)
  );
  if (!blob) throw new Error("Couldn't process that image.");
  return blob;
}

// Resize, upload, and return the hosted URL. Throws an Error whose message is
// safe to show to the user.
export async function uploadImage(
  file: File,
  target: { kind: "flyer" } | { kind: "photo"; eventId: string }
): Promise<string> {
  const blob = await resizeImage(file);
  const params = new URLSearchParams({ kind: target.kind });
  if (target.kind === "photo") params.set("eventId", target.eventId);

  const res = await fetch(`/api/upload?${params}`, {
    method: "POST",
    headers: { "Content-Type": "image/jpeg" },
    body: blob,
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || typeof data?.url !== "string") {
    throw new Error(data?.message ?? "Couldn't upload that image. Try again.");
  }
  return data.url;
}
