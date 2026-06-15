-- DropIndex
DROP INDEX "Department_parentDepartmentId_idx";

-- AlterTable
ALTER TABLE "CorporateKPI" ALTER COLUMN "perspective" DROP DEFAULT;

-- CreateTable
CREATE TABLE "CorporateKpiInitiative" (
    "id" TEXT NOT NULL,
    "corporateKpiId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "details" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CorporateKpiInitiative_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CorporateKpiRisk" (
    "id" TEXT NOT NULL,
    "corporateKpiId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "details" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CorporateKpiRisk_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "CorporateKpiInitiative" ADD CONSTRAINT "CorporateKpiInitiative_corporateKpiId_fkey" FOREIGN KEY ("corporateKpiId") REFERENCES "CorporateKPI"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorporateKpiRisk" ADD CONSTRAINT "CorporateKpiRisk_corporateKpiId_fkey" FOREIGN KEY ("corporateKpiId") REFERENCES "CorporateKPI"("id") ON DELETE CASCADE ON UPDATE CASCADE;
