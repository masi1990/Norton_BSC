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
    description: "Your self-evaluated actuals for months 1–3."
  },
  {
    key: "Q2",
    label: "Q2",
    hint: "M4–6",
    description: "Your self-evaluated actuals for months 4–6."
  },
  {
    key: "halfYear",
    label: "Half-year",
    hint: "M1–6",
    description: "Combined Q1 + Q2 weighted score (objective half-year total)."
  },
  {
    key: "Q3",
    label: "Q3",
    hint: "M7–9",
    description: "Your self-evaluated actuals for months 7–9."
  },
  {
    key: "Q4",
    label: "Q4",
    hint: "M10–12",
    description: "Your self-evaluated actuals for months 10–12."
  },
  {
    key: "cumulative",
    label: "Year-end",
    hint: "Full year",
    description: "Full-year cumulative weighted score."
  }
];

export const CHECK_DEFAULT_PERIOD: IndividualPerformancePeriod = "halfYear";

/** Corporate / department roll-up grids — half-year through year-end. */
export const ROLLUP_PERIOD_TABS: PeriodTabDef[] = [
  {
    key: "halfYear",
    label: "Half-year",
    hint: "M1–6",
    description: "Combined Q1 + Q2 weighted roll-up for the selected scope."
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
    label: "Year-end",
    hint: "Full year",
    description: "Full-year cumulative moderated roll-up."
  }
];

/** Check phase — same period views as corporate/department performance grids. */
export const CHECK_PERIOD_TABS: PeriodTabDef[] = [
  {
    key: "halfYear",
    label: "Half-year",
    hint: "M1–6",
    description:
      "Cumulative Q1 + Q2 weighted scores — objective basis for half-year Reward / IDP / PIP decisions. Updates as months are entered and moderated."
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
    label: "Year-end",
    hint: "Full year",
    description:
      "Full-year cumulative moderated score — basis for year-end decisions. Self vs moderated comparison across all quarters."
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
    description: "CEO-adopted moderated half-year (Q1 + Q2) weighted score."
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
    label: "Year-end",
    hint: "Full year",
    description: "Official full-year cumulative moderated score — basis for year-end decisions."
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

export const periodMetricsFromPerformance = (
  perf: ScorecardPerfSlice,
  period: IndividualPerformancePeriod,
  lineWeight: number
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
    const weighted = perf.q1Weighted + perf.q2Weighted;
    const total = perf.q1Total + perf.q2Total;
    const achieve = lineWeight > 0 ? (weighted / lineWeight) * 100 : 0;
    return { total, achieve, weighted };
  }
  if (period === "all") {
    return {
      total: perf.cumulativeTotal,
      achieve: perf.cumulativeAchieve,
      weighted: perf.cumulativeWeighted
    };
  }
  return {
    total: perf.cumulativeTotal,
    achieve: perf.cumulativeAchieve,
    weighted: perf.cumulativeWeighted
  };
};

export type PerspectiveWeightedSlice = {
  q1Weighted: number;
  q2Weighted: number;
  q3Weighted: number;
  q4Weighted: number;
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
  if (period === "halfYear") return aggregate.q1Weighted + aggregate.q2Weighted;
  return aggregate.cumulativeWeighted;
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
        value: (a) => a.q1Weighted + a.q2Weighted
      },
      { key: "Q1", label: "Q1", hint: "M1–3", value: (a) => a.q1Weighted },
      { key: "Q2", label: "Q2", hint: "M4–6", value: (a) => a.q2Weighted },
      { key: "Q3", label: "Q3", hint: "M7–9", value: (a) => a.q3Weighted },
      { key: "Q4", label: "Q4", hint: "M10–12", value: (a) => a.q4Weighted },
      {
        key: "cumulative",
        label: "Year-end",
        hint: "Full year",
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
        value: (a) => a.q1Weighted + a.q2Weighted
      },
      { key: "Q3", label: "Q3", hint: "M7–9", value: (a) => a.q3Weighted },
      { key: "Q4", label: "Q4", hint: "M10–12", value: (a) => a.q4Weighted },
      { key: "cumulative", label: "Year-end", hint: "Full year", value: (a) => a.cumulativeWeighted }
    ];
  }
  return [
    { key: "Q1", label: "Q1", hint: "M1–3", value: (a) => a.q1Weighted },
    { key: "Q2", label: "Q2", hint: "M4–6", value: (a) => a.q2Weighted },
    {
      key: "halfYear",
      label: "Half-year",
      hint: "M1–6",
      value: (a) => a.q1Weighted + a.q2Weighted
    },
    { key: "Q3", label: "Q3", hint: "M7–9", value: (a) => a.q3Weighted },
    { key: "Q4", label: "Q4", hint: "M10–12", value: (a) => a.q4Weighted },
    { key: "cumulative", label: "Year-end", hint: "Full year", value: (a) => a.cumulativeWeighted }
  ];
};
