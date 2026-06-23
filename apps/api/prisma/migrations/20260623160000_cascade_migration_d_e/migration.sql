-- Cascade Phase 12: Migration E indexes + one process owner per line (partial unique)

CREATE INDEX IF NOT EXISTS "IndividualKPICascaded_departmentKpiId_fiscalYearId_isActive_idx"
  ON "IndividualKPICascaded"("departmentKpiId", "fiscalYearId", "isActive");

CREATE INDEX IF NOT EXISTS "IndividualKPICascaded_userId_fiscalYearId_isActive_idx"
  ON "IndividualKPICascaded"("userId", "fiscalYearId", "isActive");

CREATE INDEX IF NOT EXISTS "IndividualScorecardSelfAssessment_status_idx"
  ON "IndividualScorecardSelfAssessment"("status");

CREATE INDEX IF NOT EXISTS "User_reportingManagerUserId_idx"
  ON "User"("reportingManagerUserId");

CREATE UNIQUE INDEX IF NOT EXISTS "IndividualKPICascaded_one_process_owner_per_line"
  ON "IndividualKPICascaded" ("departmentKpiId", "fiscalYearId")
  WHERE "isProcessOwner" = true AND "isActive" = true;
