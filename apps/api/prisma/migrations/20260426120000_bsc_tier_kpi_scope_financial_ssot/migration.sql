-- CreateEnum
CREATE TYPE "StaffScorecardTier" AS ENUM ('TopManagement', 'Middle', 'Normal');

-- CreateEnum
CREATE TYPE "KpiApplicabilityScope" AS ENUM ('SelectedDepartments', 'AllDepartments', 'OrganizationWide');

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "staffScorecardTier" "StaffScorecardTier" NOT NULL DEFAULT 'Normal';

-- AlterTable
ALTER TABLE "CorporateKPI" ADD COLUMN     "owningDepartmentId" TEXT,
ADD COLUMN     "applicabilityScope" "KpiApplicabilityScope" NOT NULL DEFAULT 'SelectedDepartments',
ADD COLUMN     "useCanonicalFinancialValues" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "IndividualKPICascaded" ADD COLUMN     "isProcessOwner" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "CorporateKpiApplicableDepartment" (
    "corporateKpiId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,

    CONSTRAINT "CorporateKpiApplicableDepartment_pkey" PRIMARY KEY ("corporateKpiId","departmentId")
);

-- CreateTable
CREATE TABLE "FinancialKPIValue" (
    "id" TEXT NOT NULL,
    "corporateKpiId" TEXT NOT NULL,
    "month" INTEGER NOT NULL,
    "value" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinancialKPIValue_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FinancialKPIValue_corporateKpiId_month_key" ON "FinancialKPIValue"("corporateKpiId", "month");

-- AddForeignKey
ALTER TABLE "CorporateKPI" ADD CONSTRAINT "CorporateKPI_owningDepartmentId_fkey" FOREIGN KEY ("owningDepartmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorporateKpiApplicableDepartment" ADD CONSTRAINT "CorporateKpiApplicableDepartment_corporateKpiId_fkey" FOREIGN KEY ("corporateKpiId") REFERENCES "CorporateKPI"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorporateKpiApplicableDepartment" ADD CONSTRAINT "CorporateKpiApplicableDepartment_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialKPIValue" ADD CONSTRAINT "FinancialKPIValue_corporateKpiId_fkey" FOREIGN KEY ("corporateKpiId") REFERENCES "CorporateKPI"("id") ON DELETE CASCADE ON UPDATE CASCADE;
