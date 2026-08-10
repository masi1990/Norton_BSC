import { KpiAggregationMode, ScorecardStatus } from "#prisma";
import { reconcileAllFinancialSsotLines } from "./financialMonthsSync.js";
import { prisma } from "./prisma.js";
import { repairStandardsSsotDrift } from "./scorecardReconciliation.js";
import { withGlobalPerformanceSyncLock } from "./scorecardLock.js";
import { syncDepartmentLineScorecardsFromStandardsRegister } from "./standardsSync.js";
import {
  recalculateModeratedScorecardRow,
  recalculateScorecardRow,
  scorecardToModeratedMonths,
  scorecardToMonths,
  syncSharedOutcomeMonthsToCoAssignees
} from "./sharedKpiPerformance.js";

export type GlobalPerformanceSyncResult = {
  fiscalYearId: string;
  syncedAt: string;
  financialLinesSynced: number;
  sharedOutcomeLinesSynced: number;
  standardsLinesRepaired: number;
  scorecardsRecalculated: number;
  moderatedRecalculated: number;
  syncedScorecardIds: string[];
};

function moderatedMonthsPopulated(row: {
  moderatedMonth1?: number | null;
  moderatedMonth2?: number | null;
  moderatedMonth3?: number | null;
  moderatedMonth4?: number | null;
  moderatedMonth5?: number | null;
  moderatedMonth6?: number | null;
  moderatedMonth7?: number | null;
  moderatedMonth8?: number | null;
  moderatedMonth9?: number | null;
  moderatedMonth10?: number | null;
  moderatedMonth11?: number | null;
  moderatedMonth12?: number | null;
}): boolean {
  const fields = [
    row.moderatedMonth1,
    row.moderatedMonth2,
    row.moderatedMonth3,
    row.moderatedMonth4,
    row.moderatedMonth5,
    row.moderatedMonth6,
    row.moderatedMonth7,
    row.moderatedMonth8,
    row.moderatedMonth9,
    row.moderatedMonth10,
    row.moderatedMonth11,
    row.moderatedMonth12
  ];
  return fields.some((value) => Number(value ?? 0) !== 0);
}

/** Copy process-owner months to co-assignees on SharedOutcome lines (non-financial SSOT). */
export async function syncSharedOutcomeLineScorecards(input: {
  departmentKpiId: string;
  fiscalYearId: string;
  measure: import("#prisma").Measure;
}): Promise<string[]> {
  const owner = await prisma.individualKPICascaded.findFirst({
    where: {
      departmentKpiId: input.departmentKpiId,
      fiscalYearId: input.fiscalYearId,
      isActive: true,
      isProcessOwner: true
    },
    include: { scorecards: true }
  });
  const ownerScorecard = owner?.scorecards[0];
  if (!ownerScorecard || ownerScorecard.status === ScorecardStatus.Locked) {
    return [];
  }
  return syncSharedOutcomeMonthsToCoAssignees({
    departmentKpiId: input.departmentKpiId,
    fiscalYearId: input.fiscalYearId,
    months: scorecardToMonths(ownerScorecard),
    measure: input.measure,
    sourceScorecardId: ownerScorecard.id
  });
}

/** Recalculate derived quarter/cumulative fields for scorecards whose months are already correct. */
export async function recalculateAllScorecardMetrics(
  fiscalYearId: string
): Promise<{ self: number; moderated: number; scorecardIds: string[] }> {
  const scorecards = await prisma.individualScorecardSelfAssessment.findMany({
    where: {
      individualKpi: { fiscalYearId, isActive: true },
      status: { not: ScorecardStatus.Locked }
    },
    include: {
      individualKpi: {
        include: {
          departmentKpi: {
            include: { corporateKpi: true }
          }
        }
      }
    }
  });

  const scorecardIds: string[] = [];
  let self = 0;
  let moderated = 0;

  for (const row of scorecards) {
    const corp = row.individualKpi.departmentKpi.corporateKpi;
    if (corp.useCanonicalFinancialValues) continue;

    const months = scorecardToMonths(row);
    await recalculateScorecardRow(row.id, months, corp.measure, row.status);
    self += 1;
    scorecardIds.push(row.id);

    if (moderatedMonthsPopulated(row)) {
      const modMonths = scorecardToModeratedMonths(row, { fallbackToSelf: false });
      await recalculateModeratedScorecardRow(row.id, modMonths, corp.measure, row.status);
      moderated += 1;
    }
  }

  return { self, moderated, scorecardIds };
}

/**
 * Full fiscal-year performance sync: financial SSOT bidirectional reconcile,
 * shared-outcome co-assignees, standards register, and derived metric recalculation.
 */
async function runGlobalPerformanceSyncUnlocked(
  fiscalYearId: string
): Promise<GlobalPerformanceSyncResult | null> {
  const fiscalYear = await prisma.fiscalYear.findUnique({ where: { id: fiscalYearId } });
  if (!fiscalYear) return null;

  const syncedScorecardIds = new Set<string>();
  let sharedOutcomeLinesSynced = 0;

  const financialReconcile = await reconcileAllFinancialSsotLines(fiscalYearId);
  financialReconcile.syncedScorecardIds.forEach((id) => syncedScorecardIds.add(id));

  const sharedOutcomeDeptKpis = await prisma.departmentKPICascaded.findMany({
    where: {
      corporateKpi: {
        fiscalYearId,
        useCanonicalFinancialValues: false,
        aggregationMode: KpiAggregationMode.SharedOutcome,
        isStandardsKpi: false
      }
    },
    include: { corporateKpi: { select: { measure: true } } }
  });
  for (const deptKpi of sharedOutcomeDeptKpis) {
    const ids = await syncSharedOutcomeLineScorecards({
      departmentKpiId: deptKpi.id,
      fiscalYearId,
      measure: deptKpi.corporateKpi.measure
    });
    if (ids.length > 0) {
      sharedOutcomeLinesSynced += 1;
      ids.forEach((id) => syncedScorecardIds.add(id));
    }
  }

  const standardsRepair = await repairStandardsSsotDrift({ fiscalYearId });

  const standardsKpis = await prisma.departmentKPICascaded.findMany({
    where: {
      corporateKpi: {
        fiscalYearId,
        isStandardsKpi: true,
        standardsKpiKind: { not: null }
      }
    },
    select: { id: true }
  });
  for (const deptKpi of standardsKpis) {
    const result = await syncDepartmentLineScorecardsFromStandardsRegister(deptKpi.id, fiscalYearId);
    result?.syncedScorecardIds.forEach((id) => syncedScorecardIds.add(id));
  }

  const recalc = await recalculateAllScorecardMetrics(fiscalYearId);
  recalc.scorecardIds.forEach((id) => syncedScorecardIds.add(id));

  standardsRepair.syncedScorecardIds.forEach((id) => syncedScorecardIds.add(id));

  return {
    fiscalYearId,
    syncedAt: new Date().toISOString(),
    financialLinesSynced: financialReconcile.linesReconciled,
    sharedOutcomeLinesSynced,
    standardsLinesRepaired: standardsRepair.repairedLines,
    scorecardsRecalculated: recalc.self,
    moderatedRecalculated: recalc.moderated,
    syncedScorecardIds: [...syncedScorecardIds]
  };
}

export async function runGlobalPerformanceSync(
  fiscalYearId: string
): Promise<GlobalPerformanceSyncResult | null> {
  return withGlobalPerformanceSyncLock(fiscalYearId, () => runGlobalPerformanceSyncUnlocked(fiscalYearId));
}

// Re-export for callers that synced scorecards after canonical save.
export {
  mirrorOfficialMonthsToFinancialSsot,
  pushFinancialMonthsToLineScorecards,
  reconcileAllFinancialSsotLines,
  reconcileFinancialSsotLine
} from "./financialMonthsSync.js";
