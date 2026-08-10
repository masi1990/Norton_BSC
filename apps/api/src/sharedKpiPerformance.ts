import { KpiAggregationMode, Measure, ScorecardStatus, type IndividualScorecardSelfAssessment, type Prisma } from "#prisma";
import { prisma } from "./prisma.js";
import { resolveLineSupervisorUserId } from "./kpiResponsibility.js";
import {
  loadCanonicalFinancialMonths,
  loadCanonicalFinancialMonthsForCorporateKpi
} from "./financialKpi.js";
import {
  calculateScorecard,
  cumulativeTotalThroughQuarter,
  deriveCumulativeKri,
  deriveQuarterKri,
  QUARTER_KRI_SHARES,
  type KriStatus
} from "./calculation.js";

const MONTH_FIELDS = [
  "month1", "month2", "month3", "month4", "month5", "month6",
  "month7", "month8", "month9", "month10", "month11", "month12"
] as const;

const MODERATED_MONTH_FIELDS = [
  "moderatedMonth1", "moderatedMonth2", "moderatedMonth3", "moderatedMonth4", "moderatedMonth5", "moderatedMonth6",
  "moderatedMonth7", "moderatedMonth8", "moderatedMonth9", "moderatedMonth10", "moderatedMonth11", "moderatedMonth12"
] as const;

export type MonthField = (typeof MONTH_FIELDS)[number];
export type ModeratedMonthField = (typeof MODERATED_MONTH_FIELDS)[number];

export class ScorecardVersionConflictError extends Error {
  readonly code = "VERSION_CONFLICT" as const;

  constructor() {
    super("This scorecard was updated elsewhere. Reload to see the latest values.");
    this.name = "ScorecardVersionConflictError";
  }
}

export class ScorecardLockedError extends Error {
  readonly code = "SCORECARD_LOCKED" as const;

  constructor() {
    super("Locked scorecards cannot be edited");
    this.name = "ScorecardLockedError";
  }
}

const isPrismaRecordNotFound = (error: unknown): boolean =>
  error instanceof Error &&
  "code" in error &&
  (error as { code?: string }).code === "P2025";

export const scorecardToMonths = (sc: IndividualScorecardSelfAssessment): number[] =>
  MONTH_FIELDS.map((key) => Number(sc[key] ?? 0));

export const monthsHaveEntries = (months: number[]): boolean => months.some((value) => value !== 0);

/** Effective moderated months — optionally falls back to self-evaluated values for moderators. */
export const scorecardToModeratedMonths = (
  sc: IndividualScorecardSelfAssessment,
  options?: { fallbackToSelf?: boolean }
): number[] => {
  const moderated = MODERATED_MONTH_FIELDS.map((key) => Number(sc[key] ?? 0));
  const hasModeratedValues = moderated.some((value) => value !== 0);
  if (hasModeratedValues || ["Moderated", "Approved", "Locked"].includes(sc.status)) {
    return moderated;
  }
  if (options?.fallbackToSelf === false) {
    return moderated;
  }
  return scorecardToMonths(sc);
};

export const effectiveModeratedWeight = (sc: IndividualScorecardSelfAssessment): number =>
  sc.moderatedWeight > 0 ? sc.moderatedWeight : sc.weight;

export const monthsToUpdateData = (months: number[]): Record<MonthField, number> =>
  Object.fromEntries(MONTH_FIELDS.map((key, idx) => [key, months[idx] ?? 0])) as Record<MonthField, number>;

export const moderatedMonthsToUpdateData = (months: number[]): Record<ModeratedMonthField, number> =>
  Object.fromEntries(MODERATED_MONTH_FIELDS.map((key, idx) => [key, months[idx] ?? 0])) as Record<
    ModeratedMonthField,
    number
  >;

const avgNonZero = (values: number[]): number => {
  const nonZero = values.filter((v) => v !== 0);
  if (nonZero.length === 0) return 0;
  return nonZero.reduce((a, b) => a + b, 0) / nonZero.length;
};

/** Roll up monthly values across assignees for IndependentWeighted manager/CEO views. */
export const averageAssigneeMonthSeries = (series: number[][], measure: Measure): number[] => {
  if (series.length === 0) return Array(12).fill(0);
  if (series.length === 1) return [...series[0]];
  return Array.from({ length: 12 }, (_, idx) => {
    const values = series.map((s) => s[idx] ?? 0);
    if (measure === Measure.Number) {
      return values.reduce((a, b) => a + b, 0);
    }
    if (measure === Measure.Percentage) {
      return avgNonZero(values);
    }
    return avgNonZero(values);
  });
};

/** Combine month series from multiple KPI lines (initiatives) into a parent total. */
export const combineMonthSeries = (series: number[][], measure: Measure): number[] => {
  if (series.length === 0) return Array(12).fill(0);
  if (series.length === 1) return [...series[0]];
  return Array.from({ length: 12 }, (_, idx) => {
    const values = series.map((s) => s[idx] ?? 0);
    if (measure === Measure.Percentage) {
      return avgNonZero(values);
    }
    return values.reduce((a, b) => a + b, 0);
  });
};

export type PerformanceSignal = "self" | "moderated";

/** Default signal for department/corporate official Check/Act roll-up. */
export const OFFICIAL_PERFORMANCE_SIGNAL: PerformanceSignal = "moderated";

export type RollupCorpKpiContext = {
  aggregationMode: KpiAggregationMode;
  measure: Measure;
  targetOutput: number;
  useCanonicalFinancialValues?: boolean;
  corporateKpiId?: string;
  corporateKpiInitiativeId?: string | null;
};

export type RollupSource = "canonical" | "processOwner" | "decomposed" | "weighted" | "averaged";

export type DepartmentKpiRollupResult = {
  months: number[];
  pendingProcessOwner?: boolean;
  rollupSource?: RollupSource;
};

export const isSharedOutcomeLine = (corp: {
  aggregationMode?: KpiAggregationMode;
  useCanonicalFinancialValues?: boolean;
}): boolean =>
  corp.useCanonicalFinancialValues === true ||
  corp.aggregationMode === KpiAggregationMode.SharedOutcome;

export type LineMonthEntryContext = {
  lineOwnerUserId: string | null;
  tcManagerUserId?: string | null;
  teamSize: number;
};

export function resolveLineOwnerUserId(
  corp: { ownerUserId?: string | null },
  initiative?: { ownerUserId?: string | null } | null
): string | null {
  return initiative?.ownerUserId ?? corp.ownerUserId ?? null;
}

/** Whether monthly self-entry is read-only for this assignment (assignees on owner-led lines, etc.). */
export function assigneeMonthsReadOnly(
  corp: {
    useCanonicalFinancialValues?: boolean;
    aggregationMode?: KpiAggregationMode;
    isStandardsKpi?: boolean;
  },
  assignment: { isProcessOwner: boolean; userId: string },
  line: LineMonthEntryContext
): boolean {
  if (corp.aggregationMode === KpiAggregationMode.IndependentWeighted) return false;
  if (corp.useCanonicalFinancialValues && !assignment.isProcessOwner) return true;
  if (corp.isStandardsKpi) {
    if (assignment.isProcessOwner) return false;
    if (line.lineOwnerUserId && assignment.userId === line.lineOwnerUserId) return false;
    if (line.tcManagerUserId && assignment.userId === line.tcManagerUserId) return false;
    return true;
  }
  if (corp.aggregationMode === KpiAggregationMode.SharedOutcome && !assignment.isProcessOwner) {
    return true;
  }
  if (line.lineOwnerUserId && line.teamSize > 1 && !assignment.isProcessOwner) {
    if (assignment.userId === line.lineOwnerUserId) return false;
    return true;
  }
  return false;
}

/** Whether month cells on the individual scorecard grid are read-only. */
export function scorecardMonthsReadOnly(
  corp: {
    useCanonicalFinancialValues?: boolean;
    aggregationMode?: KpiAggregationMode;
    isStandardsKpi?: boolean;
  },
  assignment: { isProcessOwner: boolean; userId: string },
  line: LineMonthEntryContext
): boolean {
  return assigneeMonthsReadOnly(corp, assignment, line);
}

/** Copy official months from the process owner to co-assignees after owner saves. */
export function shouldSyncMonthsToCoAssignees(
  corp: {
    useCanonicalFinancialValues?: boolean;
    aggregationMode?: KpiAggregationMode;
  },
  assignment: { isProcessOwner: boolean; userId: string },
  line: LineMonthEntryContext
): boolean {
  if (corp.aggregationMode === KpiAggregationMode.IndependentWeighted) return false;
  const officialWriter =
    assignment.isProcessOwner ||
    (line.lineOwnerUserId != null && assignment.userId === line.lineOwnerUserId) ||
    (line.tcManagerUserId != null && assignment.userId === line.tcManagerUserId);
  if (!officialWriter) return false;
  if (corp.aggregationMode === KpiAggregationMode.SharedOutcome) return true;
  if (line.lineOwnerUserId && line.teamSize > 1) return true;
  return false;
}

export const scorecardToMonthsForRollup = (
  sc: IndividualScorecardSelfAssessment,
  signal: PerformanceSignal
): number[] =>
  signal === "moderated"
    ? scorecardToModeratedMonths(sc, { fallbackToSelf: true })
    : scorecardToMonths(sc);

export const validateTargetPartition = (
  assigneeTargets: number[],
  parentTarget: number,
  tolerance = 0.02
): { ok: boolean; sum: number } => {
  const sum = assigneeTargets.reduce((total, value) => total + value, 0);
  if (parentTarget <= 0) {
    return { ok: sum <= tolerance, sum };
  }
  return { ok: Math.abs(sum - parentTarget) / parentTarget <= tolerance, sum };
};

export type AchievementTargetContext = {
  aggregationMode: KpiAggregationMode;
  departmentKpiTarget: number;
  assignmentTarget: number;
  hasInitiative: boolean;
};

/**
 * Achievement % and KRI use the initiative (department line) target for DecomposedSum KPIs
 * with initiatives — moderation is per initiative, not per assignee partition.
 * Standalone KPIs (no initiative) use the assignment target.
 */
export const resolveAchievementTargetOutput = (ctx: AchievementTargetContext): number => {
  if (ctx.aggregationMode === KpiAggregationMode.DecomposedSum && ctx.hasInitiative) {
    return ctx.departmentKpiTarget;
  }
  return ctx.assignmentTarget;
};

export const achievementTargetFromAssignment = (input: {
  aggregationMode: KpiAggregationMode;
  departmentKpiTarget: number;
  assignmentTarget: number;
  corporateKpiInitiativeId?: string | null;
}): number =>
  resolveAchievementTargetOutput({
    aggregationMode: input.aggregationMode,
    departmentKpiTarget: input.departmentKpiTarget,
    assignmentTarget: input.assignmentTarget,
    hasInitiative: input.corporateKpiInitiativeId != null
  });

const normalizeFinancialMonths = (rows: Array<{ month: number; value: number }>): number[] => {
  const monthMap = new Map<number, number>();
  for (const row of rows) {
    monthMap.set(row.month, row.value);
  }
  return Array.from({ length: 12 }, (_unused, idx) => monthMap.get(idx + 1) ?? 0);
};

const achievementPercentForMonth = (
  monthValue: number,
  targetOutput: number,
  measure: Measure
): number => {
  if (targetOutput <= 0) return 0;
  if (measure === Measure.Percentage) return monthValue;
  return (monthValue / targetOutput) * 100;
};

/** Weighted average of assignee achievement % mapped back to parent target months. */
export const weightedAchievementMonths = (
  series: Array<{ months: number[]; weight: number; targetOutput: number }>,
  measure: Measure,
  parentTarget: number
): number[] => {
  if (series.length === 0) return Array(12).fill(0);
  return Array.from({ length: 12 }, (_, idx) => {
    let weightedAchieve = 0;
    let totalWeight = 0;
    for (const row of series) {
      const achieve = achievementPercentForMonth(row.months[idx] ?? 0, row.targetOutput, measure);
      weightedAchieve += achieve * row.weight;
      totalWeight += row.weight;
    }
    const avgAchieve = totalWeight > 0 ? weightedAchieve / totalWeight : 0;
    if (measure === Measure.Percentage) return avgAchieve;
    return (avgAchieve / 100) * parentTarget;
  });
};

type AssignmentRollupRow = {
  months: number[];
  weight: number;
  targetOutput: number;
  isProcessOwner: boolean;
};

const monthsEqual = (a: number[], b: number[]): boolean =>
  a.length === b.length && a.every((value, index) => value === b[index]);

/** Drop assignee rows that mirror the process owner (synced SSOT copies). */
const dedupeSyncedRollupRows = (rows: AssignmentRollupRow[]): AssignmentRollupRow[] => {
  const owners = rows.filter((row) => row.isProcessOwner);
  if (owners.length === 0) return rows;
  const ownerMonths = owners[0]!.months;
  return rows.filter((row) => row.isProcessOwner || !monthsEqual(row.months, ownerMonths));
};

async function loadAssignmentRollupRows(
  departmentKpiId: string,
  fiscalYearId: string,
  signal: PerformanceSignal,
  aggregationMode?: KpiAggregationMode
): Promise<AssignmentRollupRow[]> {
  const supervisorUserId =
    aggregationMode === KpiAggregationMode.IndependentWeighted
      ? null
      : await resolveLineSupervisorUserId(departmentKpiId);
  const assignments = await prisma.individualKPICascaded.findMany({
    where: { departmentKpiId, fiscalYearId, isActive: true },
    include: { scorecards: true }
  });
  return assignments
    .filter((assignment) => assignment.scorecards[0])
    .filter((assignment) => !supervisorUserId || assignment.userId !== supervisorUserId)
    .map((assignment) => {
      const scorecard = assignment.scorecards[0]!;
      return {
        months: scorecardToMonthsForRollup(scorecard, signal),
        weight:
          signal === "moderated"
            ? effectiveModeratedWeight(scorecard) || assignment.weight
            : assignment.weight,
        targetOutput: assignment.targetOutput,
        isProcessOwner: assignment.isProcessOwner
      };
    });
}

export async function rollupDepartmentKpiMonths(
  departmentKpiId: string,
  fiscalYearId: string,
  corp: RollupCorpKpiContext,
  signal: PerformanceSignal = "self"
): Promise<DepartmentKpiRollupResult> {
  if (corp.useCanonicalFinancialValues && corp.corporateKpiId) {
    const months = corp.corporateKpiInitiativeId
      ? await loadCanonicalFinancialMonths({
          corporateKpiId: corp.corporateKpiId,
          corporateKpiInitiativeId: corp.corporateKpiInitiativeId
        })
      : await loadCanonicalFinancialMonthsForCorporateKpi(corp.corporateKpiId);
    if (monthsHaveEntries(months)) {
      return { months, rollupSource: "canonical" };
    }
  }

  const mode =
    corp.useCanonicalFinancialValues && !corp.corporateKpiId
      ? KpiAggregationMode.SharedOutcome
      : corp.aggregationMode;

  const rows = await loadAssignmentRollupRows(departmentKpiId, fiscalYearId, signal, mode);
  if (rows.length === 0) {
    return { months: Array(12).fill(0) };
  }

  if (mode === KpiAggregationMode.SharedOutcome) {
    const owners = rows.filter((row) => row.isProcessOwner);
    if (owners.length === 0) {
      return {
        months: Array(12).fill(0),
        pendingProcessOwner: true,
        rollupSource: "processOwner"
      };
    }
    return { months: [...owners[0]!.months], rollupSource: "processOwner" };
  }

  if (mode === KpiAggregationMode.DecomposedSum) {
    const owners = rows.filter((row) => row.isProcessOwner);
    const nonOwners = rows.filter((row) => !row.isProcessOwner);
    if (
      owners.length > 0 &&
      nonOwners.length > 0 &&
      nonOwners.every((row) => monthsEqual(row.months, owners[0]!.months))
    ) {
      return { months: [...owners[0]!.months], rollupSource: "processOwner" };
    }
    const sumRows = dedupeSyncedRollupRows(rows);
    if (corp.measure === Measure.Percentage) {
      return {
        months: combineMonthSeries(
          sumRows.map((row) => row.months),
          Measure.Percentage
        ),
        rollupSource: "decomposed"
      };
    }
    return {
      months: Array.from({ length: 12 }, (_, idx) =>
        sumRows.reduce((total, row) => total + (row.months[idx] ?? 0), 0)
      ),
      rollupSource: "decomposed"
    };
  }

  if (mode === KpiAggregationMode.IndependentWeighted) {
    return {
      months: averageAssigneeMonthSeries(
        rows.map((row) => row.months),
        corp.measure
      ),
      rollupSource: "averaged"
    };
  }

  const owners = rows.filter((row) => row.isProcessOwner);
  if (owners.length > 0) {
    return { months: [...owners[0]!.months], rollupSource: "processOwner" };
  }

  return {
    months: weightedAchievementMonths(rows, corp.measure, corp.targetOutput),
    rollupSource: "weighted"
  };
}

const validTransitions: Record<ScorecardStatus, ScorecardStatus[]> = {
  Draft: ["Submitted"],
  Submitted: ["Moderated", "Approved"],
  Moderated: ["Approved", "Locked"],
  Approved: ["Locked"],
  Locked: []
};

const assertTransitionAllowed = (
  from: ScorecardStatus,
  to: ScorecardStatus
): { allowed: boolean; reason?: string } => {
  if (from === to) return { allowed: true };
  if (!validTransitions[from].includes(to)) {
    return { allowed: false, reason: `Invalid status transition from ${from} to ${to}` };
  }
  return { allowed: true };
};

export type ComputedScorecardMetrics = {
  q1Total: number;
  q2Total: number;
  q3Total: number;
  q4Total: number;
  q1Achieve: number;
  q2Achieve: number;
  q3Achieve: number;
  q4Achieve: number;
  q1Weighted: number;
  q2Weighted: number;
  q3Weighted: number;
  q4Weighted: number;
  cumulativeTotal: number;
  cumulativeAchieve: number;
  cumulativeWeighted: number;
  kri: {
    q1: KriStatus;
    q2: KriStatus;
    q3: KriStatus;
    q4: KriStatus;
    cumulative: KriStatus;
  };
};

/** Derive quarter/cumulative totals, achievement %, weighted scores, and KRI from month values. */
export const computeScorecardMetrics = (
  months: number[],
  measure: Measure,
  targetOutput: number,
  weight: number
): ComputedScorecardMetrics => {
  const computed = calculateScorecard({
    measure,
    targetOutput,
    weight,
    months,
    allowOverachievement: false
  });
  return {
    q1Total: computed.q1.total,
    q2Total: computed.q2.total,
    q3Total: computed.q3.total,
    q4Total: computed.q4.total,
    q1Achieve: computed.q1.achieve,
    q2Achieve: computed.q2.achieve,
    q3Achieve: computed.q3.achieve,
    q4Achieve: computed.q4.achieve,
    q1Weighted: computed.q1.weighted,
    q2Weighted: computed.q2.weighted,
    q3Weighted: computed.q3.weighted,
    q4Weighted: computed.q4.weighted,
    cumulativeTotal: computed.cumulativeTotal,
    cumulativeAchieve: computed.cumulativeAchieve,
    cumulativeWeighted: computed.cumulativeWeighted,
    kri: {
      q1: deriveQuarterKri(
        cumulativeTotalThroughQuarter(measure, months, 1),
        targetOutput,
        QUARTER_KRI_SHARES[1]
      ),
      q2: deriveQuarterKri(
        cumulativeTotalThroughQuarter(measure, months, 2),
        targetOutput,
        QUARTER_KRI_SHARES[2]
      ),
      q3: deriveQuarterKri(
        cumulativeTotalThroughQuarter(measure, months, 3),
        targetOutput,
        QUARTER_KRI_SHARES[3]
      ),
      q4: deriveQuarterKri(
        cumulativeTotalThroughQuarter(measure, months, 4),
        targetOutput,
        QUARTER_KRI_SHARES[4]
      ),
      cumulative: deriveCumulativeKri(computed.cumulativeTotal, targetOutput)
    }
  };
};

type ScorecardDbClient = Pick<
  typeof prisma,
  "individualScorecardSelfAssessment" | "individualKPICascaded"
>;

/** Recalculate and persist quarter/cumulative fields for one scorecard row. */
export async function recalculateScorecardRow(
  scorecardId: string,
  months: number[],
  measure: Measure,
  currentStatus: ScorecardStatus,
  options?: {
    expectedVersion?: number;
    client?: ScorecardDbClient;
    narrative?: string | null;
  }
): Promise<IndividualScorecardSelfAssessment> {
  const db = options?.client ?? prisma;
  const existing = await db.individualScorecardSelfAssessment.findUnique({
    where: { id: scorecardId },
    include: {
      individualKpi: {
        include: {
          departmentKpi: {
            select: {
              targetOutput: true,
              corporateKpiInitiativeId: true,
              corporateKpi: { select: { aggregationMode: true } }
            }
          }
        }
      }
    }
  });
  if (!existing) {
    throw new Error(`Scorecard not found: ${scorecardId}`);
  }
  if (existing.status === ScorecardStatus.Locked) {
    throw new ScorecardLockedError();
  }
  if (options?.expectedVersion !== undefined && existing.version !== options.expectedVersion) {
    throw new ScorecardVersionConflictError();
  }
  const deptKpi = existing.individualKpi.departmentKpi;
  const achievementTarget = achievementTargetFromAssignment({
    aggregationMode: deptKpi.corporateKpi.aggregationMode,
    departmentKpiTarget: deptKpi.targetOutput,
    assignmentTarget: existing.targetOutput,
    corporateKpiInitiativeId: deptKpi.corporateKpiInitiativeId
  });
  const metrics = computeScorecardMetrics(
    months,
    measure,
    achievementTarget,
    existing.weight
  );
  const { kri: _kri, ...persistedMetrics } = metrics;
  const transition = assertTransitionAllowed(currentStatus, "Submitted");
  const nextStatus = transition.allowed ? "Submitted" : currentStatus;
  const where =
    options?.expectedVersion !== undefined
      ? { id: scorecardId, version: options.expectedVersion }
      : { id: scorecardId };
  try {
    return await db.individualScorecardSelfAssessment.update({
      where,
      data: {
        ...monthsToUpdateData(months),
        ...persistedMetrics,
        status: nextStatus,
        ...(options?.narrative !== undefined ? { narrative: options.narrative } : {}),
        version: { increment: 1 }
      }
    });
  } catch (error) {
    if (options?.expectedVersion !== undefined && isPrismaRecordNotFound(error)) {
      throw new ScorecardVersionConflictError();
    }
    throw error;
  }
}

/**
 * Copy official months from the process owner to all other assignees on a SharedOutcome line.
 * Used when the TC manager / process owner updates monthly performance so co-assignees stay in sync.
 */
export async function syncSharedOutcomeMonthsToCoAssignees(input: {
  departmentKpiId: string;
  fiscalYearId: string;
  months: number[];
  measure: Measure;
  sourceScorecardId: string;
  client?: ScorecardDbClient;
}): Promise<string[]> {
  const db = input.client ?? prisma;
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
    if (!scorecard || scorecard.id === input.sourceScorecardId) continue;
    if (scorecard.status === ScorecardStatus.Locked) continue;
    const updated = await recalculateScorecardRow(
      scorecard.id,
      input.months,
      input.measure,
      scorecard.status,
      { client: db }
    );
    synced.push(updated.id);
  }
  return synced;
}

/** Align one co-assignee row to the current process-owner months (e.g. after cascade). */
export async function alignAssigneeToProcessOwnerMonths(input: {
  departmentKpiId: string;
  fiscalYearId: string;
  assigneeScorecardId: string;
  measure: Measure;
  corp: { aggregationMode?: KpiAggregationMode; useCanonicalFinancialValues?: boolean };
}): Promise<boolean> {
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
  if (!ownerScorecard || ownerScorecard.id === input.assigneeScorecardId) {
    return false;
  }
  const assignee = await prisma.individualScorecardSelfAssessment.findUnique({
    where: { id: input.assigneeScorecardId }
  });
  if (!assignee || assignee.status === ScorecardStatus.Locked) {
    return false;
  }
  await syncSharedOutcomeMonthsToCoAssignees({
    departmentKpiId: input.departmentKpiId,
    fiscalYearId: input.fiscalYearId,
    months: scorecardToMonths(ownerScorecard),
    measure: input.measure,
    sourceScorecardId: ownerScorecard.id
  });
  return true;
}

/** Recalculate and persist moderated quarter/cumulative fields for one scorecard row. */
export async function recalculateModeratedScorecardRow(
  scorecardId: string,
  months: number[],
  measure: Measure,
  currentStatus: ScorecardStatus,
  options?: {
    expectedVersion?: number;
    client?: ScorecardDbClient;
    moderatedWeight?: number;
    moderatedById?: string;
  }
): Promise<IndividualScorecardSelfAssessment> {
  const db = options?.client ?? prisma;
  const existing = await db.individualScorecardSelfAssessment.findUnique({
    where: { id: scorecardId },
    include: {
      individualKpi: {
        include: {
          departmentKpi: {
            select: {
              targetOutput: true,
              corporateKpiInitiativeId: true,
              corporateKpi: { select: { aggregationMode: true } }
            }
          }
        }
      }
    }
  });
  if (!existing) {
    throw new Error(`Scorecard not found: ${scorecardId}`);
  }
  if (existing.status === ScorecardStatus.Locked) {
    throw new ScorecardLockedError();
  }
  if (options?.expectedVersion !== undefined && existing.version !== options.expectedVersion) {
    throw new ScorecardVersionConflictError();
  }
  const deptKpi = existing.individualKpi.departmentKpi;
  const achievementTarget = achievementTargetFromAssignment({
    aggregationMode: deptKpi.corporateKpi.aggregationMode,
    departmentKpiTarget: deptKpi.targetOutput,
    assignmentTarget: existing.targetOutput,
    corporateKpiInitiativeId: deptKpi.corporateKpiInitiativeId
  });
  const effectiveWeight = effectiveModeratedWeight(existing);
  const metrics = computeScorecardMetrics(months, measure, achievementTarget, effectiveWeight);
  const moderatedMetrics = Object.fromEntries(
    [
      ["moderatedQ1Total", metrics.q1Total],
      ["moderatedQ2Total", metrics.q2Total],
      ["moderatedQ3Total", metrics.q3Total],
      ["moderatedQ4Total", metrics.q4Total],
      ["moderatedQ1Achieve", metrics.q1Achieve],
      ["moderatedQ2Achieve", metrics.q2Achieve],
      ["moderatedQ3Achieve", metrics.q3Achieve],
      ["moderatedQ4Achieve", metrics.q4Achieve],
      ["moderatedQ1Weighted", metrics.q1Weighted],
      ["moderatedQ2Weighted", metrics.q2Weighted],
      ["moderatedQ3Weighted", metrics.q3Weighted],
      ["moderatedQ4Weighted", metrics.q4Weighted],
      ["moderatedCumulativeTotal", metrics.cumulativeTotal],
      ["moderatedCumulativeAchieve", metrics.cumulativeAchieve],
      ["moderatedCumulativeWeighted", metrics.cumulativeWeighted]
    ] as const
  );
  const transition = assertTransitionAllowed(currentStatus, "Moderated");
  const nextStatus = transition.allowed ? "Moderated" : currentStatus;
  const where =
    options?.expectedVersion !== undefined
      ? { id: scorecardId, version: options.expectedVersion }
      : { id: scorecardId };
  try {
    return await db.individualScorecardSelfAssessment.update({
      where,
      data: {
        ...moderatedMonthsToUpdateData(months),
        ...moderatedMetrics,
        status: nextStatus,
        ...(options?.moderatedWeight !== undefined ? { moderatedWeight: options.moderatedWeight } : {}),
        ...(options?.moderatedById ? { moderatedById: options.moderatedById, moderatedAt: new Date() } : {}),
        version: { increment: 1 }
      }
    });
  } catch (error) {
    if (options?.expectedVersion !== undefined && isPrismaRecordNotFound(error)) {
      throw new ScorecardVersionConflictError();
    }
    throw error;
  }
}

/** Roll up individual staff months for one department KPI line (mode-aware). */
export async function rollupIndividualMonthsForDepartmentKpi(
  departmentKpiId: string,
  fiscalYearId: string,
  measure: Measure,
  corp?: RollupCorpKpiContext,
  signal: PerformanceSignal = "self"
): Promise<number[]> {
  if (corp) {
    const result = await rollupDepartmentKpiMonths(departmentKpiId, fiscalYearId, corp, signal);
    return result.months;
  }
  const assignments = await prisma.individualKPICascaded.findMany({
    where: { departmentKpiId, fiscalYearId, isActive: true },
    include: { scorecards: true }
  });
  const series: number[][] = [];
  for (const assignment of assignments) {
    const scorecard = assignment.scorecards[0];
    if (scorecard) {
      series.push(scorecardToMonthsForRollup(scorecard, signal));
    }
  }
  return combineMonthSeries(series, measure);
}

/**
 * Roll up employee performance for department/corporate views.
 * Uses aggregation mode per department KPI line when corporate context is available.
 */
export async function rollupIndividualMonths(
  fiscalYearId: string,
  departmentKpiWhere: Prisma.DepartmentKPICascadedWhereInput,
  measure: Measure,
  signal: PerformanceSignal = "self"
): Promise<number[]> {
  const departmentKpis = await prisma.departmentKPICascaded.findMany({
    where: departmentKpiWhere,
    include: { corporateKpi: true }
  });
  if (departmentKpis.length === 0) return Array(12).fill(0);

  const series: number[][] = [];
  for (const deptKpi of departmentKpis) {
    const corp = deptKpi.corporateKpi;
    const result = await rollupDepartmentKpiMonths(
      deptKpi.id,
      fiscalYearId,
      {
        aggregationMode: corp.aggregationMode,
        measure: corp.measure,
        targetOutput: deptKpi.targetOutput,
        useCanonicalFinancialValues: corp.useCanonicalFinancialValues,
        corporateKpiId: corp.id,
        corporateKpiInitiativeId: deptKpi.corporateKpiInitiativeId
      },
      signal
    );
    series.push(result.months);
  }
  return combineMonthSeries(series, measure);
}

export type OfficialScorecardSnapshot = {
  cumulativeAchieve: number;
  cumulativeWeighted: number;
  cumulativeTotal: number;
  q1Achieve: number;
  q2Achieve: number;
  q3Achieve: number;
  q4Achieve: number;
  q1Weighted: number;
  q2Weighted: number;
  q3Weighted: number;
  q4Weighted: number;
};

/** Official Check/Act metrics: moderated months with self fallback until calibrated. */
export function officialScorecardSnapshot(
  sc: IndividualScorecardSelfAssessment,
  measure: Measure,
  targetOutput: number,
  lineWeight: number,
  achievementTargetOutput = targetOutput
): OfficialScorecardSnapshot {
  const weight = effectiveModeratedWeight(sc) || lineWeight || sc.weight;
  const months = scorecardToModeratedMonths(sc, { fallbackToSelf: true });
  const metrics = computeScorecardMetrics(months, measure, achievementTargetOutput, weight);
  return {
    cumulativeAchieve: metrics.cumulativeAchieve,
    cumulativeWeighted: metrics.cumulativeWeighted,
    cumulativeTotal: metrics.cumulativeTotal,
    q1Achieve: metrics.q1Achieve,
    q2Achieve: metrics.q2Achieve,
    q3Achieve: metrics.q3Achieve,
    q4Achieve: metrics.q4Achieve,
    q1Weighted: metrics.q1Weighted,
    q2Weighted: metrics.q2Weighted,
    q3Weighted: metrics.q3Weighted,
    q4Weighted: metrics.q4Weighted
  };
}
