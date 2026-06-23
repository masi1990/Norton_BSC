-- Data integrity constraints (normalization guards)

ALTER TABLE "IndividualKPICascaded"
  ADD CONSTRAINT "IndividualKPICascaded_weight_range"
  CHECK (weight >= 0 AND weight <= 100);

ALTER TABLE "IndividualKPICascaded"
  ADD CONSTRAINT "IndividualKPICascaded_target_non_negative"
  CHECK ("targetOutput" >= 0);

ALTER TABLE "IndividualScorecardSelfAssessment"
  ADD CONSTRAINT "Scorecard_weight_range"
  CHECK (weight >= 0 AND weight <= 100);

ALTER TABLE "IndividualScorecardSelfAssessment"
  ADD CONSTRAINT "Scorecard_target_non_negative"
  CHECK ("targetOutput" >= 0);

ALTER TABLE "FinancialKPIValue"
  ADD CONSTRAINT "FinancialKPIValue_month_range"
  CHECK (month >= 1 AND month <= 12);

ALTER TABLE "User"
  ADD CONSTRAINT "User_no_self_reporting_manager"
  CHECK ("reportingManagerUserId" IS NULL OR "reportingManagerUserId" <> id);
