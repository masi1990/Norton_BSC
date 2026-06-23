-- Migration C: Technical Committee + standards SSOT register

-- CreateEnum
CREATE TYPE "StandardsStage" AS ENUM ('Preliminary', 'Proposal', 'Preparatory', 'Committee', 'Enquiry', 'Ballot', 'Approval', 'PublishedStandard');
CREATE TYPE "StandardsKpiKind" AS ENUM ('SectorDeliverables', 'PipelineStatus');
CREATE TYPE "StandardsStudyStatus" AS ENUM ('UnderStudy', 'InStudy');
CREATE TYPE "FundingPartner" AS ENUM ('PTB', 'UNIDO', 'AfDB', 'SAF', 'Internal', 'Other');

-- CreateTable
CREATE TABLE "TechnicalCommittee" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "tcManagerUserId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TechnicalCommittee_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StandardsProjectProgress" (
    "id" TEXT NOT NULL,
    "projectRef" TEXT NOT NULL,
    "fiscalYearId" TEXT NOT NULL,
    "departmentKpiId" TEXT NOT NULL,
    "technicalCommitteeId" TEXT,
    "sectorId" TEXT,
    "fundingPartner" "FundingPartner",
    "documentType" TEXT NOT NULL,
    "studyStatus" "StandardsStudyStatus",
    "proceduralStage" "StandardsStage" NOT NULL,
    "title" TEXT,
    "publishedAt" TIMESTAMP(3),
    "enteredByUserId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StandardsProjectProgress_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "StandardsStageEvent" (
    "id" TEXT NOT NULL,
    "progressId" TEXT NOT NULL,
    "fromStage" "StandardsStage",
    "toStage" "StandardsStage" NOT NULL,
    "changedByUserId" TEXT NOT NULL,
    "changedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,

    CONSTRAINT "StandardsStageEvent_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "CorporateKPI" ADD COLUMN "isStandardsKpi" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "CorporateKPI" ADD COLUMN "standardsKpiKind" "StandardsKpiKind";
ALTER TABLE "CorporateKPI" ADD COLUMN "technicalCommitteeId" TEXT;
ALTER TABLE "CorporateKPI" ADD COLUMN "parentCorporateKpiId" TEXT;
ALTER TABLE "CorporateKPI" ADD COLUMN "programmeScope" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "TechnicalCommittee_code_key" ON "TechnicalCommittee"("code");
CREATE UNIQUE INDEX "StandardsProjectProgress_departmentKpiId_projectRef_fiscalYearId_key" ON "StandardsProjectProgress"("departmentKpiId", "projectRef", "fiscalYearId");
CREATE INDEX "StandardsProjectProgress_departmentKpiId_fiscalYearId_proceduralStage_idx" ON "StandardsProjectProgress"("departmentKpiId", "fiscalYearId", "proceduralStage");
CREATE INDEX "StandardsStageEvent_progressId_idx" ON "StandardsStageEvent"("progressId");

-- AddForeignKey
ALTER TABLE "CorporateKPI" ADD CONSTRAINT "CorporateKPI_technicalCommitteeId_fkey" FOREIGN KEY ("technicalCommitteeId") REFERENCES "TechnicalCommittee"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "CorporateKPI" ADD CONSTRAINT "CorporateKPI_parentCorporateKpiId_fkey" FOREIGN KEY ("parentCorporateKpiId") REFERENCES "CorporateKPI"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TechnicalCommittee" ADD CONSTRAINT "TechnicalCommittee_tcManagerUserId_fkey" FOREIGN KEY ("tcManagerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "StandardsProjectProgress" ADD CONSTRAINT "StandardsProjectProgress_fiscalYearId_fkey" FOREIGN KEY ("fiscalYearId") REFERENCES "FiscalYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StandardsProjectProgress" ADD CONSTRAINT "StandardsProjectProgress_departmentKpiId_fkey" FOREIGN KEY ("departmentKpiId") REFERENCES "DepartmentKPICascaded"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StandardsProjectProgress" ADD CONSTRAINT "StandardsProjectProgress_technicalCommitteeId_fkey" FOREIGN KEY ("technicalCommitteeId") REFERENCES "TechnicalCommittee"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "StandardsProjectProgress" ADD CONSTRAINT "StandardsProjectProgress_enteredByUserId_fkey" FOREIGN KEY ("enteredByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "StandardsStageEvent" ADD CONSTRAINT "StandardsStageEvent_progressId_fkey" FOREIGN KEY ("progressId") REFERENCES "StandardsProjectProgress"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StandardsStageEvent" ADD CONSTRAINT "StandardsStageEvent_changedByUserId_fkey" FOREIGN KEY ("changedByUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
