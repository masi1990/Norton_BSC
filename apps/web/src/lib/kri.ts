/** Scorecard KRI from calculation engine (quarter pro-rata target). */
export type KriStatus = "OK" | "ADDRESS";
export type DisplayKriStatus = KriStatus | null;

/** Legacy moderation bands — still used on Check/Act portals. */
export type KriBand = "Green" | "Yellow" | "Red";

/** Pro-rata annual target share expected by end of each quarter. */
export const QUARTER_KRI_SHARES = {
  Q1: 0.25,
  Q2: 0.5,
  Q3: 0.75,
  Q4: 1
} as const;

export type QuarterKriKey = keyof typeof QUARTER_KRI_SHARES;

const KRI_THRESHOLD_RATIO = 0.9;

export const deriveKriBand = (percentAchieve: number): KriBand => {
  if (percentAchieve >= 80) return "Green";
  if (percentAchieve >= 50) return "Yellow";
  return "Red";
};

export const kriStatusClass = (status: DisplayKriStatus): string => {
  if (status == null) return "bg-slate-100 text-slate-500";
  if (status === "OK") return "bg-emerald-100 text-emerald-900";
  return "bg-red-100 text-red-900";
};

export const kriBandClass = (band: KriBand): string => {
  if (band === "Green") return "bg-emerald-100 text-emerald-900";
  if (band === "Yellow") return "bg-amber-100 text-amber-900";
  return "bg-rose-100 text-rose-900";
};

/** % achievement status: OK at or above 90%, ADDRESS at 89% or below. */
export const deriveAchievementStatus = (percent: number): KriStatus => {
  if (!Number.isFinite(percent)) return "ADDRESS";
  return percent >= 90 ? "OK" : "ADDRESS";
};

/** Pro-rata KRI: OK when cumulative output meets 90% of the quarter's expected annual share. */
export const deriveQuarterKriStatus = (
  cumulativeTotal: number,
  targetOutput: number,
  targetShare: number
): KriStatus => {
  if (targetOutput <= 0 || !Number.isFinite(cumulativeTotal)) return "ADDRESS";
  const threshold = KRI_THRESHOLD_RATIO * targetOutput * targetShare;
  return cumulativeTotal >= threshold ? "OK" : "ADDRESS";
};

const isPercentageMeasure = (measure: string | undefined): boolean =>
  measure === "Percentage";

const averageValues = (values: number[]): number =>
  values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;

const sumValues = (values: number[]): number => values.reduce((sum, value) => sum + value, 0);

const periodTotalForMeasure = (measure: string | undefined, values: number[]): number =>
  isPercentageMeasure(measure) ? averageValues(values) : sumValues(values);

const monthValues = (perf: {
  month1?: number;
  month2?: number;
  month3?: number;
  month4?: number;
  month5?: number;
  month6?: number;
  month7?: number;
  month8?: number;
  month9?: number;
  month10?: number;
  month11?: number;
  month12?: number;
}): number[] => [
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

const cumulativeTotalThroughQuarter = (
  perf: {
    q1Total: number;
    q2Total?: number;
    q3Total?: number;
    q4Total?: number;
    cumulativeTotal?: number;
    month1?: number;
    month2?: number;
    month3?: number;
    month4?: number;
    month5?: number;
    month6?: number;
    month7?: number;
    month8?: number;
    month9?: number;
    month10?: number;
    month11?: number;
    month12?: number;
  },
  quarter: QuarterKriKey,
  measure?: string
): number => {
  const months = monthValues(perf);
  const hasMonths = months.some((value) => value !== 0);
  const end = quarter === "Q1" ? 3 : quarter === "Q2" ? 6 : quarter === "Q3" ? 9 : 12;
  if (hasMonths) {
    return periodTotalForMeasure(measure, months.slice(0, end));
  }

  switch (quarter) {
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

type PerformanceKriSlice = {
  kri?: { q1: KriStatus; q2: KriStatus; q3: KriStatus; q4: KriStatus; cumulative: KriStatus };
  q1Total: number;
  q2Total?: number;
  q3Total?: number;
  q4Total?: number;
  cumulativeTotal?: number;
  cumulativeAchieve?: number;
  month1?: number;
  month2?: number;
  month3?: number;
  month4?: number;
  month5?: number;
  month6?: number;
  month7?: number;
  month8?: number;
  month9?: number;
  month10?: number;
  month11?: number;
  month12?: number;
};

/** Canonical KRI for a scorecard period (quarters use pro-rata cumulative targets). */
export const kriForPerformancePeriod = (
  perf: PerformanceKriSlice,
  period: "Q1" | "Q2" | "Q3" | "Q4" | "halfYear" | "cumulative" | "all",
  targetOutput: number,
  measure?: string,
  options?: { lineWeight?: number; suppressCumulativeKri?: boolean }
): DisplayKriStatus => {
  if (options?.lineWeight != null && options.lineWeight <= 0) return "ADDRESS";
  if (period === "cumulative" && options?.suppressCumulativeKri) return null;
  if (period === "cumulative" || period === "all") {
    return perf.kri?.cumulative ?? deriveAchievementStatus(Number(perf.cumulativeAchieve) || 0);
  }
  if (period === "halfYear") {
    const cumulative = cumulativeTotalThroughQuarter(perf, "Q2", measure);
    return deriveQuarterKriStatus(cumulative, targetOutput, QUARTER_KRI_SHARES.Q2);
  }
  const quarterKriKey =
    period === "Q1" || period === "Q2" || period === "Q3" || period === "Q4"
      ? (period.toLowerCase() as "q1" | "q2" | "q3" | "q4")
      : null;
  if (quarterKriKey && perf.kri?.[quarterKriKey]) {
    return perf.kri[quarterKriKey];
  }
  const cumulative = cumulativeTotalThroughQuarter(perf, period, measure);
  return deriveQuarterKriStatus(cumulative, targetOutput, QUARTER_KRI_SHARES[period]);
};

/** % achievement styling: green at or above 90%, red at 89% or below. */
export const achievementPercentClass = (percent: number): string => {
  if (!Number.isFinite(percent)) return "text-slate-500";
  return deriveAchievementStatus(percent) === "OK"
    ? "font-medium text-emerald-700"
    : "font-medium text-rose-700";
};
