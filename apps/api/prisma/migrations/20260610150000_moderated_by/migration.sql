-- AlterTable
ALTER TABLE "IndividualScorecardSelfAssessment" ADD COLUMN "moderatedById" TEXT;
ALTER TABLE "IndividualScorecardSelfAssessment" ADD COLUMN "moderatedAt" TIMESTAMP(3);

-- AddForeignKey
ALTER TABLE "IndividualScorecardSelfAssessment" ADD CONSTRAINT "IndividualScorecardSelfAssessment_moderatedById_fkey" FOREIGN KEY ("moderatedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
