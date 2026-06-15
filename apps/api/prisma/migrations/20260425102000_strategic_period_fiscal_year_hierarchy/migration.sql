-- CreateTable
CREATE TABLE "StrategicPeriod" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startYear" INTEGER NOT NULL,
    "endYear" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StrategicPeriod_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StrategicPeriod_startYear_endYear_key" ON "StrategicPeriod"("startYear", "endYear");

-- Create a fallback strategic period if data already exists
INSERT INTO "StrategicPeriod" ("id", "name", "startYear", "endYear", "createdAt", "updatedAt")
SELECT
  'legacy-strategic-period',
  'Legacy Strategic Period',
  COALESCE(MIN("year"), EXTRACT(YEAR FROM CURRENT_TIMESTAMP)::INTEGER),
  COALESCE(MAX("year"), EXTRACT(YEAR FROM CURRENT_TIMESTAMP)::INTEGER),
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM "FiscalYear"
WHERE EXISTS (SELECT 1 FROM "FiscalYear");

-- AlterTable
ALTER TABLE "FiscalYear"
ADD COLUMN "strategicPeriodId" TEXT,
ADD COLUMN "goal" TEXT NOT NULL DEFAULT '',
ADD COLUMN "strategicObjective" TEXT NOT NULL DEFAULT '',
ADD COLUMN "strategicOutcome" TEXT NOT NULL DEFAULT '',
ADD COLUMN "keyStrategicAction" TEXT NOT NULL DEFAULT '',
ADD COLUMN "kpi" TEXT NOT NULL DEFAULT '';

-- Backfill existing fiscal years into fallback strategic period
UPDATE "FiscalYear"
SET "strategicPeriodId" = 'legacy-strategic-period'
WHERE "strategicPeriodId" IS NULL;

-- Enforce not-null after backfill
ALTER TABLE "FiscalYear"
ALTER COLUMN "strategicPeriodId" SET NOT NULL;

-- AddForeignKey
ALTER TABLE "FiscalYear"
ADD CONSTRAINT "FiscalYear_strategicPeriodId_fkey" FOREIGN KEY ("strategicPeriodId") REFERENCES "StrategicPeriod"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
