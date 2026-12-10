import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { AppError } from "@/lib/errors";

/**
 * Configurable file storage. STORAGE_DRIVER=local (default) writes to
 * STORAGE_LOCAL_DIR; STORAGE_DRIVER=supabase uses Supabase Storage via its
 * REST API (SUPABASE_URL, SUPABASE_SERVICE_KEY, SUPABASE_BUCKET).
 * Files are never served publicly: downloads go through an authorized route.
 */

// Vercel rejects request bodies over 4.5 MB, so uploads are capped at 4 MB there.
const DEFAULT_UPLOAD_MB = process.env.VERCEL ? 4 : 10;
const CONFIGURED_UPLOAD_MB = Number(process.env.MAX_UPLOAD_MB || DEFAULT_UPLOAD_MB);
export const MAX_UPLOAD_BYTES = (process.env.VERCEL ? Math.min(CONFIGURED_UPLOAD_MB, 4) : CONFIGURED_UPLOAD_MB) * 1024 * 1024;

const ALLOWED = {
  ".pdf": ["application/pdf"],
  ".png": ["image/png"],
  ".jpg": ["image/jpeg"],
  ".jpeg": ["image/jpeg"],
  ".gif": ["image/gif"],
  ".webp": ["image/webp"],
  ".txt": ["text/plain"],
  ".md": ["text/markdown", "text/plain", "text/x-markdown"],
  ".csv": ["text/csv", "text/plain", "application/vnd.ms-excel"],
  ".json": ["application/json", "text/plain"],
  ".doc": ["application/msword"],
  ".docx": ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
  ".xls": ["application/vnd.ms-excel"],
  ".xlsx": ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"],
  ".ppt": ["application/vnd.ms-powerpoint"],
  ".pptx": ["application/vnd.openxmlformats-officedocument.presentationml.presentation"],
  ".zip": ["application/zip", "application/x-zip-compressed"],
};

const SIGNATURES = {
  ".pdf": [[0x25, 0x50, 0x44, 0x46]],
  ".png": [[0x89, 0x50, 0x4e, 0x47]],
  ".jpg": [[0xff, 0xd8, 0xff]],
  ".jpeg": [[0xff, 0xd8, 0xff]],
  ".gif": [[0x47, 0x49, 0x46, 0x38]],
  ".zip": [[0x50, 0x4b, 0x03, 0x04], [0x50, 0x4b, 0x05, 0x06]],
  ".docx": [[0x50, 0x4b, 0x03, 0x04]],
  ".xlsx": [[0x50, 0x4b, 0x03, 0x04]],
  ".pptx": [[0x50, 0x4b, 0x03, 0x04]],
};

export const ALLOWED_EXTENSIONS = Object.keys(ALLOWED);

export function sanitizeFilename(name) {
  const base = path.basename(String(name || "file")).replace(/[^a-zA-Z0-9._ -]/g, "_").replace(/\s+/g, " ").trim();
  return base.slice(-120) || "file";
}

/** Validate size, extension, declared MIME type and magic bytes. Returns the normalized MIME. */
export function validateUpload({ filename, mimeType, buffer }) {
  if (!buffer || buffer.length === 0) throw new AppError("The file is empty.");
  if (buffer.length > MAX_UPLOAD_BYTES) throw new AppError(`File exceeds the ${Math.round(MAX_UPLOAD_BYTES / 1048576)} MB limit.`);
  const ext = path.extname(filename || "").toLowerCase();
  const allowed = ALLOWED[ext];
  if (!allowed) throw new AppError(`File type ${ext || "(none)"} is not allowed.`);
  const mime = (mimeType || "").toLowerCase().split(";")[0];
  if (mime && mime !== "application/octet-stream" && !allowed.includes(mime)) throw new AppError("File content type does not match its extension.");
  const sigs = SIGNATURES[ext];
  if (sigs && !sigs.some((sig) => sig.every((b, i) => buffer[i] === b))) throw new AppError("File content does not match its extension.");
  if (ext === ".webp" && !(buffer.slice(0, 4).toString() === "RIFF" && buffer.slice(8, 12).toString() === "WEBP")) throw new AppError("File content does not match its extension.");
  return allowed[0];
}

function localDir() {
  if (process.env.VERCEL) {
    // Serverless disks are ephemeral and not shared between instances.
    throw new AppError("File storage is not configured: set STORAGE_DRIVER=supabase on Vercel.");
  }
  const dir = process.env.STORAGE_LOCAL_DIR || "storage/uploads";
  return path.isAbsolute(dir) ? dir : path.join(/* turbopackIgnore: true */ process.cwd(), dir);
}

function localPath(key) {
  const dir = localDir();
  const full = path.resolve(dir, key);
  if (!full.startsWith(dir + path.sep)) throw new AppError("Invalid storage key.");
  return full;
}

export function newStorageKey(orgId, filename) {
  return `${orgId}/${crypto.randomUUID()}${path.extname(filename).toLowerCase()}`;
}

export async function putObject(key, buffer, mimeType) {
  if (process.env.STORAGE_DRIVER === "supabase") {
    const res = await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/${process.env.SUPABASE_BUCKET}/${key}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.SUPABASE_SERVICE_KEY}`, "Content-Type": mimeType, "x-upsert": "false" },
      body: buffer,
    });
    if (!res.ok) throw new AppError("File storage upload failed.");
    return;
  }
  const full = localPath(key);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, buffer);
}

export async function getObject(key) {
  if (process.env.STORAGE_DRIVER === "supabase") {
    const res = await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/${process.env.SUPABASE_BUCKET}/${key}`, {
      headers: { Authorization: `Bearer ${process.env.SUPABASE_SERVICE_KEY}` },
    });
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  }
  try {
    return await fs.readFile(localPath(key));
  } catch {
    return null;
  }
}

export async function deleteObject(key) {
  if (process.env.STORAGE_DRIVER === "supabase") {
    await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/${process.env.SUPABASE_BUCKET}/${key}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${process.env.SUPABASE_SERVICE_KEY}` },
    }).catch(() => {});
    return;
  }
  await fs.unlink(localPath(key)).catch(() => {});
}
