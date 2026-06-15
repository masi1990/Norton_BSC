import { createHash, randomBytes } from "node:crypto";
import { mkdir, writeFile, readFile, unlink } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MAX_EVIDENCE_FILE_BYTES = 4 * 1024 * 1024;

export const ALLOWED_EVIDENCE_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation"
]);

const MIME_BY_EXT: Record<string, string> = {
  ".pdf": "application/pdf",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ".ppt": "application/vnd.ms-powerpoint",
  ".pptx": "application/vnd.openxmlformats-officedocument.presentationml.presentation"
};

const EXT_BY_MIME: Record<string, string> = {
  "application/pdf": ".pdf",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "application/msword": ".doc",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ".docx",
  "application/vnd.ms-excel": ".xls",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ".xlsx",
  "application/vnd.ms-powerpoint": ".ppt",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": ".pptx"
};

const moduleDir = path.dirname(fileURLToPath(import.meta.url));
const uploadsRoot = path.resolve(moduleDir, "..", "uploads", "evidence");

export const evidencePreviewable = (mimeType: string | null | undefined): boolean =>
  !!mimeType && (mimeType.startsWith("image/") || mimeType === "application/pdf");

export const evidenceDownloadOnly = (mimeType: string | null | undefined): boolean =>
  !!mimeType && !evidencePreviewable(mimeType) && ALLOWED_EVIDENCE_MIME_TYPES.has(mimeType);

const sanitizeBaseName = (fileName: string): string => {
  const base = path.basename(fileName).replace(/[^a-zA-Z0-9._-]+/g, "_");
  return base.length > 0 ? base.slice(0, 120) : "evidence";
};

export const normalizeEvidenceMimeType = (fileName: string, mimeType: string): string => {
  const trimmed = mimeType.trim();
  if (trimmed && trimmed !== "application/octet-stream" && ALLOWED_EVIDENCE_MIME_TYPES.has(trimmed)) {
    return trimmed;
  }
  const fromExt = MIME_BY_EXT[path.extname(fileName).toLowerCase()];
  if (fromExt) return fromExt;
  return trimmed || "application/octet-stream";
};

export async function saveEvidenceFile(input: {
  fileName: string;
  mimeType: string;
  dataBase64: string;
}): Promise<{ storedName: string; fileUrl: string; fileHash: string; mimeType: string; fileName: string }> {
  const mimeType = normalizeEvidenceMimeType(input.fileName, input.mimeType);
  if (!ALLOWED_EVIDENCE_MIME_TYPES.has(mimeType)) {
    throw new Error("File type not allowed. Use PDF, image, Word, Excel, or PowerPoint.");
  }
  const buffer = Buffer.from(input.dataBase64, "base64");
  if (buffer.length === 0) {
    throw new Error("Uploaded file is empty.");
  }
  if (buffer.length > MAX_EVIDENCE_FILE_BYTES) {
    throw new Error("File exceeds the 4 MB limit.");
  }
  await mkdir(uploadsRoot, { recursive: true });
  const ext = EXT_BY_MIME[mimeType] ?? (path.extname(input.fileName) || ".bin");
  const storedName = `${randomBytes(16).toString("hex")}${ext}`;
  const absolutePath = path.join(uploadsRoot, storedName);
  await writeFile(absolutePath, buffer);
  const fileHash = createHash("sha256").update(buffer).digest("hex");
  return {
    storedName,
    fileUrl: `/api/evidence-files/${storedName}`,
    fileHash,
    mimeType,
    fileName: sanitizeBaseName(input.fileName)
  };
}

export async function readEvidenceFile(storedName: string): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const safeName = path.basename(storedName);
  const absolutePath = path.join(uploadsRoot, safeName);
  try {
    const buffer = await readFile(absolutePath);
    const ext = path.extname(safeName).toLowerCase();
    const mimeType =
      Object.entries(EXT_BY_MIME).find(([, value]) => value === ext)?.[0] ?? "application/octet-stream";
    return { buffer, mimeType };
  } catch {
    return null;
  }
}

export async function deleteEvidenceFileFromUrl(fileUrl: string): Promise<void> {
  const marker = "/api/evidence-files/";
  const idx = fileUrl.indexOf(marker);
  if (idx < 0) return;
  const storedName = fileUrl.slice(idx + marker.length);
  const absolutePath = path.join(uploadsRoot, path.basename(storedName));
  try {
    await unlink(absolutePath);
  } catch {
    // ignore missing files
  }
}
