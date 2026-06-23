-- Per-initiative canonical financial values (budget line items that sum to the parent KPI).

ALTER TABLE "FinancialKPIValue" ADD COLUMN "corporateKpiInitiativeId" TEXT;

DROP INDEX IF EXISTS "FinancialKPIValue_corporateKpiId_month_key";

CREATE UNIQUE INDEX "FinancialKPIValue_corporate_parent_month_key"
  ON "FinancialKPIValue" ("corporateKpiId", "month")
  WHERE "corporateKpiInitiativeId" IS NULL;

CREATE UNIQUE INDEX "FinancialKPIValue_initiative_month_key"
  ON "FinancialKPIValue" ("corporateKpiInitiativeId", "month")
  WHERE "corporateKpiInitiativeId" IS NOT NULL;

ALTER TABLE "FinancialKPIValue"
  ADD CONSTRAINT "FinancialKPIValue_corporateKpiInitiativeId_fkey"
  FOREIGN KEY ("corporateKpiInitiativeId")
  REFERENCES "CorporateKpiInitiative"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
