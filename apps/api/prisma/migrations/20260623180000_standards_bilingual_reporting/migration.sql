-- Bilingual titles and published standard documents (EN/FR evidence).
ALTER TABLE "StandardsProjectProgress" ADD COLUMN IF NOT EXISTS "titleEn" TEXT;
ALTER TABLE "StandardsProjectProgress" ADD COLUMN IF NOT EXISTS "titleFr" TEXT;

CREATE TABLE IF NOT EXISTS "StandardsPublishedDocument" (
    "id" TEXT NOT NULL,
    "progressId" TEXT NOT NULL,
    "language" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "fileUrl" TEXT NOT NULL,
    "mimeType" TEXT,
    "fileHash" TEXT,
    "uploadedByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StandardsPublishedDocument_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "StandardsPublishedDocument_progressId_language_key"
  ON "StandardsPublishedDocument"("progressId", "language");
CREATE INDEX IF NOT EXISTS "StandardsPublishedDocument_progressId_idx"
  ON "StandardsPublishedDocument"("progressId");

DO $$ BEGIN
  ALTER TABLE "StandardsPublishedDocument"
    ADD CONSTRAINT "StandardsPublishedDocument_progressId_fkey"
    FOREIGN KEY ("progressId") REFERENCES "StandardsProjectProgress"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "StandardsPublishedDocument"
    ADD CONSTRAINT "StandardsPublishedDocument_uploadedByUserId_fkey"
    FOREIGN KEY ("uploadedByUserId") REFERENCES "User"("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
