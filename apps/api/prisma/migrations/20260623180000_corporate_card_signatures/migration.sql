-- AlterEnum
ALTER TYPE "AppNotificationType" ADD VALUE 'CorporateCardSigned';
ALTER TYPE "AppNotificationType" ADD VALUE 'CorporateCardReturnedForAmendments';
ALTER TYPE "AppNotificationType" ADD VALUE 'CorporateCardManagerApproved';
ALTER TYPE "AppNotificationType" ADD VALUE 'CorporateCardCeoApproved';
ALTER TYPE "AppNotificationType" ADD VALUE 'CorporateCardAmendmentsAddressed';

-- AlterTable
ALTER TABLE "AppNotification" ADD COLUMN "corporateCardSignatureId" TEXT;

-- CreateTable
CREATE TABLE "CorporateCardSignature" (
    "id" TEXT NOT NULL,
    "fiscalYearId" TEXT NOT NULL,
    "signedByUserId" TEXT,
    "status" "IndividualCardSignatureStatus" NOT NULL DEFAULT 'PendingEmployee',
    "employeeSignedAt" TIMESTAMP(3),
    "employeeSignedName" TEXT,
    "signatureData" TEXT,
    "managerApprovedAt" TIMESTAMP(3),
    "managerApprovedById" TEXT,
    "ceoApprovedAt" TIMESTAMP(3),
    "ceoApprovedById" TEXT,
    "amendmentComments" TEXT,
    "amendmentRequestedAt" TIMESTAMP(3),
    "amendmentRequestedById" TEXT,
    "amendmentReturnStatus" "IndividualCardSignatureStatus",
    "amendmentAddressedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CorporateCardSignature_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CorporateCardSignature_fiscalYearId_key" ON "CorporateCardSignature"("fiscalYearId");

-- CreateIndex
CREATE INDEX "CorporateCardSignature_fiscalYearId_status_idx" ON "CorporateCardSignature"("fiscalYearId", "status");

-- CreateIndex
CREATE INDEX "AppNotification_userId_corporateCardSignatureId_idx" ON "AppNotification"("userId", "corporateCardSignatureId");

-- AddForeignKey
ALTER TABLE "CorporateCardSignature" ADD CONSTRAINT "CorporateCardSignature_fiscalYearId_fkey" FOREIGN KEY ("fiscalYearId") REFERENCES "FiscalYear"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorporateCardSignature" ADD CONSTRAINT "CorporateCardSignature_signedByUserId_fkey" FOREIGN KEY ("signedByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorporateCardSignature" ADD CONSTRAINT "CorporateCardSignature_managerApprovedById_fkey" FOREIGN KEY ("managerApprovedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorporateCardSignature" ADD CONSTRAINT "CorporateCardSignature_ceoApprovedById_fkey" FOREIGN KEY ("ceoApprovedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CorporateCardSignature" ADD CONSTRAINT "CorporateCardSignature_amendmentRequestedById_fkey" FOREIGN KEY ("amendmentRequestedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
