-- CreateTable
CREATE TABLE "CorporateKpiModeratedPerformance" (
    "id" TEXT NOT NULL,
    "fiscalYearId" TEXT NOT NULL,
    "corporateKpiId" TEXT NOT NULL,
    "initiativeKey" TEXT NOT NULL DEFAULT '',
    "month1" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "month2" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "month3" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "month4" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "month5" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "month6" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "month7" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "month8" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "month9" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "month10" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "month11" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "month12" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "lastAppliedAt" TIMESTAMP(3),
    "lastAppliedById" TEXT,
    "moderatedById" TEXT,
    "moderatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CorporateKpiModeratedPerformance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CorporateKpiModeratedPerformance_fiscalYearId_corporateKpiId_initiativeKey_key" ON "CorporateKpiModeratedPerformance"("fiscalYearId", "corporateKpiId", "initiativeKey");

-- CreateIndex
CREATE INDEX "CorporateKpiModeratedPerformance_fiscalYearId_idx" ON "CorporateKpiModeratedPerformance"("fiscalYearId");

-- AddForeignKey
ALTER TABLE "CorporateKpiModeratedPerformance" ADD CONSTRAINT "CorporateKpiModeratedPerformance_fiscalYearId_fkey" FOREIGN KEY ("fiscalYearId") REFERENCES "FiscalYear"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorporateKpiModeratedPerformance" ADD CONSTRAINT "CorporateKpiModeratedPerformance_corporateKpiId_fkey" FOREIGN KEY ("corporateKpiId") REFERENCES "CorporateKPI"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorporateKpiModeratedPerformance" ADD CONSTRAINT "CorporateKpiModeratedPerformance_moderatedById_fkey" FOREIGN KEY ("moderatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorporateKpiModeratedPerformance" ADD CONSTRAINT "CorporateKpiModeratedPerformance_lastAppliedById_fkey" FOREIGN KEY ("lastAppliedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
