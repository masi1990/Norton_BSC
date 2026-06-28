-- KPI owner, supervisor, and assignee roles (simple model)

ALTER TABLE "CorporateKPI" ADD COLUMN "ownerUserId" TEXT;
ALTER TABLE "CorporateKPI" ADD COLUMN "supervisorUserId" TEXT;

ALTER TABLE "CorporateKpiInitiative" ADD COLUMN "ownerUserId" TEXT;
ALTER TABLE "CorporateKpiInitiative" ADD COLUMN "supervisorUserId" TEXT;

ALTER TABLE "CorporateKpiResponsibleUser" ADD COLUMN "isAssignee" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "CorporateKpiInitiativeResponsibleUser" ADD COLUMN "isAssignee" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "CorporateKPI" ADD CONSTRAINT "CorporateKPI_ownerUserId_fkey"
  FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CorporateKPI" ADD CONSTRAINT "CorporateKPI_supervisorUserId_fkey"
  FOREIGN KEY ("supervisorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CorporateKpiInitiative" ADD CONSTRAINT "CorporateKpiInitiative_ownerUserId_fkey"
  FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CorporateKpiInitiative" ADD CONSTRAINT "CorporateKpiInitiative_supervisorUserId_fkey"
  FOREIGN KEY ("supervisorUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Backfill corporate KPI owners from first responsible user
UPDATE "CorporateKPI" c
SET "ownerUserId" = (
  SELECT r."userId"
  FROM "CorporateKpiResponsibleUser" r
  WHERE r."corporateKpiId" = c.id
  ORDER BY r."userId"
  LIMIT 1
)
WHERE c."ownerUserId" IS NULL
  AND EXISTS (SELECT 1 FROM "CorporateKpiResponsibleUser" r WHERE r."corporateKpiId" = c.id);

-- Default supervisor to owner's reporting manager
UPDATE "CorporateKPI" c
SET "supervisorUserId" = u."reportingManagerUserId"
FROM "User" u
WHERE c."ownerUserId" = u.id
  AND c."supervisorUserId" IS NULL
  AND u."reportingManagerUserId" IS NOT NULL
  AND c."ownerUserId" IS DISTINCT FROM u."reportingManagerUserId";

-- Backfill initiative owners from first initiative responsible user
UPDATE "CorporateKpiInitiative" i
SET "ownerUserId" = (
  SELECT r."userId"
  FROM "CorporateKpiInitiativeResponsibleUser" r
  WHERE r."corporateKpiInitiativeId" = i.id
  ORDER BY r."userId"
  LIMIT 1
)
WHERE i."ownerUserId" IS NULL
  AND EXISTS (
    SELECT 1 FROM "CorporateKpiInitiativeResponsibleUser" r
    WHERE r."corporateKpiInitiativeId" = i.id
  );

UPDATE "CorporateKpiInitiative" i
SET "supervisorUserId" = u."reportingManagerUserId"
FROM "User" u
WHERE i."ownerUserId" = u.id
  AND i."supervisorUserId" IS NULL
  AND u."reportingManagerUserId" IS NOT NULL
  AND i."ownerUserId" IS DISTINCT FROM u."reportingManagerUserId";

-- Assignee join rows exclude owner and supervisor
DELETE FROM "CorporateKpiResponsibleUser" r
USING "CorporateKPI" c
WHERE r."corporateKpiId" = c.id
  AND (
    r."userId" = c."ownerUserId"
    OR r."userId" = c."supervisorUserId"
  );

DELETE FROM "CorporateKpiInitiativeResponsibleUser" r
USING "CorporateKpiInitiative" i
WHERE r."corporateKpiInitiativeId" = i.id
  AND (
    r."userId" = i."ownerUserId"
    OR r."userId" = i."supervisorUserId"
  );
