CREATE TYPE "Measure" AS ENUM ('Percentage', 'Number', 'Currency');
CREATE TYPE "ScorecardStatus" AS ENUM ('Draft', 'Submitted', 'Moderated', 'Approved', 'Locked');

CREATE TABLE "Role" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    CONSTRAINT "Role_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "roleId" TEXT NOT NULL,
    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "Department" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    CONSTRAINT "Department_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "FiscalYear" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    CONSTRAINT "FiscalYear_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CorporateKPI" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "strategicObjective" TEXT NOT NULL,
    "specificObjective" TEXT NOT NULL,
    "measure" "Measure" NOT NULL,
    "targetOutput" DOUBLE PRECISION NOT NULL,
    "weight" DOUBLE PRECISION NOT NULL,
    "fiscalYearId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CorporateKPI_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "DepartmentKPICascaded" (
    "id" TEXT NOT NULL,
    "corporateKpiId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "targetOutput" DOUBLE PRECISION NOT NULL,
    "weight" DOUBLE PRECISION NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DepartmentKPICascaded_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "IndividualKPICascaded" (
    "id" TEXT NOT NULL,
    "departmentKpiId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fiscalYearId" TEXT NOT NULL,
    "targetOutput" DOUBLE PRECISION NOT NULL,
    "weight" DOUBLE PRECISION NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "IndividualKPICascaded_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "IndividualScorecardSelfAssessment" (
    "id" TEXT NOT NULL,
    "individualKpiId" TEXT NOT NULL,
    "targetOutput" DOUBLE PRECISION NOT NULL,
    "weight" DOUBLE PRECISION NOT NULL,
    "status" "ScorecardStatus" NOT NULL DEFAULT 'Draft',
    "narrative" TEXT,
    "month1" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "month2" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "month3" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "month4" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "month5" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "month6" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "month7" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "month8" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "month9" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "month10" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "month11" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "month12" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "q1Total" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "q2Total" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "q3Total" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "q4Total" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "q1Achieve" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "q2Achieve" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "q3Achieve" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "q4Achieve" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "q1Weighted" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "q2Weighted" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "q3Weighted" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "q4Weighted" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cumulativeTotal" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cumulativeAchieve" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "cumulativeWeighted" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "IndividualScorecardSelfAssessment_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorId" TEXT,
    "actorRole" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "beforeJson" TEXT,
    "afterJson" TEXT,
    "source" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Role_name_key" ON "Role"("name");
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "Department_name_key" ON "Department"("name");
CREATE UNIQUE INDEX "FiscalYear_year_key" ON "FiscalYear"("year");
CREATE UNIQUE INDEX "DepartmentKPICascaded_corporateKpiId_departmentId_key" ON "DepartmentKPICascaded"("corporateKpiId", "departmentId");
CREATE UNIQUE INDEX "IndividualKPICascaded_departmentKpiId_userId_fiscalYearId_key" ON "IndividualKPICascaded"("departmentKpiId", "userId", "fiscalYearId");
CREATE UNIQUE INDEX "IndividualScorecardSelfAssessment_individualKpiId_key" ON "IndividualScorecardSelfAssessment"("individualKpiId");

ALTER TABLE "User"
ADD CONSTRAINT "User_roleId_fkey" FOREIGN KEY ("roleId") REFERENCES "Role"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CorporateKPI"
ADD CONSTRAINT "CorporateKPI_fiscalYearId_fkey" FOREIGN KEY ("fiscalYearId") REFERENCES "FiscalYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DepartmentKPICascaded"
ADD CONSTRAINT "DepartmentKPICascaded_corporateKpiId_fkey" FOREIGN KEY ("corporateKpiId") REFERENCES "CorporateKPI"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "DepartmentKPICascaded"
ADD CONSTRAINT "DepartmentKPICascaded_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "IndividualKPICascaded"
ADD CONSTRAINT "IndividualKPICascaded_departmentKpiId_fkey" FOREIGN KEY ("departmentKpiId") REFERENCES "DepartmentKPICascaded"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "IndividualKPICascaded"
ADD CONSTRAINT "IndividualKPICascaded_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "IndividualKPICascaded"
ADD CONSTRAINT "IndividualKPICascaded_fiscalYearId_fkey" FOREIGN KEY ("fiscalYearId") REFERENCES "FiscalYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "IndividualScorecardSelfAssessment"
ADD CONSTRAINT "IndividualScorecardSelfAssessment_individualKpiId_fkey" FOREIGN KEY ("individualKpiId") REFERENCES "IndividualKPICascaded"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
