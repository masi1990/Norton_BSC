-- Normalize stored emails (case-insensitive sign-in).
UPDATE "User" SET email = LOWER(TRIM(email)) WHERE email <> LOWER(TRIM(email));

-- User.updatedAt for future admin-edit conflict detection.
ALTER TABLE "User" ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- IndividualKPICascaded.updatedAt for weight redistribution optimistic locking.
ALTER TABLE "IndividualKPICascaded" ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- Query performance for scorecard grids and weight budgets.
CREATE INDEX "IndividualKPICascaded_userId_fiscalYearId_isActive_idx" ON "IndividualKPICascaded"("userId", "fiscalYearId", "isActive");

CREATE INDEX "IndividualScorecardSelfAssessment_status_idx" ON "IndividualScorecardSelfAssessment"("status");
