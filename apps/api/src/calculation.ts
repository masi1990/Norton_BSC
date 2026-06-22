import { Measure } from "@prisma/client";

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

export const QUARTER_TARGET_SHARE = 0.25;
export const KRI_THRESHOLD_RATIO = 0.9;

const average = (values: number[]): number => {
  if (values.length === 0) {
    return 0;
  }
  return values.reduce((a, b) => a + b, 0) / values.length;
};

/** Parent KPI target from child initiatives: Percentage → average; Number/Currency → sum. */
export const rollupInitiativeTargetOutputs = (
  measure: Measure,
  targetOutputs: number[]
): number => {
  if (targetOutputs.length === 0) {
    return 0;
  }
  const values = targetOutputs.map((value) => Math.max(0, Number(value) || 0));
  const total = values.reduce((a, b) => a + b, 0);
  const rolled = measure === Measure.Percentage ? total / values.length : total;
  return Number(rolled.toFixed(4));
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

/** % achievement = (Q total / target output) × 100 */
const achieve = (total: number, targetOutput: number, allowOverachievement: boolean): number => {
  if (targetOutput === 0) {
    return 0;
  }
  return applyOverachievementPolicy((total / targetOutput) * 100, allowOverachievement);
};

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

const weighted = cappedWeightedScore;

export const quarterKriThreshold = (targetOutput: number): number =>
  KRI_THRESHOLD_RATIO * targetOutput * QUARTER_TARGET_SHARE;

/**
 * KRI for a quarter: ADDRESS when Q total < 90% of (target output × 25%).
 * Example: target 374,204 → threshold 84,195.9; Q1 total 159,243 → OK.
 */
export const deriveQuarterKri = (qTotal: number, targetOutput: number): KriStatus => {
  if (targetOutput <= 0) {
    return "OK";
  }
  return qTotal < quarterKriThreshold(targetOutput) ? "ADDRESS" : "OK";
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
  const { measure, targetOutput, weight, months, allowOverachievement = true } = input;
  const q1Total = quarterTotal(measure, months.slice(0, 3));
  const q2Total = quarterTotal(measure, months.slice(3, 6));
  const q3Total = quarterTotal(measure, months.slice(6, 9));
  const q4Total = quarterTotal(measure, months.slice(9, 12));

  const q1Achieve = achieve(q1Total, targetOutput, allowOverachievement);
  const q2Achieve = achieve(q2Total, targetOutput, allowOverachievement);
  const q3Achieve = achieve(q3Total, targetOutput, allowOverachievement);
  const q4Achieve = achieve(q4Total, targetOutput, allowOverachievement);

  const cumulativeTotal =
    measure === Measure.Percentage
      ? average(months)
      : months.reduce((a, b) => a + b, 0);
  const cumulativeAchieve = achieve(cumulativeTotal, targetOutput, allowOverachievement);

  return {
    q1: { total: q1Total, achieve: q1Achieve, weighted: weighted(q1Achieve, weight) },
    q2: { total: q2Total, achieve: q2Achieve, weighted: weighted(q2Achieve, weight) },
    q3: { total: q3Total, achieve: q3Achieve, weighted: weighted(q3Achieve, weight) },
    q4: { total: q4Total, achieve: q4Achieve, weighted: weighted(q4Achieve, weight) },
    cumulativeTotal,
    cumulativeAchieve,
    cumulativeWeighted: weighted(cumulativeAchieve, weight),
    policy: {
      formulaVersion: "v2.0.0",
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
  qTotal: number,
  targetOutput: number
): boolean => {
  if (targetOutput <= 0) {
    return false;
  }
  return qTotal < quarterKriThreshold(targetOutput);
};
