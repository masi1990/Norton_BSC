import { Measure, ScorecardStatus, type IndividualScorecardSelfAssessment, type Prisma } from "@prisma/client";
import { prisma } from "./prisma.js";
import {
  calculateScorecard,
  deriveCumulativeKri,
  deriveQuarterKri,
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

export const scorecardToMonths = (sc: IndividualScorecardSelfAssessment): number[] =>
  MONTH_FIELDS.map((key) => Number(sc[key] ?? 0));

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
    allowOverachievement: true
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
      q1: deriveQuarterKri(computed.q1.total, targetOutput),
      q2: deriveQuarterKri(computed.q2.total, targetOutput),
      q3: deriveQuarterKri(computed.q3.total, targetOutput),
      q4: deriveQuarterKri(computed.q4.total, targetOutput),
      cumulative: deriveCumulativeKri(computed.cumulativeTotal, targetOutput)
    }
  };
};

/** Recalculate and persist quarter/cumulative fields for one scorecard row. */
export async function recalculateScorecardRow(
  scorecardId: string,
  months: number[],
  measure: Measure,
  currentStatus: ScorecardStatus
): Promise<IndividualScorecardSelfAssessment> {
  const existing = await prisma.individualScorecardSelfAssessment.findUnique({
    where: { id: scorecardId }
  });
  if (!existing) {
    throw new Error(`Scorecard not found: ${scorecardId}`);
  }
  const metrics = computeScorecardMetrics(
    months,
    measure,
    existing.targetOutput,
    existing.weight
  );
  const { kri: _kri, ...persistedMetrics } = metrics;
  const transition = assertTransitionAllowed(currentStatus, "Submitted");
  const nextStatus = transition.allowed ? "Submitted" : currentStatus;
  return prisma.individualScorecardSelfAssessment.update({
    where: { id: scorecardId },
    data: {
      ...monthsToUpdateData(months),
      ...persistedMetrics,
      status: nextStatus
    }
  });
}

/** Recalculate and persist moderated quarter/cumulative fields for one scorecard row. */
export async function recalculateModeratedScorecardRow(
  scorecardId: string,
  months: number[],
  measure: Measure,
  currentStatus: ScorecardStatus
): Promise<IndividualScorecardSelfAssessment> {
  const existing = await prisma.individualScorecardSelfAssessment.findUnique({
    where: { id: scorecardId }
  });
  if (!existing) {
    throw new Error(`Scorecard not found: ${scorecardId}`);
  }
  const effectiveWeight = effectiveModeratedWeight(existing);
  const metrics = computeScorecardMetrics(months, measure, existing.targetOutput, effectiveWeight);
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
  return prisma.individualScorecardSelfAssessment.update({
    where: { id: scorecardId },
    data: {
      ...moderatedMonthsToUpdateData(months),
      ...moderatedMetrics,
      status: nextStatus
    }
  });
}

/** Roll up individual staff months for one department KPI line. */
export async function rollupIndividualMonthsForDepartmentKpi(
  departmentKpiId: string,
  fiscalYearId: string,
  measure: Measure
): Promise<number[]> {
  const assignments = await prisma.individualKPICascaded.findMany({
    where: { departmentKpiId, fiscalYearId, isActive: true },
    include: { scorecards: true }
  });
  const series: number[][] = [];
  for (const assignment of assignments) {
    const scorecard = assignment.scorecards[0];
    if (scorecard) {
      series.push(scorecardToMonths(scorecard));
    }
  }
  return combineMonthSeries(series, measure);
}

/**
 * Roll up employee performance for department/corporate views.
 * Sums (or averages for percentage measures) each staff member's monthly values.
 */
export async function rollupIndividualMonths(
  fiscalYearId: string,
  departmentKpiWhere: Prisma.DepartmentKPICascadedWhereInput,
  measure: Measure
): Promise<number[]> {
  const departmentKpis = await prisma.departmentKPICascaded.findMany({
    where: departmentKpiWhere,
    select: { id: true }
  });
  if (departmentKpis.length === 0) return Array(12).fill(0);

  const series: number[][] = [];
  for (const deptKpi of departmentKpis) {
    const months = await rollupIndividualMonthsForDepartmentKpi(deptKpi.id, fiscalYearId, measure);
    series.push(months);
  }
  return combineMonthSeries(series, measure);
}
