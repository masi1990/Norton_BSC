-- CreateEnum
CREATE TYPE "IndividualCardSignatureStatus" AS ENUM ('PendingEmployee', 'EmployeeSigned', 'ManagerApproved', 'CeoApproved');

-- CreateTable
CREATE TABLE "IndividualCardSignature" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fiscalYearId" TEXT NOT NULL,
    "status" "IndividualCardSignatureStatus" NOT NULL DEFAULT 'PendingEmployee',
    "employeeSignedAt" TIMESTAMP(3),
    "employeeSignedName" TEXT,
    "departmentName" TEXT,
    "signatureData" TEXT,
    "managerApprovedAt" TIMESTAMP(3),
    "managerApprovedById" TEXT,
    "ceoApprovedAt" TIMESTAMP(3),
    "ceoApprovedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "IndividualCardSignature_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "IndividualCardSignature_userId_fiscalYearId_key" ON "IndividualCardSignature"("userId", "fiscalYearId");

-- CreateIndex
CREATE INDEX "IndividualCardSignature_fiscalYearId_status_idx" ON "IndividualCardSignature"("fiscalYearId", "status");

-- AddForeignKey
ALTER TABLE "IndividualCardSignature" ADD CONSTRAINT "IndividualCardSignature_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IndividualCardSignature" ADD CONSTRAINT "IndividualCardSignature_fiscalYearId_fkey" FOREIGN KEY ("fiscalYearId") REFERENCES "FiscalYear"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IndividualCardSignature" ADD CONSTRAINT "IndividualCardSignature_managerApprovedById_fkey" FOREIGN KEY ("managerApprovedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "IndividualCardSignature" ADD CONSTRAINT "IndividualCardSignature_ceoApprovedById_fkey" FOREIGN KEY ("ceoApprovedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
