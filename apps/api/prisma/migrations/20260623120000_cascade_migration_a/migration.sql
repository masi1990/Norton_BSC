-- CreateEnum
CREATE TYPE "KpiAggregationMode" AS ENUM ('SharedOutcome', 'DecomposedSum', 'IndependentWeighted');

-- AlterTable
ALTER TABLE "CorporateKPI" ADD COLUMN "aggregationMode" "KpiAggregationMode" NOT NULL DEFAULT 'IndependentWeighted';

-- AlterTable
ALTER TABLE "User" ADD COLUMN "reportingManagerUserId" TEXT;

-- AlterTable
ALTER TABLE "IndividualKPICascaded" ADD COLUMN "reviewingManagerUserId" TEXT;

-- Backfill: financial SSOT lines are shared outcomes
UPDATE "CorporateKPI" SET "aggregationMode" = 'SharedOutcome' WHERE "useCanonicalFinancialValues" = true;

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_reportingManagerUserId_fkey" FOREIGN KEY ("reportingManagerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IndividualKPICascaded" ADD CONSTRAINT "IndividualKPICascaded_reviewingManagerUserId_fkey" FOREIGN KEY ("reviewingManagerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "User_reportingManagerUserId_idx" ON "User"("reportingManagerUserId");
