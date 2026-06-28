-- Add Reward decision type and mid-year vs year-end review phase.

CREATE TYPE "PerformanceReviewPhase" AS ENUM ('MidYear', 'YearEnd');

ALTER TYPE "ActPerformanceDecisionType" ADD VALUE 'REWARD';

ALTER TABLE "ActPerformanceDecision" ADD COLUMN "reviewPhase" "PerformanceReviewPhase" NOT NULL DEFAULT 'YearEnd';

DROP INDEX "ActPerformanceDecision_userId_fiscalYearId_key";

CREATE UNIQUE INDEX "ActPerformanceDecision_userId_fiscalYearId_reviewPhase_key"
  ON "ActPerformanceDecision"("userId", "fiscalYearId", "reviewPhase");

CREATE INDEX "ActPerformanceDecision_fiscalYearId_reviewPhase_status_idx"
  ON "ActPerformanceDecision"("fiscalYearId", "reviewPhase", "status");
