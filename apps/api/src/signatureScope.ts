import type { PerformanceReviewPhase } from "#prisma";

export const signatureScopeFromReviewPhase = (
  phase: PerformanceReviewPhase
): "MidYearModerated" | "YearEndModerated" =>
  phase === "MidYear" ? "MidYearModerated" : "YearEndModerated";

export const reviewPhaseFromSignatureScope = (
  scope: "Plan" | "MidYearModerated" | "YearEndModerated"
): PerformanceReviewPhase | null => {
  if (scope === "MidYearModerated") return "MidYear";
  if (scope === "YearEndModerated") return "YearEnd";
  return null;
};

export const signatureScopeLabel = (
  scope: "Plan" | "MidYearModerated" | "YearEndModerated"
): string => {
  if (scope === "Plan") return "Plan";
  if (scope === "MidYearModerated") return "Half-year moderated (M1–6)";
  return "Year-end moderated (full year)";
};
