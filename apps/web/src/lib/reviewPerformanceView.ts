import { CHECK_PERIOD_TABS, type IndividualPerformancePeriod } from "@/lib/individualPerformanceMetrics";

export type ReviewPerformanceView = Exclude<IndividualPerformancePeriod, "all">;

export const REVIEW_PERIOD_TABS = CHECK_PERIOD_TABS;

export type ReviewPerformanceFields = {
  weight: number;
  q1Achieve: number;
  q2Achieve: number;
  q3Achieve: number;
  q4Achieve: number;
  q1Weighted: number;
  q2Weighted: number;
  q3Weighted: number;
  q4Weighted: number;
  cumulativeAchieve: number;
  cumulativeWeighted: number;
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
    case "halfYear": {
      const weighted = (Number(item.q1Weighted) || 0) + (Number(item.q2Weighted) || 0);
      return item.weight > 0 ? (weighted / item.weight) * 100 : 0;
    }
    case "cumulative":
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
      return (Number(item.q1Weighted) || 0) + (Number(item.q2Weighted) || 0);
    case "cumulative":
      return Number(item.cumulativeWeighted) || 0;
    default:
      return Number(item.cumulativeWeighted) || 0;
  }
};

export type ReviewQuarterKey = "Q1" | "Q2" | "Q3" | "Q4";

export const quartersForReviewView = (view: ReviewPerformanceView): ReviewQuarterKey[] => {
  if (view === "cumulative") return ["Q1", "Q2", "Q3", "Q4"];
  if (view === "halfYear") return ["Q1", "Q2"];
  if (view === "Q1" || view === "Q2" || view === "Q3" || view === "Q4") return [view];
  return [];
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
