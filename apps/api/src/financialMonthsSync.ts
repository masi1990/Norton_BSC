import { ScorecardStatus, type Measure, type Prisma } from "#prisma";
import {
  loadCanonicalFinancialMonths,
  upsertCanonicalFinancialValues
} from "./financialKpi.js";
import { prisma } from "./prisma.js";
import { lockDepartmentKpiLineForUpdate } from "./scorecardLock.js";
import {
  monthsHaveEntries,
  recalculateModeratedScorecardRow,
  recalculateScorecardRow,
  scorecardToModeratedMonths,
  scorecardToMonths
} from "./sharedKpiPerformance.js";

type SyncClient = Pick<
  Prisma.TransactionClient,
  | "individualScorecardSelfAssessment"
  | "individualKPICascaded"
  | "departmentKPICascaded"
  | "corporateKPI"
  | "corporateKpiInitiative"
  | "financialKPIValue"
  | "$queryRaw"
>;

function monthsEqual(a: number[], b: number[], epsilon = 0.0001): boolean {
  if (a.length !== b.length) return false;
  return a.every((value, index) => Math.abs(value - (b[index] ?? 0)) < epsilon);
}

function monthsToFinancialValueRows(months: number[]): Array<{ month: number; value: number }> {
  return months.map((value, index) => ({ month: index + 1, value }));
}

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

/** Write official months to FinancialKPIValue and every assignee scorecard on matching department lines. */
export async function mirrorOfficialMonthsToFinancialSsot(input: {
  corporateKpiId: string;
  corporateKpiInitiativeId?: string | null;
  fiscalYearId: string;
  months: number[];
  measure: Measure;
  client?: SyncClient;
}): Promise<{ syncedScorecardIds: string[]; departmentLinesSynced: number }> {
  const db = input.client ?? prisma;

  await upsertCanonicalFinancialValues({
    corporateKpiId: input.corporateKpiId,
    corporateKpiInitiativeId: input.corporateKpiInitiativeId ?? null,
    values: monthsToFinancialValueRows(input.months),
    client: db
  });

  const departmentKpis = await db.departmentKPICascaded.findMany({
    where: {
      corporateKpiId: input.corporateKpiId,
      ...(input.corporateKpiInitiativeId != null
        ? { corporateKpiInitiativeId: input.corporateKpiInitiativeId }
        : {})
    },
    select: { id: true }
  });

  const syncedScorecardIds: string[] = [];
  for (const deptKpi of departmentKpis) {
    const ids = await pushFinancialMonthsToLineScorecards({
      departmentKpiId: deptKpi.id,
      fiscalYearId: input.fiscalYearId,
      months: input.months,
      measure: input.measure,
      client: db
    });
    syncedScorecardIds.push(...ids);
  }

  return { syncedScorecardIds, departmentLinesSynced: departmentKpis.length };
}

/** Push one month series to every assignee scorecard on a department KPI line. */
export async function pushFinancialMonthsToLineScorecards(input: {
  departmentKpiId: string;
  fiscalYearId: string;
  months: number[];
  measure: Measure;
  client?: SyncClient;
}): Promise<string[]> {
  const db = input.client ?? prisma;
  await lockDepartmentKpiLineForUpdate(db, input.departmentKpiId);
  const assignments = await db.individualKPICascaded.findMany({
    where: {
      departmentKpiId: input.departmentKpiId,
      fiscalYearId: input.fiscalYearId,
      isActive: true
    },
    include: { scorecards: true }
  });

  const synced: string[] = [];
  for (const assignment of assignments) {
    const scorecard = assignment.scorecards[0];
    if (!scorecard || scorecard.status === ScorecardStatus.Locked) continue;
    const updated = await recalculateScorecardRow(
      scorecard.id,
      input.months,
      input.measure,
      scorecard.status,
      { client: db }
    );
    synced.push(updated.id);
    if (moderatedMonthsPopulated(scorecard)) {
      const modMonths = scorecardToModeratedMonths(updated, { fallbackToSelf: false });
      const modUpdated = await recalculateModeratedScorecardRow(
        updated.id,
        modMonths.some((v) => v !== 0) ? modMonths : input.months,
        input.measure,
        updated.status,
        { client: db }
      );
      synced.push(modUpdated.id);
    }
  }
  return synced;
}

async function processOwnerScorecardMonths(
  departmentKpiId: string,
  fiscalYearId: string,
  client?: SyncClient
): Promise<number[] | null> {
  const db = client ?? prisma;
  const owner = await db.individualKPICascaded.findFirst({
    where: {
      departmentKpiId,
      fiscalYearId,
      isActive: true,
      isProcessOwner: true
    },
    include: { scorecards: true }
  });
  const scorecard = owner?.scorecards[0];
  if (!scorecard) return null;
  return scorecardToMonths(scorecard);
}

/**
 * Pick authoritative months: canonical SSOT when populated, otherwise process-owner scorecard.
 * Then mirror to both stores so canonical and scorecards always match.
 */
export async function reconcileFinancialSsotLine(input: {
  corporateKpiId: string;
  corporateKpiInitiativeId?: string | null;
  fiscalYearId: string;
  departmentKpiId: string;
  measure: Measure;
  client?: SyncClient;
}): Promise<{ reconciled: boolean; syncedScorecardIds: string[] }> {
  const execute = async (db: SyncClient): Promise<{ reconciled: boolean; syncedScorecardIds: string[] }> => {
  await lockDepartmentKpiLineForUpdate(db, input.departmentKpiId);
  const canonical = await loadCanonicalFinancialMonths({
    corporateKpiId: input.corporateKpiId,
    corporateKpiInitiativeId: input.corporateKpiInitiativeId ?? null,
    client: db
  });
  const scorecardMonths = await processOwnerScorecardMonths(input.departmentKpiId, input.fiscalYearId, db);

  let authoritative: number[] | null = null;
  if (monthsHaveEntries(canonical)) {
    authoritative = canonical;
  } else if (scorecardMonths && monthsHaveEntries(scorecardMonths)) {
    authoritative = scorecardMonths;
  }

  if (!authoritative) {
    return { reconciled: false, syncedScorecardIds: [] };
  }

  const alreadyAligned =
    monthsEqual(canonical, authoritative) &&
    (scorecardMonths == null || monthsEqual(scorecardMonths, authoritative));

  const assignments = await db.individualKPICascaded.findMany({
    where: {
      departmentKpiId: input.departmentKpiId,
      fiscalYearId: input.fiscalYearId,
      isActive: true
    },
    include: { scorecards: true }
  });
  const allScorecardsMatch = assignments.every((assignment) => {
    const scorecard = assignment.scorecards[0];
    if (!scorecard) return true;
    return monthsEqual(scorecardToMonths(scorecard), authoritative!);
  });

  if (alreadyAligned && allScorecardsMatch) {
    return { reconciled: false, syncedScorecardIds: [] };
  }

  const result = await mirrorOfficialMonthsToFinancialSsot({
    corporateKpiId: input.corporateKpiId,
    corporateKpiInitiativeId: input.corporateKpiInitiativeId,
    fiscalYearId: input.fiscalYearId,
    months: authoritative,
    measure: input.measure,
    client: db
  });
  return { reconciled: true, syncedScorecardIds: result.syncedScorecardIds };
  };

  if (input.client) {
    return execute(input.client);
  }
  return prisma.$transaction((tx) => execute(tx));
}

/** Reconcile every financial SSOT department line in a fiscal year. */
export async function reconcileAllFinancialSsotLines(
  fiscalYearId: string
): Promise<{ linesReconciled: number; syncedScorecardIds: string[] }> {
  const departmentKpis = await prisma.departmentKPICascaded.findMany({
    where: {
      corporateKpi: { fiscalYearId, useCanonicalFinancialValues: true }
    },
    include: { corporateKpi: { select: { id: true, measure: true } } }
  });

  const syncedScorecardIds: string[] = [];
  let linesReconciled = 0;
  for (const deptKpi of departmentKpis) {
    const result = await reconcileFinancialSsotLine({
      corporateKpiId: deptKpi.corporateKpi.id,
      corporateKpiInitiativeId: deptKpi.corporateKpiInitiativeId,
      fiscalYearId,
      departmentKpiId: deptKpi.id,
      measure: deptKpi.corporateKpi.measure
    });
    if (result.reconciled) linesReconciled += 1;
    syncedScorecardIds.push(...result.syncedScorecardIds);
  }
  return { linesReconciled, syncedScorecardIds };
}
