-- AlterTable
ALTER TABLE "StrategicKPI" ADD COLUMN     "corporateKpiId" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "StrategicKPI_corporateKpiId_key" ON "StrategicKPI"("corporateKpiId");

-- AddForeignKey
ALTER TABLE "StrategicKPI" ADD CONSTRAINT "StrategicKPI_corporateKpiId_fkey" FOREIGN KEY ("corporateKpiId") REFERENCES "CorporateKPI"("id") ON DELETE CASCADE ON UPDATE CASCADE;
