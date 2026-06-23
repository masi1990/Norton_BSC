-- Link technical committees to corporate KPI initiatives (TC-per-initiative SSOT model)

ALTER TABLE "CorporateKpiInitiative" ADD COLUMN "technicalCommitteeId" TEXT;

ALTER TABLE "CorporateKpiInitiative"
  ADD CONSTRAINT "CorporateKpiInitiative_technicalCommitteeId_fkey"
  FOREIGN KEY ("technicalCommitteeId") REFERENCES "TechnicalCommittee"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE INDEX "CorporateKpiInitiative_technicalCommitteeId_idx"
  ON "CorporateKpiInitiative"("technicalCommitteeId");
