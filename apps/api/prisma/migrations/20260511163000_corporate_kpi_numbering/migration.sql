-- Add persistent numbering for corporate KPI rows.
ALTER TABLE "CorporateKPI"
ADD COLUMN "no" SERIAL,
ADD COLUMN "srNo" TEXT;

ALTER TABLE "CorporateKPI"
ALTER COLUMN "no" SET NOT NULL;

CREATE UNIQUE INDEX "CorporateKPI_no_key" ON "CorporateKPI"("no");
