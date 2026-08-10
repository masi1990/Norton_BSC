import { cappedWeightedScore } from "./scorecardTableLayout";

export type IndividualPerformancePeriod = "Q1" | "Q2" | "Q3" | "Q4" | "halfYear" | "cumulative" | "all";

export type PeriodTabDef = {
  key: IndividualPerformancePeriod;
  label: string;
  hint?: string;
  description: string;
};

/** Do phase — self-entered actuals; half-year = Q1+Q2 weighted. */
export const DO_PERIOD_TABS: PeriodTabDef[] = [
  {
    key: "Q1",
    label: "Q1",
    hint: "M1–3",
    description: "Actuals for M1–3. Achievement = Q1 total vs 25% annual target."
  },
  {
    key: "Q2",
    label: "Q2",
    hint: "M4–6",
    description: "Actuals for M4–6. Achievement = Q2 total (M4–M6) vs 50% annual target."
  },
  {
    key: "halfYear",
    label: "Half-year",
    hint: "M1–6",
    description:
      "Actuals for M1–6. Achievement = half-year total (M1–M6) vs 50% annual target."
  },
  {
    key: "Q3",
    label: "Q3",
    hint: "M7–9",
    description: "Actuals for M7–9. Achievement = Q3 total (M7–M9) vs 75% annual target."
  },
  {
    key: "Q4",
    label: "Q4",
    hint: "M10–12",
    description: "Actuals for M10–12. Achievement = Q4 total (M10–M12) vs 100% annual target."
  },
  {
    key: "cumulative",
    label: "Year-end avg",
    hint: "Full year",
    description: "Simple average of Q1–Q4 performance."
  },
  {
    key: "all",
    label: "Cumulative M1-M12",
    hint: "12 months",
    description: "Full-year actuals from M1 through M12."
  }
];

export const CHECK_DEFAULT_PERIOD: IndividualPerformancePeriod = "halfYear";

/** Corporate / department roll-up grids — half-year through year-end. */
export const ROLLUP_PERIOD_TABS: PeriodTabDef[] = [
  {
    key: "halfYear",
    label: "Half-year",
    hint: "M1–6",
    description: "Half-year weighted roll-up (line weight × YTD achievement %, capped per line)."
  },
  {
    key: "Q1",
    label: "Q1",
    hint: "M1–3",
    description: "Quarter 1 moderated roll-up."
  },
  {
    key: "Q2",
    label: "Q2",
    hint: "M4–6",
    description: "Quarter 2 moderated roll-up."
  },
  {
    key: "Q3",
    label: "Q3",
    hint: "M7–9",
    description: "Quarter 3 moderated roll-up."
  },
  {
    key: "Q4",
    label: "Q4",
    hint: "M10–12",
    description: "Quarter 4 moderated roll-up."
  },
  {
    key: "cumulative",
    label: "Year-end avg",
    hint: "Full year",
    description: "Simple average of Q1–Q4 weighted performance."
  },
  {
    key: "all",
    label: "Cumulative M1-M12",
    hint: "12 months",
    description: "Full 12-month cumulative roll-up."
  }
];

/** Check phase — same period views as corporate/department performance grids. */
export const CHECK_PERIOD_TABS: PeriodTabDef[] = [
  {
    key: "halfYear",
    label: "Half-year",
    hint: "M1–6",
    description:
      "Half-year weighted scores (line weight × YTD achievement %, capped per line) — basis for half-year Reward / IDP / PIP decisions."
  },
  {
    key: "Q1",
    label: "Q1",
    hint: "M1–3",
    description: "Self-evaluated vs manager-moderated results for Q1."
  },
  {
    key: "Q2",
    label: "Q2",
    hint: "M4–6",
    description: "Self-evaluated vs manager-moderated results for Q2."
  },
  {
    key: "Q3",
    label: "Q3",
    hint: "M7–9",
    description: "Self-evaluated vs manager-moderated results for Q3."
  },
  {
    key: "Q4",
    label: "Q4",
    hint: "M10–12",
    description: "Self-evaluated vs manager-moderated results for Q4."
  },
  {
    key: "cumulative",
    label: "Year-end avg",
    hint: "Full year",
    description:
      "Simple average of Q1–Q4 moderated performance. Self vs moderated comparison across all quarters."
  },
  {
    key: "all",
    label: "Cumulative M1-M12",
    hint: "12 months",
    description: "Full-year cumulative moderated score across all twelve months."
  }
];

/** Act phase — full year; official CEO-adopted moderated record. */
export const ACT_PERIOD_TABS: PeriodTabDef[] = [
  {
    key: "Q1",
    label: "Q1",
    hint: "M1–3",
    description: "CEO-adopted moderated Q1 weighted score."
  },
  {
    key: "Q2",
    label: "Q2",
    hint: "M4–6",
    description: "CEO-adopted moderated Q2 weighted score."
  },
  {
    key: "halfYear",
    label: "Half-year",
    hint: "M1–6",
    description: "CEO-adopted moderated half-year weighted score (capped at line weight)."
  },
  {
    key: "Q3",
    label: "Q3",
    hint: "M7–9",
    description: "CEO-adopted moderated Q3 weighted score."
  },
  {
    key: "Q4",
    label: "Q4",
    hint: "M10–12",
    description: "CEO-adopted moderated Q4 weighted score."
  },
  {
    key: "cumulative",
    label: "Year-end avg",
    hint: "Full year",
    description: "Simple average of Q1–Q4 CEO-adopted moderated performance."
  },
  {
    key: "all",
    label: "Cumulative M1-M12",
    hint: "12 months",
    description: "Official full-year cumulative moderated score across all twelve months."
  }
];

export const MONTH_KEYS = [
  "month1",
  "month2",
  "month3",
  "month4",
  "month5",
  "month6",
  "month7",
  "month8",
  "month9",
  "month10",
  "month11",
  "month12"
] as const;

export type MonthKey = (typeof MONTH_KEYS)[number];

const QUARTER_MONTHS: Record<"Q1" | "Q2" | "Q3" | "Q4", MonthKey[]> = {
  Q1: ["month1", "month2", "month3"],
  Q2: ["month4", "month5", "month6"],
  Q3: ["month7", "month8", "month9"],
  Q4: ["month10", "month11", "month12"]
};

const HALF_YEAR_MONTHS: MonthKey[] = [...QUARTER_MONTHS.Q1, ...QUARTER_MONTHS.Q2];

export type ScorecardPerfSlice = {
  month1: number;
  month2: number;
  month3: number;
  month4: number;
  month5: number;
  month6: number;
  month7: number;
  month8: number;
  month9: number;
  month10: number;
  month11: number;
  month12: number;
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
};

export type PeriodMetrics = {
  total: number;
  achieve: number;
  weighted: number;
};

export const isQuarterPeriod = (period: IndividualPerformancePeriod): period is "Q1" | "Q2" | "Q3" | "Q4" =>
  period === "Q1" || period === "Q2" || period === "Q3" || period === "Q4";

export const visibleMonthsForPeriod = (period: IndividualPerformancePeriod): MonthKey[] => {
  if (period === "all") return [...MONTH_KEYS];
  if (period === "halfYear") return HALF_YEAR_MONTHS;
  if (isQuarterPeriod(period)) return QUARTER_MONTHS[period];
  return [];
};

export const periodWeightedFromPerformance = (
  perf: ScorecardPerfSlice,
  period: IndividualPerformancePeriod,
  lineWeight: number,
  context?: { measure?: string; annualTarget?: number }
): number => {
  if (period === "Q1") return Number(perf.q1Weighted) || 0;
  if (period === "Q2") return Number(perf.q2Weighted) || 0;
  if (period === "Q3") return Number(perf.q3Weighted) || 0;
  if (period === "Q4") return Number(perf.q4Weighted) || 0;
  if (period === "all") return Number(perf.cumulativeWeighted) || 0;
  if (period === "halfYear") {
    const achieve = halfYearYtdAchieveFromPerf(perf, context?.annualTarget ?? 0, context?.measure);
    return cappedWeightedScore(achieve, lineWeight);
  }
  return (
    ((Number(perf.q1Weighted) || 0) +
      (Number(perf.q2Weighted) || 0) +
      (Number(perf.q3Weighted) || 0) +
      (Number(perf.q4Weighted) || 0)) /
    4
  );
};

const monthValuesFromPerf = (perf: ScorecardPerfSlice): number[] => [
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

/** Half-year (M1–M6) vs 50% annual target — distinct from Q2 (M4–M6 only). */
export const halfYearYtdAchieveFromPerf = (
  perf: ScorecardPerfSlice,
  annualTarget: number,
  measure?: string
): number => {
  if (annualTarget <= 0) return 0;
  const slice = monthValuesFromPerf(perf).slice(0, 6);
  const ytdOutput =
    measure === "Percentage"
      ? slice.length > 0
        ? slice.reduce((sum, value) => sum + value, 0) / slice.length
        : 0
      : slice.reduce((sum, value) => sum + value, 0);
  const proRataTarget = annualTarget * 0.5;
  if (proRataTarget <= 0) return 0;
  const raw = (ytdOutput / proRataTarget) * 100;
  return Math.min(raw, 100);
};

/** Half-year output total for display (M1–M6). */
const halfYearTotalFromPerf = (perf: ScorecardPerfSlice, measure?: string): number => {
  const slice = monthValuesFromPerf(perf).slice(0, 6);
  if (measure === "Percentage") {
    return slice.length > 0 ? slice.reduce((sum, value) => sum + value, 0) / slice.length : 0;
  }
  if (slice.some((value) => value !== 0)) {
    return slice.reduce((sum, value) => sum + value, 0);
  }
  return (Number(perf.q1Total) || 0) + (Number(perf.q2Total) || 0);
};

export const periodMetricsFromPerformance = (
  perf: ScorecardPerfSlice,
  period: IndividualPerformancePeriod,
  lineWeight: number,
  context?: { measure?: string; annualTarget?: number }
): PeriodMetrics => {
  if (period === "Q1") {
    return { total: perf.q1Total, achieve: perf.q1Achieve, weighted: perf.q1Weighted };
  }
  if (period === "Q2") {
    return { total: perf.q2Total, achieve: perf.q2Achieve, weighted: perf.q2Weighted };
  }
  if (period === "Q3") {
    return { total: perf.q3Total, achieve: perf.q3Achieve, weighted: perf.q3Weighted };
  }
  if (period === "Q4") {
    return { total: perf.q4Total, achieve: perf.q4Achieve, weighted: perf.q4Weighted };
  }
  if (period === "halfYear") {
    const achieve = halfYearYtdAchieveFromPerf(perf, context?.annualTarget ?? 0, context?.measure);
    return {
      total: halfYearTotalFromPerf(perf, context?.measure),
      achieve,
      weighted: cappedWeightedScore(achieve, lineWeight)
    };
  }
  if (period === "all") {
    return {
      total: perf.cumulativeTotal,
      achieve: perf.cumulativeAchieve,
      weighted: perf.cumulativeWeighted
    };
  }
  const q1Achieve = Number(perf.q1Achieve) || 0;
  const q2Achieve = Number(perf.q2Achieve) || 0;
  const q3Achieve = Number(perf.q3Achieve) || 0;
  const q4Achieve = Number(perf.q4Achieve) || 0;
  return {
    total:
      ((Number(perf.q1Total) || 0) +
        (Number(perf.q2Total) || 0) +
        (Number(perf.q3Total) || 0) +
        (Number(perf.q4Total) || 0)) /
      4,
    achieve: (q1Achieve + q2Achieve + q3Achieve + q4Achieve) / 4,
    weighted:
      ((Number(perf.q1Weighted) || 0) +
        (Number(perf.q2Weighted) || 0) +
        (Number(perf.q3Weighted) || 0) +
        (Number(perf.q4Weighted) || 0)) /
      4
  };
};

export type PerspectiveWeightedSlice = {
  q1Weighted: number;
  q2Weighted: number;
  q3Weighted: number;
  q4Weighted: number;
  halfYearWeighted: number;
  cumulativeWeighted: number;
};

export const weightedForPeriod = (
  aggregate: PerspectiveWeightedSlice,
  period: IndividualPerformancePeriod
): number => {
  if (period === "Q1") return aggregate.q1Weighted;
  if (period === "Q2") return aggregate.q2Weighted;
  if (period === "Q3") return aggregate.q3Weighted;
  if (period === "Q4") return aggregate.q4Weighted;
  if (period === "halfYear") return aggregate.halfYearWeighted;
  if (period === "all") return aggregate.cumulativeWeighted;
  return (aggregate.q1Weighted + aggregate.q2Weighted + aggregate.q3Weighted + aggregate.q4Weighted) / 4;
};

export const quadrantCardsForPhase = (
  phase: "do" | "check" | "act"
): Array<{
  key: IndividualPerformancePeriod;
  label: string;
  hint?: string;
  value: (aggregate: PerspectiveWeightedSlice) => number;
}> => {
  if (phase === "check") {
    return [
      {
        key: "halfYear",
        label: "Half-year",
        hint: "M1–6",
        value: (a) => a.halfYearWeighted
      },
      { key: "Q1", label: "Q1", hint: "M1–3", value: (a) => a.q1Weighted },
      { key: "Q2", label: "Q2", hint: "M4–6", value: (a) => a.q2Weighted },
      { key: "Q3", label: "Q3", hint: "M7–9", value: (a) => a.q3Weighted },
      { key: "Q4", label: "Q4", hint: "M10–12", value: (a) => a.q4Weighted },
      {
        key: "cumulative",
        label: "Year-end avg",
        hint: "Full year",
        value: (a) => (a.q1Weighted + a.q2Weighted + a.q3Weighted + a.q4Weighted) / 4
      },
      {
        key: "all",
        label: "Cumulative M1-M12",
        hint: "12 months",
        value: (a) => a.cumulativeWeighted
      }
    ];
  }
  if (phase === "act") {
    return [
      { key: "Q1", label: "Q1", hint: "M1–3", value: (a) => a.q1Weighted },
      { key: "Q2", label: "Q2", hint: "M4–6", value: (a) => a.q2Weighted },
      {
        key: "halfYear",
        label: "Half-year",
        hint: "M1–6",
        value: (a) => a.halfYearWeighted
      },
      { key: "Q3", label: "Q3", hint: "M7–9", value: (a) => a.q3Weighted },
      { key: "Q4", label: "Q4", hint: "M10–12", value: (a) => a.q4Weighted },
      {
        key: "cumulative",
        label: "Year-end avg",
        hint: "Full year",
        value: (a) => (a.q1Weighted + a.q2Weighted + a.q3Weighted + a.q4Weighted) / 4
      },
      { key: "all", label: "Cumulative M1-M12", hint: "12 months", value: (a) => a.cumulativeWeighted }
    ];
  }
  return [
    { key: "Q1", label: "Q1", hint: "M1–3", value: (a) => a.q1Weighted },
    { key: "Q2", label: "Q2", hint: "M4–6", value: (a) => a.q2Weighted },
    {
      key: "halfYear",
      label: "Half-year",
      hint: "M1–6",
      value: (a) => a.halfYearWeighted
    },
    { key: "Q3", label: "Q3", hint: "M7–9", value: (a) => a.q3Weighted },
    { key: "Q4", label: "Q4", hint: "M10–12", value: (a) => a.q4Weighted },
    {
      key: "cumulative",
      label: "Year-end avg",
      hint: "Full year",
      value: (a) => (a.q1Weighted + a.q2Weighted + a.q3Weighted + a.q4Weighted) / 4
    },
    { key: "all", label: "Cumulative M1-M12", hint: "12 months", value: (a) => a.cumulativeWeighted }
  ];
};
