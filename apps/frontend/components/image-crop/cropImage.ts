import type { Area } from "react-easy-crop";

/** Longest side of a cropped image. Bigger crops are scaled down; smaller ones are never enlarged. */
const MAX_SIDE = 2000;
const MAX_BYTES = 5 * 1024 * 1024;

/** Loads an image so its pixels can be read by a canvas (same-origin uploads, blob: URLs, or CORS-enabled hosts). */
export function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https?:\/\//i.test(src)) img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("This image could not be opened for cropping"));
    img.src = src;
  });
}

/** Output type for a crop: PNG and WebP keep their type (PNG keeps transparency), everything else becomes JPEG. */
function outputType(sourceType: string) {
  if (sourceType === "image/png" || sourceType === "image/gif") return "image/png";
  if (sourceType === "image/webp") return "image/webp";
  return "image/jpeg";
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("The cropped image could not be created"))), type, quality));

/**
 * Draws `area` (in the image's own pixels) onto a canvas and returns it as a file.
 * The area may reach past the image edges when the whole photo is fitted into the frame:
 * that space is the shop's card colour for JPEG and transparent for PNG/WebP (the card colour shows through).
 */
export async function cropToFile(img: HTMLImageElement, area: Area, sourceType: string, name = "image"): Promise<File> {
  const scale = Math.min(1, MAX_SIDE / Math.max(area.width, area.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(area.width * scale));
  canvas.height = Math.max(1, Math.round(area.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Your browser cannot crop images");

  let type = outputType(sourceType);
  const paint = (fill: boolean) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (fill) {
      ctx.fillStyle = "#f5ebd7"; // --color-parchment, the product card background
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, -area.x * scale, -area.y * scale, img.naturalWidth * scale, img.naturalHeight * scale);
  };

  paint(type === "image/jpeg");
  let blob = await toBlob(canvas, type, 0.9);
  // A large PNG can pass the upload limit: fall back to JPEG, which is much smaller.
  if (blob.size > MAX_BYTES && type !== "image/jpeg") {
    type = "image/jpeg";
    paint(true);
    blob = await toBlob(canvas, type, 0.9);
  }
  if (blob.size > MAX_BYTES) blob = await toBlob(canvas, "image/jpeg", 0.75);
  if (blob.size > MAX_BYTES) throw new Error("The cropped image is still larger than 5MB. Try a smaller photo.");

  const ext = blob.type === "image/png" ? "png" : blob.type === "image/webp" ? "webp" : "jpg";
  return new File([blob], `${name.replace(/\.[^.]+$/, "") || "image"}-cropped.${ext}`, { type: blob.type });
}

/** "Wide", "tall" or "square-ish" compared with the frame, used to explain what would be cut. */
export function describeFit(width: number, height: number, aspect: number) {
  const ratio = width / height;
  const off = ratio / aspect;
  if (off > 1.03) return { fits: false, cut: "the left and right sides" as const };
  if (off < 0.97) return { fits: false, cut: "the top and bottom" as const };
  return { fits: true, cut: null };
}
