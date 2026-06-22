-- CreateEnum
CREATE TYPE "CorporateModeratedCardStatus" AS ENUM ('PendingManager', 'ManagerApproved', 'CeoApproved');

-- CreateTable
CREATE TABLE "CorporateModeratedCardApproval" (
    "id" TEXT NOT NULL,
    "fiscalYearId" TEXT NOT NULL,
    "status" "CorporateModeratedCardStatus" NOT NULL DEFAULT 'PendingManager',
    "managerApprovedAt" TIMESTAMP(3),
    "managerApprovedById" TEXT,
    "ceoApprovedAt" TIMESTAMP(3),
    "ceoApprovedById" TEXT,
    "snapshotJson" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CorporateModeratedCardApproval_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CorporateModeratedCardApproval_fiscalYearId_key" ON "CorporateModeratedCardApproval"("fiscalYearId");

-- CreateIndex
CREATE INDEX "CorporateModeratedCardApproval_fiscalYearId_status_idx" ON "CorporateModeratedCardApproval"("fiscalYearId", "status");

-- AddForeignKey
ALTER TABLE "CorporateModeratedCardApproval" ADD CONSTRAINT "CorporateModeratedCardApproval_fiscalYearId_fkey" FOREIGN KEY ("fiscalYearId") REFERENCES "FiscalYear"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorporateModeratedCardApproval" ADD CONSTRAINT "CorporateModeratedCardApproval_managerApprovedById_fkey" FOREIGN KEY ("managerApprovedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorporateModeratedCardApproval" ADD CONSTRAINT "CorporateModeratedCardApproval_ceoApprovedById_fkey" FOREIGN KEY ("ceoApprovedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
