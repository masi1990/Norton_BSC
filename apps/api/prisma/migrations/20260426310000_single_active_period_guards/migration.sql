-- Enforce single active strategic period and fiscal year at DB level.
-- Keep the most recently updated active row and deactivate any additional active rows first.
WITH ranked_strategic_periods AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      ORDER BY "updatedAt" DESC, "createdAt" DESC, id DESC
    ) AS rn
  FROM "StrategicPeriod"
  WHERE "isActive" = true
)
UPDATE "StrategicPeriod" sp
SET "isActive" = false
FROM ranked_strategic_periods r
WHERE sp.id = r.id
  AND r.rn > 1;

WITH ranked_fiscal_years AS (
  SELECT
    id,
    ROW_NUMBER() OVER (
      ORDER BY year DESC, id DESC
    ) AS rn
  FROM "FiscalYear"
  WHERE "isActive" = true
)
UPDATE "FiscalYear" fy
SET "isActive" = false
FROM ranked_fiscal_years r
WHERE fy.id = r.id
  AND r.rn > 1;

CREATE UNIQUE INDEX "StrategicPeriod_single_active_idx"
ON "StrategicPeriod" ("isActive")
WHERE "isActive" = true;

CREATE UNIQUE INDEX "FiscalYear_single_active_idx"
ON "FiscalYear" ("isActive")
WHERE "isActive" = true;
