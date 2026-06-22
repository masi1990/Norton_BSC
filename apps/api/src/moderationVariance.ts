export type ModerationVarianceView = "Q1" | "Q2" | "Q3" | "Q4" | "cumulative";

export const MODERATION_VARIANCE_TOLERANCE = 0.05;

export const monthsForVarianceView = (months: number[], view: ModerationVarianceView): number[] => {
  switch (view) {
    case "Q1":
      return months.slice(0, 3);
    case "Q2":
      return months.slice(3, 6);
    case "Q3":
      return months.slice(6, 9);
    case "Q4":
      return months.slice(9, 12);
    case "cumulative":
      return [...months];
  }
};

/** True when any moderated month in the view differs between employees. */
export const hasModeratedMonthVariance = (
  monthSeries: number[][],
  tolerance = MODERATION_VARIANCE_TOLERANCE
): boolean => {
  if (monthSeries.length < 2) return false;
  const monthCount = Math.max(...monthSeries.map((series) => series.length));
  for (let monthIndex = 0; monthIndex < monthCount; monthIndex += 1) {
    const values = monthSeries.map((series) => Number(series[monthIndex] ?? 0));
    const min = Math.min(...values);
    const max = Math.max(...values);
    if (max - min >= tolerance) return true;
  }
  return false;
};

export const periodTotalForVarianceView = (
  metrics: {
    q1Total: number;
    q2Total: number;
    q3Total: number;
    q4Total: number;
    cumulativeTotal: number;
  },
  view: ModerationVarianceView
): number => {
  switch (view) {
    case "Q1":
      return metrics.q1Total;
    case "Q2":
      return metrics.q2Total;
    case "Q3":
      return metrics.q3Total;
    case "Q4":
      return metrics.q4Total;
    case "cumulative":
      return metrics.cumulativeTotal;
  }
};

export const varianceViewMonthLabel = (view: ModerationVarianceView): string => {
  switch (view) {
    case "Q1":
      return "M1–M3";
    case "Q2":
      return "M4–M6";
    case "Q3":
      return "M7–M9";
    case "Q4":
      return "M10–M12";
    case "cumulative":
      return "M1–M12";
  }
};

export const varianceViewPeriodLabel = (view: ModerationVarianceView): string => {
  switch (view) {
    case "cumulative":
      return "cumulative period total";
    default:
      return `${view} period total`;
  }
};
