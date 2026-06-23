import { prisma } from "./prisma.js";
import { assertStandardsLineEditor } from "./standardsSync.js";
import {
  deleteEvidenceFileFromUrl,
  readEvidenceFile,
  saveEvidenceFile
} from "./evidenceStorage.js";

const ALLOWED_LANGUAGES = new Set(["en", "fr"]);

export async function loadStandardsProjectForEditor(
  progressId: string,
  userId: string,
  userRole: string | undefined
) {
  const progress = await prisma.standardsProjectProgress.findUnique({
    where: { id: progressId },
    include: {
      publishedDocuments: true,
      departmentKpi: { include: { corporateKpi: true } }
    }
  });
  if (!progress) {
    return { ok: false as const, status: 404 as const, error: "Standards project not found" };
  }
  const editor = await assertStandardsLineEditor(
    progress.departmentKpiId,
    progress.fiscalYearId,
    userId,
    userRole
  );
  if (!editor.ok) {
    return { ok: false as const, status: editor.status, error: editor.error };
  }
  return { ok: true as const, progress };
}

export async function upsertStandardsPublishedDocument(input: {
  progressId: string;
  language: string;
  fileName: string;
  fileUrl: string;
  mimeType?: string | null;
  fileHash?: string | null;
  uploadedByUserId: string;
}) {
  if (!ALLOWED_LANGUAGES.has(input.language)) {
    return { ok: false as const, status: 400 as const, error: "language must be en or fr" };
  }
  const existing = await prisma.standardsPublishedDocument.findUnique({
    where: {
      progressId_language: { progressId: input.progressId, language: input.language }
    }
  });
  if (existing) {
    await deleteEvidenceFileFromUrl(existing.fileUrl);
    const updated = await prisma.standardsPublishedDocument.update({
      where: { id: existing.id },
      data: {
        fileName: input.fileName,
        fileUrl: input.fileUrl,
        mimeType: input.mimeType ?? null,
        fileHash: input.fileHash ?? null,
        uploadedByUserId: input.uploadedByUserId
      }
    });
    return { ok: true as const, document: updated, replaced: true as const };
  }
  const created = await prisma.standardsPublishedDocument.create({
    data: {
      progressId: input.progressId,
      language: input.language,
      fileName: input.fileName,
      fileUrl: input.fileUrl,
      mimeType: input.mimeType ?? null,
      fileHash: input.fileHash ?? null,
      uploadedByUserId: input.uploadedByUserId
    }
  });
  return { ok: true as const, document: created, replaced: false as const };
}

export async function deleteStandardsPublishedDocument(progressId: string, language: string) {
  if (!ALLOWED_LANGUAGES.has(language)) {
    return { ok: false as const, status: 400 as const, error: "language must be en or fr" };
  }
  const existing = await prisma.standardsPublishedDocument.findUnique({
    where: { progressId_language: { progressId, language } }
  });
  if (!existing) {
    return { ok: false as const, status: 404 as const, error: "Document not found" };
  }
  await deleteEvidenceFileFromUrl(existing.fileUrl);
  await prisma.standardsPublishedDocument.delete({ where: { id: existing.id } });
  return { ok: true as const };
}

export { readEvidenceFile, saveEvidenceFile };
