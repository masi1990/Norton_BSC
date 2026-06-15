-- CreateTable
CREATE TABLE "Goal" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "strategicPeriodId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Goal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StrategicObjective" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "goalId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StrategicObjective_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StrategicOutcome" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "strategicObjectiveId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StrategicOutcome_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "KeyStrategicAction" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "strategicOutcomeId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KeyStrategicAction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StrategicKPI" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "keyStrategicActionId" TEXT NOT NULL,
    "fiscalYearId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StrategicKPI_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Goal_strategicPeriodId_title_key" ON "Goal"("strategicPeriodId", "title");

-- CreateIndex
CREATE UNIQUE INDEX "StrategicObjective_goalId_title_key" ON "StrategicObjective"("goalId", "title");

-- CreateIndex
CREATE UNIQUE INDEX "StrategicOutcome_strategicObjectiveId_title_key" ON "StrategicOutcome"("strategicObjectiveId", "title");

-- CreateIndex
CREATE UNIQUE INDEX "KeyStrategicAction_strategicOutcomeId_title_key" ON "KeyStrategicAction"("strategicOutcomeId", "title");

-- CreateIndex
CREATE UNIQUE INDEX "StrategicKPI_keyStrategicActionId_title_key" ON "StrategicKPI"("keyStrategicActionId", "title");

-- AddForeignKey
ALTER TABLE "Goal" ADD CONSTRAINT "Goal_strategicPeriodId_fkey" FOREIGN KEY ("strategicPeriodId") REFERENCES "StrategicPeriod"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategicObjective" ADD CONSTRAINT "StrategicObjective_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "Goal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategicOutcome" ADD CONSTRAINT "StrategicOutcome_strategicObjectiveId_fkey" FOREIGN KEY ("strategicObjectiveId") REFERENCES "StrategicObjective"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KeyStrategicAction" ADD CONSTRAINT "KeyStrategicAction_strategicOutcomeId_fkey" FOREIGN KEY ("strategicOutcomeId") REFERENCES "StrategicOutcome"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategicKPI" ADD CONSTRAINT "StrategicKPI_keyStrategicActionId_fkey" FOREIGN KEY ("keyStrategicActionId") REFERENCES "KeyStrategicAction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StrategicKPI" ADD CONSTRAINT "StrategicKPI_fiscalYearId_fkey" FOREIGN KEY ("fiscalYearId") REFERENCES "FiscalYear"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
