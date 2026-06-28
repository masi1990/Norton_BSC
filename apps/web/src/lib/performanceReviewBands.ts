export type PerformanceReviewPhase = "MidYear" | "YearEnd";
export type PerformanceDecisionType = "REWARD" | "IDP" | "PIP";

export const REVIEW_PHASE_LABEL: Record<PerformanceReviewPhase, string> = {
  MidYear: "Half-year review (M1–6)",
  YearEnd: "Year-end review (full year)"
};

export const DECISION_LABEL: Record<PerformanceDecisionType, string> = {
  REWARD: "Reward",
  IDP: "Individual Development Plan (IDP)",
  PIP: "Performance Improvement Plan (PIP)"
};

export const DECISION_BANDS = [
  { min: 80, max: 100, decision: "REWARD" as const, label: "100–80 · Reward" },
  { min: 60, max: 79, decision: "IDP" as const, label: "79–60 · Individual Development Plan" },
  { min: 0, max: 59, decision: "PIP" as const, label: "59–0 · Performance Improvement Plan" }
];

export function suggestedDecisionFromScore(score: number): PerformanceDecisionType {
  if (score >= 80) return "REWARD";
  if (score >= 60) return "IDP";
  return "PIP";
}

export function decisionBandLabel(score: number): string {
  const band = DECISION_BANDS.find((row) => score >= row.min && score <= row.max);
  return band?.label ?? DECISION_LABEL[suggestedDecisionFromScore(score)];
}
