import { Measure } from "#prisma";

type QuarterResult = {
  total: number;
  achieve: number;
  weighted: number;
};

export type ScorecardCalculation = {
  q1: QuarterResult;
  q2: QuarterResult;
  q3: QuarterResult;
  q4: QuarterResult;
  cumulativeTotal: number;
  cumulativeAchieve: number;
  cumulativeWeighted: number;
  policy: {
    formulaVersion: string;
    kriVersion: string;
    allowOverachievement: boolean;
  };
};

/** Legacy moderation bands (% achievement thresholds). */
export type KriBand = "Green" | "Yellow" | "Red";

/** Scorecard KRI: OK vs ADDRESS based on quarter pro-rata target proximity. */
export type KriStatus = "OK" | "ADDRESS";

/** Pro-rata annual target share expected by end of each quarter (Q1–Q4). */
export const QUARTER_KRI_SHARES = {
  1: 0.25,
  2: 0.5,
  3: 0.75,
  4: 1
} as const;

/** @deprecated Use QUARTER_KRI_SHARES[1] — kept for callers that only need the Q1 share. */
export const QUARTER_TARGET_SHARE = QUARTER_KRI_SHARES[1];
export const KRI_THRESHOLD_RATIO = 0.9;
export const MAX_PERCENTAGE_MEASURE_VALUE = 100;

/** Cap targets and monthly actuals for Percentage-measure KPI lines. */
export const capPercentageMeasureValue = (value: number): number =>
  Math.min(Math.max(0, value), MAX_PERCENTAGE_MEASURE_VALUE);

/** Parent KPI target from initiative lines: Percentage → average; Number/Currency → sum. */
export const rollupInitiativeTargets = (measure: Measure, values: number[]): number => {
  if (values.length === 0) return 0;
  const total = values.reduce((acc, value) => acc + value, 0);
  const rolled = measure === Measure.Percentage ? total / values.length : total;
  return measure === Measure.Percentage ? capPercentageMeasureValue(rolled) : rolled;
};

const average = (values: number[]): number => {
  if (values.length === 0) {
    return 0;
  }
  return values.reduce((a, b) => a + b, 0) / values.length;
};

/** Q total: Percentage → average of M1–M3 (or quarter months); Number/Currency → sum. */
const quarterTotal = (measure: Measure, values: number[]): number => {
  if (measure === Measure.Percentage) {
    return average(values);
  }
  return values.reduce((a, b) => a + b, 0);
};

const applyOverachievementPolicy = (
  value: number,
  allowOverachievement: boolean
): number => {
  if (allowOverachievement) {
    return value;
  }
  return Math.min(value, 100);
};

/** % achievement = (actual / target) × 100 */
const achieve = (
  total: number,
  targetOutput: number,
  allowOverachievement: boolean,
  measure: Measure
): number => {
  if (targetOutput === 0) {
    return 0;
  }
  const raw = (total / targetOutput) * 100;
  if (measure === Measure.Percentage) {
    return Math.min(raw, 100);
  }
  return applyOverachievementPolicy(raw, allowOverachievement);
};

/** Pro-rata annual target expected by end of quarter N (Q1 25%, Q2 50%, Q3 75%, Q4 100%). */
export const proRataTargetForQuarter = (
  targetOutput: number,
  quarter: 1 | 2 | 3 | 4
): number => targetOutput * QUARTER_KRI_SHARES[quarter];

/** Achievement % = period output vs pro-rata target for quarter N (Q1 25%, Q2 50%, Q3 75%, Q4 100%). */
export const proRataQuarterAchieve = (
  periodOutput: number,
  targetOutput: number,
  quarter: 1 | 2 | 3 | 4,
  allowOverachievement: boolean,
  measure: Measure
): number =>
  achieve(
    periodOutput,
    proRataTargetForQuarter(targetOutput, quarter),
    allowOverachievement,
    measure
  );

/** Uncapped weighted score = weight × (% achievement / 100) */
export const rawWeightedScore = (achievePercent: number, weight: number): number =>
  (achievePercent * weight) / 100;

/** Weighted score capped at the line weight (over-achievement cannot exceed allocated weight). */
export const cappedWeightedScore = (achievePercent: number, weight: number): number => {
  if (weight <= 0) {
    return 0;
  }
  return Math.min(rawWeightedScore(achievePercent, weight), weight);
};

/** Half-year achievement % = YTD output through M6 vs 50% pro-rata annual target. */
export const halfYearYtdAchievePercent = (
  months: number[],
  measure: Measure,
  targetOutput: number,
  allowOverachievement = false
): number =>
  proRataQuarterAchieve(
    cumulativeTotalThroughQuarter(measure, months, 2),
    targetOutput,
    2,
    allowOverachievement,
    measure
  );

/** Half-year weighted = YTD achievement (through M6) × line weight, capped at line weight. */
export const halfYearWeightedScore = (halfYearAchievePercent: number, weight: number): number =>
  cappedWeightedScore(halfYearAchievePercent, weight);

const weighted = cappedWeightedScore;

export const quarterKriThreshold = (targetOutput: number, targetShare: number): number =>
  KRI_THRESHOLD_RATIO * targetOutput * targetShare;

/** Year-to-date total through the given quarter (1–4). */
export const cumulativeTotalThroughQuarter = (
  measure: Measure,
  months: number[],
  throughQuarter: 1 | 2 | 3 | 4
): number => {
  const slice = months.slice(0, throughQuarter * 3);
  return quarterTotal(measure, slice);
};

/**
 * KRI for a quarter: ADDRESS when cumulative output through that quarter
 * is below 90% of the pro-rata annual target (Q1 25%, Q2 50%, Q3 75%, Q4 100%).
 * Example: target 374,204 → Q1 threshold 84,195.9; Q1 cumulative 159,243 → OK.
 */
export const deriveQuarterKri = (
  cumulativeTotalThroughQuarter: number,
  targetOutput: number,
  targetShare: number
): KriStatus => {
  if (targetOutput <= 0) {
    return "OK";
  }
  return cumulativeTotalThroughQuarter < quarterKriThreshold(targetOutput, targetShare)
    ? "ADDRESS"
    : "OK";
};

/** Cumulative KRI: ADDRESS when year-to-date total < 90% of full target output. */
export const deriveCumulativeKri = (cumulativeTotal: number, targetOutput: number): KriStatus => {
  if (targetOutput <= 0) {
    return "OK";
  }
  return cumulativeTotal < KRI_THRESHOLD_RATIO * targetOutput ? "ADDRESS" : "OK";
};

export const calculateScorecard = (input: {
  measure: Measure;
  targetOutput: number;
  weight: number;
  months: number[];
  allowOverachievement?: boolean;
}): ScorecardCalculation => {
  const { measure, targetOutput, weight, months, allowOverachievement = false } = input;
  const q1Total = quarterTotal(measure, months.slice(0, 3));
  const q2Total = quarterTotal(measure, months.slice(3, 6));
  const q3Total = quarterTotal(measure, months.slice(6, 9));
  const q4Total = quarterTotal(measure, months.slice(9, 12));

  /** Q1–Q4: that quarter's months only vs pro-rata target (25% / 50% / 75% / 100%). */
  const q1Achieve = proRataQuarterAchieve(q1Total, targetOutput, 1, allowOverachievement, measure);
  const q2Achieve = proRataQuarterAchieve(q2Total, targetOutput, 2, allowOverachievement, measure);
  const q3Achieve = proRataQuarterAchieve(q3Total, targetOutput, 3, allowOverachievement, measure);
  const q4Achieve = proRataQuarterAchieve(q4Total, targetOutput, 4, allowOverachievement, measure);

  const cumulativeTotal =
    measure === Measure.Percentage
      ? average(months)
      : months.reduce((a, b) => a + b, 0);
  const cumulativeAchieve = achieve(cumulativeTotal, targetOutput, allowOverachievement, measure);

  return {
    q1: { total: q1Total, achieve: q1Achieve, weighted: weighted(q1Achieve, weight) },
    q2: { total: q2Total, achieve: q2Achieve, weighted: weighted(q2Achieve, weight) },
    q3: { total: q3Total, achieve: q3Achieve, weighted: weighted(q3Achieve, weight) },
    q4: { total: q4Total, achieve: q4Achieve, weighted: weighted(q4Achieve, weight) },
    cumulativeTotal,
    cumulativeAchieve,
    cumulativeWeighted: weighted(cumulativeAchieve, weight),
    policy: {
      formulaVersion: "v3.0.0",
      kriVersion: "v2.0.0",
      allowOverachievement
    }
  };
};

export const deriveKriBand = (percentAchieve: number): KriBand => {
  if (percentAchieve >= 80) {
    return "Green";
  }
  if (percentAchieve >= 50) {
    return "Yellow";
  }
  return "Red";
};

export const deriveTargetProximityWarning = (
  cumulativeTotal: number,
  targetOutput: number,
  targetShare: number = QUARTER_KRI_SHARES[4]
): boolean => {
  if (targetOutput <= 0) {
    return false;
  }
  return cumulativeTotal < quarterKriThreshold(targetOutput, targetShare);
};
