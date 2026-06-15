-- CreateEnum
CREATE TYPE "PreliminaryReviewStatus" AS ENUM ('Open', 'Closed');

-- CreateTable
CREATE TABLE "PreliminaryReview" (
    "id" TEXT NOT NULL,
    "scorecardId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "comment" TEXT NOT NULL,
    "status" "PreliminaryReviewStatus" NOT NULL DEFAULT 'Open',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PreliminaryReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PreliminaryReviewComment" (
    "id" TEXT NOT NULL,
    "reviewId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "comment" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PreliminaryReviewComment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PreliminaryReview_scorecardId_idx" ON "PreliminaryReview"("scorecardId");

-- CreateIndex
CREATE INDEX "PreliminaryReviewComment_reviewId_idx" ON "PreliminaryReviewComment"("reviewId");

-- AddForeignKey
ALTER TABLE "PreliminaryReview" ADD CONSTRAINT "PreliminaryReview_scorecardId_fkey" FOREIGN KEY ("scorecardId") REFERENCES "IndividualScorecardSelfAssessment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PreliminaryReview" ADD CONSTRAINT "PreliminaryReview_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PreliminaryReviewComment" ADD CONSTRAINT "PreliminaryReviewComment_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "PreliminaryReview"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PreliminaryReviewComment" ADD CONSTRAINT "PreliminaryReviewComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- RenameIndex
ALTER INDEX "StrategicKPI_keyStrategicActionId_parentStrategicKpiId_title_ke" RENAME TO "StrategicKPI_keyStrategicActionId_parentStrategicKpiId_titl_key";
