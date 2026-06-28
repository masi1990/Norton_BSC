-- TC manager manual stage × month counts on standards register lines
ALTER TABLE "DepartmentKPICascaded" ADD COLUMN IF NOT EXISTS "standardsManualStageMonths" JSONB;
