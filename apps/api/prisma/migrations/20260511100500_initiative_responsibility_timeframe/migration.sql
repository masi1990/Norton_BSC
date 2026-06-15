ALTER TABLE "StrategicKPI"
ADD COLUMN "timeframe" TEXT;

CREATE TABLE "CorporateKpiInitiativeResponsibleUser" (
  "corporateKpiInitiativeId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  CONSTRAINT "CorporateKpiInitiativeResponsibleUser_pkey" PRIMARY KEY ("corporateKpiInitiativeId","userId"),
  CONSTRAINT "CorporateKpiInitiativeResponsibleUser_corporateKpiInitiativeId_fkey"
    FOREIGN KEY ("corporateKpiInitiativeId") REFERENCES "CorporateKpiInitiative"("id")
    ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CorporateKpiInitiativeResponsibleUser_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "User"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);
