import { promises as fs } from "fs";
import path from "path";
import { randomBytes } from "crypto";
import { dataDir } from "@/lib/db/data-dir";

/**
 * Photo uploads (admin panel + Telegram). New files live next to the data,
 * outside public/: `next start` indexes public/ once at boot, so files
 * written there after startup would 404 until the next restart. They are
 * served by app/media/[file]/route.ts. Legacy/demo files under
 * public/uploads keep working as plain static files.
 */

/** Uploads live under the data dir (DATA_DIR or ./.data). */
export function uploadsDir(): string {
  return path.join(dataDir(), "uploads");
}

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

const CONTENT_TYPES = { jpg: "image/jpeg", png: "image/png", webp: "image/webp" } as const;
export type ImageExt = keyof typeof CONTENT_TYPES;

/** The image type from the file's own signature — never the client's claim. */
export function sniffImage(buf: Uint8Array): ImageExt | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if ([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((b, i) => buf[i] === b)) return "png";
  const ascii = (from: number, to: number) => String.fromCharCode(...buf.subarray(from, to));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "webp";
  return null;
}

const MEDIA_NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*\.(jpg|png|webp)$/;

/** Absolute path of a served upload, or null for any non-generated name. */
export function mediaFilePath(name: string): string | null {
  return MEDIA_NAME.test(name) ? path.join(uploadsDir(), name) : null;
}

export function mediaContentType(name: string): string {
  return CONTENT_TYPES[name.split(".").pop() as ImageExt] ?? "application/octet-stream";
}

/** A short [a-z0-9-] filename prefix from any caller-supplied label. */
export function safeUploadPrefix(label: string): string {
  const clean = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "");
  return clean || "img";
}

/** Validates real image bytes and saves them; returns the public URL or null. */
export async function saveImage(
  buf: Buffer,
  label: string,
  maxBytes = MAX_IMAGE_BYTES,
): Promise<string | null> {
  if (buf.length === 0 || buf.length > maxBytes) return null;
  const ext = sniffImage(buf);
  if (!ext) return null;
  const name = `${safeUploadPrefix(label)}-${Date.now()}-${randomBytes(3).toString("hex")}.${ext}`;
  await fs.mkdir(uploadsDir(), { recursive: true });
  await fs.writeFile(path.join(uploadsDir(), name), buf);
  return `/media/${name}`;
}

/** Photos uploaded through the site or the bot (legacy and current locations). */
export function isUploadedPhoto(url: string): boolean {
  return /^\/(uploads|media)\/[A-Za-z0-9_-]+(?:\.[A-Za-z0-9]+)?$/.test(url);
}

/**
 * The file on disk behind a stored photo URL (for sending it to Telegram):
 * /media/<generated name> in DATA_DIR, or a legacy /uploads/<name> in
 * public/. Anything else — including traversal attempts — is null.
 */
export function uploadedPhotoFile(url: string): string | null {
  if (!isUploadedPhoto(url)) return null;
  const [, dir, name] = url.split("/");
  if (dir === "media") return mediaFilePath(name);
  return path.join(process.cwd(), "public", "uploads", name);
}
