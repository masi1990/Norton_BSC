import type { IndividualPerformancePeriod, ScorecardPerfSlice } from "./individualPerformanceMetrics";
import { periodMetricsFromPerformance } from "./individualPerformanceMetrics";
import type { ReviewPerformanceFields } from "./reviewPerformanceView";
import { QUARTER_KRI_SHARES, type QuarterKriKey } from "./kri";

export type PerformanceDisplayPeriod = IndividualPerformancePeriod;

const SHARE_LABELS: Record<PerformanceDisplayPeriod, string> = {
  Q1: "25%",
  Q2: "50%",
  Q3: "75%",
  Q4: "100%",
  halfYear: "50%",
  cumulative: "100%",
  all: "100%"
};

const PERIOD_NAMES: Record<PerformanceDisplayPeriod, string> = {
  Q1: "Q1",
  Q2: "Q2",
  Q3: "Q3",
  Q4: "Q4",
  halfYear: "Half-year",
  cumulative: "Year-end average",
  all: "Cumulative M1-M12"
};

export const proRataShareForPeriod = (period: PerformanceDisplayPeriod): number => {
  if (period === "halfYear") return QUARTER_KRI_SHARES.Q2;
  if (period === "cumulative") return QUARTER_KRI_SHARES.Q4;
  if (period === "all") return QUARTER_KRI_SHARES.Q4;
  return QUARTER_KRI_SHARES[period];
};

export const proRataTargetForPeriod = (annualTarget: number, period: PerformanceDisplayPeriod): number =>
  annualTarget * proRataShareForPeriod(period);

export const periodTargetCaption = (period: PerformanceDisplayPeriod): string =>
  `${PERIOD_NAMES[period]} target (${SHARE_LABELS[period]})`;

const isPercentageMeasure = (measure: string | undefined): boolean => measure === "Percentage";

const averageValues = (values: number[]): number =>
  values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;

const sumValues = (values: number[]): number => values.reduce((sum, value) => sum + value, 0);

/** Period total from values: Percentage → average; Number/Currency → sum. */
export const periodTotalForMeasure = (measure: string | undefined, values: number[]): number =>
  isPercentageMeasure(measure) ? averageValues(values) : sumValues(values);

const monthValues = (perf: ScorecardPerfSlice): number[] => [
  Number(perf.month1) || 0,
  Number(perf.month2) || 0,
  Number(perf.month3) || 0,
  Number(perf.month4) || 0,
  Number(perf.month5) || 0,
  Number(perf.month6) || 0,
  Number(perf.month7) || 0,
  Number(perf.month8) || 0,
  Number(perf.month9) || 0,
  Number(perf.month10) || 0,
  Number(perf.month11) || 0,
  Number(perf.month12) || 0
];

/** Output for achievement display: quarter tabs use that quarter only; half-year M1–M6; year-end M1–M12. */
export const periodOutputForPeriod = (
  perf: ScorecardPerfSlice,
  period: PerformanceDisplayPeriod,
  measure?: string
): number => {
  if (period === "Q1") return Number(perf.q1Total) || 0;
  if (period === "Q2") return Number(perf.q2Total) || 0;
  if (period === "Q3") return Number(perf.q3Total) || 0;
  if (period === "Q4") return Number(perf.q4Total) || 0;
  if (period === "halfYear") {
    return periodTotalForMeasure(measure, monthValues(perf).slice(0, 6));
  }
  if (Number.isFinite(Number(perf.cumulativeTotal))) {
    return Number(perf.cumulativeTotal);
  }
  return periodTotalForMeasure(measure, [
    Number(perf.q1Total) || 0,
    Number(perf.q2Total) || 0,
    Number(perf.q3Total) || 0,
    Number(perf.q4Total) || 0
  ]);
};

/** YTD output through quarter end — used for KRI only. */
export const cumulativeOutputForPeriod = (
  perf: ScorecardPerfSlice,
  period: PerformanceDisplayPeriod,
  measure?: string
): number => {
  const quarterKey: QuarterKriKey =
    period === "halfYear" || period === "cumulative" || period === "all" ? "Q4" : period;
  const months = monthValues(perf);
  const hasMonths = months.some((value) => value !== 0);
  const end = quarterKey === "Q1" ? 3 : quarterKey === "Q2" ? 6 : quarterKey === "Q3" ? 9 : 12;

  if (hasMonths) {
    return periodTotalForMeasure(measure, months.slice(0, end));
  }

  switch (quarterKey) {
    case "Q1":
      return Number(perf.q1Total) || 0;
    case "Q2":
      return periodTotalForMeasure(measure, [
        Number(perf.q1Total) || 0,
        Number(perf.q2Total) || 0
      ]);
    case "Q3":
      return periodTotalForMeasure(measure, [
        Number(perf.q1Total) || 0,
        Number(perf.q2Total) || 0,
        Number(perf.q3Total) || 0
      ]);
    case "Q4":
      if (Number.isFinite(Number(perf.cumulativeTotal))) {
        return Number(perf.cumulativeTotal);
      }
      return periodTotalForMeasure(measure, [
        Number(perf.q1Total) || 0,
        Number(perf.q2Total) || 0,
        Number(perf.q3Total) || 0,
        Number(perf.q4Total) || 0
      ]);
  }
};

export const uncappedAchievementPercent = (
  cumulativeOutput: number,
  annualTarget: number,
  period: PerformanceDisplayPeriod
): number => {
  const proRataTarget = proRataTargetForPeriod(annualTarget, period);
  if (proRataTarget <= 0) return 0;
  return (cumulativeOutput / proRataTarget) * 100;
};

export const isAchievementPercentCapped = (displayed: number, uncapped: number): boolean =>
  Number.isFinite(displayed) && Number.isFinite(uncapped) && uncapped > displayed + 0.005;


export type LinePerformanceDisplay = {
  total: number;
  achieve: number;
  weighted: number;
  uncappedAchieve: number;
  proRataTarget: number;
  targetCaption: string;
};

export const linePerformanceDisplay = (
  perf: ScorecardPerfSlice,
  period: IndividualPerformancePeriod,
  annualTarget: number,
  lineWeight: number,
  measure?: string
): LinePerformanceDisplay | null => {
  const metrics = periodMetricsFromPerformance(perf, period, lineWeight, {
    measure,
    annualTarget
  });
  const periodOutput = periodOutputForPeriod(perf, period, measure);
  const total =
    period === "halfYear" || period === "all" ? periodOutput : metrics.total;
  const uncappedAchieve =
    period === "cumulative" ? metrics.achieve : uncappedAchievementPercent(periodOutput, annualTarget, period);
  return {
    total,
    achieve: metrics.achieve,
    weighted: metrics.weighted,
    uncappedAchieve,
    proRataTarget: proRataTargetForPeriod(annualTarget, period),
    targetCaption: periodTargetCaption(period)
  };
};

export const reviewFieldsToPerfSlice = (fields: ReviewPerformanceFields): ScorecardPerfSlice => {
  const months = fields.months ?? [];
  return {
    month1: months[0] ?? 0,
    month2: months[1] ?? 0,
    month3: months[2] ?? 0,
    month4: months[3] ?? 0,
    month5: months[4] ?? 0,
    month6: months[5] ?? 0,
    month7: months[6] ?? 0,
    month8: months[7] ?? 0,
    month9: months[8] ?? 0,
    month10: months[9] ?? 0,
    month11: months[10] ?? 0,
    month12: months[11] ?? 0,
    q1Total: fields.q1Total,
    q2Total: fields.q2Total,
    q3Total: fields.q3Total,
    q4Total: fields.q4Total,
    q1Achieve: fields.q1Achieve,
    q2Achieve: fields.q2Achieve,
    q3Achieve: fields.q3Achieve,
    q4Achieve: fields.q4Achieve,
    q1Weighted: fields.q1Weighted,
    q2Weighted: fields.q2Weighted,
    q3Weighted: fields.q3Weighted,
    q4Weighted: fields.q4Weighted,
    cumulativeTotal: fields.cumulativeTotal ?? fields.q1Total + fields.q2Total + fields.q3Total + fields.q4Total,
    cumulativeAchieve: fields.cumulativeAchieve,
    cumulativeWeighted: fields.cumulativeWeighted
  };
};
