-- Allow StrategicKPI rows to nest under another StrategicKPI (Specific activity -> child KPI).
ALTER TABLE "StrategicKPI"
ADD COLUMN "parentStrategicKpiId" TEXT;

ALTER TABLE "StrategicKPI"
ADD CONSTRAINT "StrategicKPI_parentStrategicKpiId_fkey"
  FOREIGN KEY ("parentStrategicKpiId") REFERENCES "StrategicKPI"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Replace the old unique index so child KPIs can share titles across levels.
DROP INDEX IF EXISTS "StrategicKPI_keyStrategicActionId_title_key";

CREATE UNIQUE INDEX "StrategicKPI_keyStrategicActionId_parentStrategicKpiId_title_key"
  ON "StrategicKPI" ("keyStrategicActionId", "parentStrategicKpiId", "title");
