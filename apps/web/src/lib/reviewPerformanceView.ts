import { CHECK_PERIOD_TABS, type IndividualPerformancePeriod } from "@/lib/individualPerformanceMetrics";
import { cappedWeightedScore } from "@/lib/scorecardTableLayout";

import { kriForPerformancePeriod, type DisplayKriStatus, type KriStatus } from "@/lib/kri";

export type ReviewPerformanceView = IndividualPerformancePeriod;

export const REVIEW_PERIOD_TABS = CHECK_PERIOD_TABS;

export type ReviewPerformanceFields = {
  weight: number;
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
  cumulativeTotal?: number;
  cumulativeAchieve: number;
  cumulativeWeighted: number;
  kri?: {
    q1: KriStatus;
    q2: KriStatus;
    q3: KriStatus;
    q4: KriStatus;
    cumulative: KriStatus;
  };
  months?: number[];
  measure?: string;
};

export const achieveForReviewView = (item: ReviewPerformanceFields, view: ReviewPerformanceView): number => {
  switch (view) {
    case "Q1":
      return Number(item.q1Achieve) || 0;
    case "Q2":
      return Number(item.q2Achieve) || 0;
    case "Q3":
      return Number(item.q3Achieve) || 0;
    case "Q4":
      return Number(item.q4Achieve) || 0;
    case "halfYear":
      return Number(item.q2Achieve) || 0;
    case "cumulative":
      return (
        ((Number(item.q1Achieve) || 0) +
          (Number(item.q2Achieve) || 0) +
          (Number(item.q3Achieve) || 0) +
          (Number(item.q4Achieve) || 0)) /
        4
      );
    case "all":
      return Number(item.cumulativeAchieve) || 0;
    default:
      return Number(item.cumulativeAchieve) || 0;
  }
};

export const weightedForReviewView = (item: ReviewPerformanceFields, view: ReviewPerformanceView): number => {
  switch (view) {
    case "Q1":
      return Number(item.q1Weighted) || 0;
    case "Q2":
      return Number(item.q2Weighted) || 0;
    case "Q3":
      return Number(item.q3Weighted) || 0;
    case "Q4":
      return Number(item.q4Weighted) || 0;
    case "halfYear":
      return cappedWeightedScore(Number(item.q2Achieve) || 0, item.weight);
    case "cumulative":
      return (
        ((Number(item.q1Weighted) || 0) +
          (Number(item.q2Weighted) || 0) +
          (Number(item.q3Weighted) || 0) +
          (Number(item.q4Weighted) || 0)) /
        4
      );
    case "all":
      return Number(item.cumulativeWeighted) || 0;
    default:
      return Number(item.cumulativeWeighted) || 0;
  }
};

export const kriForReviewView = (
  item: ReviewPerformanceFields,
  view: ReviewPerformanceView,
  targetOutput: number,
  measure?: string
): DisplayKriStatus => {
  const perf = {
    kri: item.kri,
    q1Total: item.q1Total,
    q2Total: item.q2Total,
    q3Total: item.q3Total,
    q4Total: item.q4Total,
    cumulativeTotal: item.cumulativeTotal,
    cumulativeAchieve: item.cumulativeAchieve,
    ...(item.months
      ? {
          month1: item.months[0],
          month2: item.months[1],
          month3: item.months[2],
          month4: item.months[3],
          month5: item.months[4],
          month6: item.months[5],
          month7: item.months[6],
          month8: item.months[7],
          month9: item.months[8],
          month10: item.months[9],
          month11: item.months[10],
          month12: item.months[11]
        }
      : {})
  };
  return kriForPerformancePeriod(perf, view, targetOutput, measure ?? item.measure, {
    lineWeight: item.weight,
    suppressCumulativeKri: view === "cumulative"
  });
};

export type ReviewQuarterKey = "Q1" | "Q2" | "Q3" | "Q4";

const REVIEW_QUARTER_MONTH_INDEXES: Record<ReviewQuarterKey, number[]> = {
  Q1: [0, 1, 2],
  Q2: [3, 4, 5],
  Q3: [6, 7, 8],
  Q4: [9, 10, 11]
};

export const quartersForReviewView = (view: ReviewPerformanceView): ReviewQuarterKey[] => {
  if (view === "cumulative" || view === "all") return ["Q1", "Q2", "Q3", "Q4"];
  if (view === "halfYear") return ["Q1", "Q2"];
  if (view === "Q1" || view === "Q2" || view === "Q3" || view === "Q4") return [view];
  return [];
};

export type ReviewDetailPresentation =
  | { kind: "quarterlyAverage"; quarters: ReviewQuarterKey[] }
  | { kind: "months"; quarters: ReviewQuarterKey[]; monthIndexes: number[] };

export const reviewDetailPresentationForView = (view: ReviewPerformanceView): ReviewDetailPresentation => {
  const quarters = quartersForReviewView(view);
  if (view === "cumulative") {
    return { kind: "quarterlyAverage", quarters };
  }
  return {
    kind: "months",
    quarters,
    monthIndexes: quarters.flatMap((quarter) => REVIEW_QUARTER_MONTH_INDEXES[quarter])
  };
};

export type ReviewMetricsSource = Omit<ReviewPerformanceFields, "weight">;

export const reviewFields = (metrics: ReviewMetricsSource, weight: number): ReviewPerformanceFields => ({
  weight,
  ...metrics
});

export const diffAchieveForReviewView = (
  moderated: ReviewPerformanceFields,
  self: ReviewMetricsSource,
  view: ReviewPerformanceView
): number =>
  achieveForReviewView(moderated, view) - achieveForReviewView(reviewFields(self, moderated.weight), view);

export const diffWeightedForReviewView = (
  moderated: ReviewPerformanceFields,
  self: ReviewMetricsSource,
  view: ReviewPerformanceView
): number =>
  weightedForReviewView(moderated, view) - weightedForReviewView(reviewFields(self, moderated.weight), view);

export const reviewViewLabel = (view: ReviewPerformanceView): string => {
  const tab = REVIEW_PERIOD_TABS.find((entry) => entry.key === view);
  return tab?.label ?? view;
};
