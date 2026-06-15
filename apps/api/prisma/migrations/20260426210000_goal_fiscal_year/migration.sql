-- Add fiscal year to strategy goals so each hierarchy is scoped to a strategic period and a specific FY.

ALTER TABLE "Goal" ADD COLUMN "fiscalYearId" TEXT;

UPDATE "Goal" AS g
SET "fiscalYearId" = (
  SELECT fy.id
  FROM "FiscalYear" fy
  WHERE fy."strategicPeriodId" = g."strategicPeriodId"
  ORDER BY fy.year ASC
  LIMIT 1
);

DELETE FROM "Goal" WHERE "fiscalYearId" IS NULL;

ALTER TABLE "Goal" ALTER COLUMN "fiscalYearId" SET NOT NULL;

DROP INDEX "Goal_strategicPeriodId_title_key";

CREATE UNIQUE INDEX "Goal_fiscalYearId_title_key" ON "Goal"("fiscalYearId", "title");

ALTER TABLE "Goal" ADD CONSTRAINT "Goal_fiscalYearId_fkey" FOREIGN KEY ("fiscalYearId") REFERENCES "FiscalYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
