ALTER TABLE "CorporateKpiInitiative"
ADD COLUMN "targetOutput" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN "departmentId" TEXT;

ALTER TABLE "CorporateKpiInitiative"
ADD CONSTRAINT "CorporateKpiInitiative_departmentId_fkey"
FOREIGN KEY ("departmentId") REFERENCES "Department"("id")
ON DELETE SET NULL ON UPDATE CASCADE;
