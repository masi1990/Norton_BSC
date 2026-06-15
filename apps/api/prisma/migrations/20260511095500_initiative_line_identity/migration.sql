-- Track cascade lines per initiative so each initiative is independently traceable.

ALTER TABLE "DepartmentKPICascaded"
ADD COLUMN "corporateKpiInitiativeId" TEXT;

-- Backfill one default initiative for corporate KPIs that had no initiatives.
INSERT INTO "CorporateKpiInitiative" ("id", "corporateKpiId", "title", "details", "sortOrder", "createdAt", "updatedAt")
SELECT
  concat('auto-init-', ck."id"),
  ck."id",
  ck."specificObjective",
  'Auto-created initiative line for cascade traceability.',
  0,
  now(),
  now()
FROM "CorporateKPI" ck
LEFT JOIN "CorporateKpiInitiative" ci ON ci."corporateKpiId" = ck."id"
WHERE ci."id" IS NULL;

UPDATE "DepartmentKPICascaded" d
SET "corporateKpiInitiativeId" = (
  SELECT ci."id"
  FROM "CorporateKpiInitiative" ci
  WHERE ci."corporateKpiId" = d."corporateKpiId"
  ORDER BY ci."sortOrder" ASC, ci."createdAt" ASC
  LIMIT 1
);

ALTER TABLE "DepartmentKPICascaded"
ALTER COLUMN "corporateKpiInitiativeId" SET NOT NULL;

ALTER TABLE "DepartmentKPICascaded"
ADD CONSTRAINT "DepartmentKPICascaded_corporateKpiInitiativeId_fkey"
FOREIGN KEY ("corporateKpiInitiativeId") REFERENCES "CorporateKpiInitiative"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

DROP INDEX IF EXISTS "DepartmentKPICascaded_corporateKpiId_departmentId_key";

CREATE UNIQUE INDEX "DepartmentKPICascaded_corporateKpiId_departmentId_corporateKpiInitiativeId_key"
ON "DepartmentKPICascaded"("corporateKpiId", "departmentId", "corporateKpiInitiativeId");
