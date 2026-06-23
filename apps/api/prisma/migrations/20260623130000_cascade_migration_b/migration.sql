-- Migration B: optimistic concurrency on individual scorecard self-assessment rows
ALTER TABLE "IndividualScorecardSelfAssessment" ADD COLUMN "version" INTEGER NOT NULL DEFAULT 1;
