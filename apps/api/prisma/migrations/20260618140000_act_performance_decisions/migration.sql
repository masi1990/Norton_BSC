-- CreateEnum
CREATE TYPE "ActPerformanceDecisionType" AS ENUM ('PIP', 'IDP');

-- CreateEnum
CREATE TYPE "ActPerformanceDecisionStatus" AS ENUM ('PendingManager', 'ManagerSubmitted', 'CeoApproved', 'ReturnedForAmendments');

-- AlterEnum
ALTER TYPE "AppNotificationType" ADD VALUE 'ActPerformanceManagerSubmitted';
ALTER TYPE "AppNotificationType" ADD VALUE 'ActPerformanceCeoApproved';
ALTER TYPE "AppNotificationType" ADD VALUE 'ActPerformanceReturnedForAmendments';

-- CreateTable
CREATE TABLE "ActPerformanceDecision" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fiscalYearId" TEXT NOT NULL,
    "selfCumulativeScore" DOUBLE PRECISION NOT NULL,
    "moderatedCumulativeScore" DOUBLE PRECISION NOT NULL,
    "managerDecision" "ActPerformanceDecisionType",
    "managerFeedback" TEXT,
    "managerSubmittedAt" TIMESTAMP(3),
    "managerSubmittedById" TEXT,
    "status" "ActPerformanceDecisionStatus" NOT NULL DEFAULT 'PendingManager',
    "ceoComments" TEXT,
    "ceoApprovedAt" TIMESTAMP(3),
    "ceoApprovedById" TEXT,
    "amendmentRequestedAt" TIMESTAMP(3),
    "amendmentRequestedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ActPerformanceDecision_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "AppNotification" ADD COLUMN "actPerformanceDecisionId" TEXT;

-- CreateIndex
CREATE INDEX "ActPerformanceDecision_fiscalYearId_status_idx" ON "ActPerformanceDecision"("fiscalYearId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ActPerformanceDecision_userId_fiscalYearId_key" ON "ActPerformanceDecision"("userId", "fiscalYearId");

-- CreateIndex
CREATE INDEX "AppNotification_userId_actPerformanceDecisionId_idx" ON "AppNotification"("userId", "actPerformanceDecisionId");

-- AddForeignKey
ALTER TABLE "ActPerformanceDecision" ADD CONSTRAINT "ActPerformanceDecision_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActPerformanceDecision" ADD CONSTRAINT "ActPerformanceDecision_fiscalYearId_fkey" FOREIGN KEY ("fiscalYearId") REFERENCES "FiscalYear"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActPerformanceDecision" ADD CONSTRAINT "ActPerformanceDecision_managerSubmittedById_fkey" FOREIGN KEY ("managerSubmittedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActPerformanceDecision" ADD CONSTRAINT "ActPerformanceDecision_ceoApprovedById_fkey" FOREIGN KEY ("ceoApprovedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ActPerformanceDecision" ADD CONSTRAINT "ActPerformanceDecision_amendmentRequestedById_fkey" FOREIGN KEY ("amendmentRequestedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
