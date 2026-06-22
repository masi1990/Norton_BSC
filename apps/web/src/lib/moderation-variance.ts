type PerformanceView = "Q1" | "Q2" | "Q3" | "Q4" | "cumulative";

type ModerationAwareItem = {
  status: string;
  moderatedMonths: number[];
  moderated: {
    q1Total: number;
    q2Total: number;
    q3Total: number;
    q4Total: number;
    cumulativeTotal: number;
  };
};

const PUBLISHED_MODERATED_STATUSES = new Set(["Moderated", "Approved", "Locked"]);

export const MODERATION_VARIANCE_TOLERANCE = 0.05;

export const isPublishedModeratedItem = (item: ModerationAwareItem): boolean => {
  if (PUBLISHED_MODERATED_STATUSES.has(item.status)) return true;
  return item.moderatedMonths.some((value) => Number(value) !== 0);
};

export const monthsForVarianceView = (months: number[], view: PerformanceView): number[] => {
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

const periodTotalForView = (item: ModerationAwareItem, view: PerformanceView): number => {
  switch (view) {
    case "Q1":
      return item.moderated.q1Total;
    case "Q2":
      return item.moderated.q2Total;
    case "Q3":
      return item.moderated.q3Total;
    case "Q4":
      return item.moderated.q4Total;
    case "cumulative":
      return item.moderated.cumulativeTotal;
  }
};

export type KpiGroupVariance = {
  hasVariance: boolean;
  employeeCount: number;
  minPeriodTotal: number;
  maxPeriodTotal: number;
};

/**
 * True when assigned employees have different moderated monthly values on the same KPI line.
 * Uses M1–M12 (for the active view), not % achievement — targets and weights differ per JD.
 */
export const detectKpiGroupVariance = (
  employees: ModerationAwareItem[],
  view: PerformanceView
): KpiGroupVariance | null => {
  const published = employees.filter(isPublishedModeratedItem);
  if (published.length < 2) return null;

  const monthSeries = published.map((item) => monthsForVarianceView(item.moderatedMonths, view));
  if (!hasModeratedMonthVariance(monthSeries)) return null;

  const periodTotals = published.map((item) => periodTotalForView(item, view));
  const minPeriodTotal = Math.min(...periodTotals);
  const maxPeriodTotal = Math.max(...periodTotals);

  return {
    hasVariance: true,
    employeeCount: published.length,
    minPeriodTotal,
    maxPeriodTotal
  };
};

export const varianceViewMonthLabel = (view: PerformanceView): string => {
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

export const varianceViewPeriodLabel = (view: PerformanceView): string => {
  switch (view) {
    case "cumulative":
      return "cumulative total";
    default:
      return `${view} total`;
  }
};
