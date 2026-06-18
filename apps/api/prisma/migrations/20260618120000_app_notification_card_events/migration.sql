-- AlterEnum
ALTER TYPE "AppNotificationType" ADD VALUE 'IndividualCardSigned';
ALTER TYPE "AppNotificationType" ADD VALUE 'IndividualCardReturnedForAmendments';
ALTER TYPE "AppNotificationType" ADD VALUE 'IndividualCardManagerApproved';
ALTER TYPE "AppNotificationType" ADD VALUE 'IndividualCardCeoApproved';
ALTER TYPE "AppNotificationType" ADD VALUE 'IndividualCardAmendmentsAddressed';
ALTER TYPE "AppNotificationType" ADD VALUE 'ScorecardSubmitted';
ALTER TYPE "AppNotificationType" ADD VALUE 'ScorecardModerated';
ALTER TYPE "AppNotificationType" ADD VALUE 'ScorecardApproved';

-- AlterTable
ALTER TABLE "AppNotification" ADD COLUMN "individualCardSignatureId" TEXT;

-- CreateIndex
CREATE INDEX "AppNotification_userId_individualCardSignatureId_idx" ON "AppNotification"("userId", "individualCardSignatureId");
