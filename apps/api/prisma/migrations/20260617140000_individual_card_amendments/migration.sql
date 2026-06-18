-- AlterEnum
ALTER TYPE "IndividualCardSignatureStatus" ADD VALUE 'ReturnedForAmendments';

-- AlterTable
ALTER TABLE "IndividualCardSignature" ADD COLUMN "amendmentComments" TEXT,
ADD COLUMN "amendmentRequestedAt" TIMESTAMP(3),
ADD COLUMN "amendmentRequestedById" TEXT,
ADD COLUMN "amendmentReturnStatus" "IndividualCardSignatureStatus",
ADD COLUMN "amendmentAddressedAt" TIMESTAMP(3);

-- AddForeignKey
ALTER TABLE "IndividualCardSignature" ADD CONSTRAINT "IndividualCardSignature_amendmentRequestedById_fkey" FOREIGN KEY ("amendmentRequestedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
