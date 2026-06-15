-- CreateEnum
CREATE TYPE "BalancedScorecardPerspective" AS ENUM (
  'Financial',
  'Customer',
  'InternalProcess',
  'LearningAndGrowth'
);

-- AlterTable
ALTER TABLE "CorporateKPI"
ADD COLUMN "perspective" "BalancedScorecardPerspective" NOT NULL DEFAULT 'Financial';

-- AlterTable
ALTER TABLE "Department"
ADD COLUMN "parentDepartmentId" TEXT;

-- CreateIndex
CREATE INDEX "Department_parentDepartmentId_idx" ON "Department"("parentDepartmentId");

-- AddForeignKey
ALTER TABLE "Department"
ADD CONSTRAINT "Department_parentDepartmentId_fkey" FOREIGN KEY ("parentDepartmentId") REFERENCES "Department"("id") ON DELETE SET NULL ON UPDATE CASCADE;
