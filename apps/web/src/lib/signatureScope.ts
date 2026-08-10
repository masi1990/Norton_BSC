import type { PerformanceReviewPhase } from "./performanceReviewBands";

export type SignatureScope = "Plan" | "MidYearModerated" | "YearEndModerated";

export const signatureScopeFromReviewPhase = (
  phase: PerformanceReviewPhase
): "MidYearModerated" | "YearEndModerated" =>
  phase === "MidYear" ? "MidYearModerated" : "YearEndModerated";

export const reviewPhaseFromSignatureScope = (
  scope: SignatureScope
): PerformanceReviewPhase | null => {
  if (scope === "MidYearModerated") return "MidYear";
  if (scope === "YearEndModerated") return "YearEnd";
  return null;
};

export const SIGNATURE_SCOPE_LABEL: Record<SignatureScope, string> = {
  Plan: "Individual Card (Plan)",
  MidYearModerated: "Half-year moderated (M1–6)",
  YearEndModerated: "Year-end moderated (full year)"
};

export const isModeratedSignatureScope = (scope: SignatureScope | null | undefined): boolean =>
  scope === "MidYearModerated" || scope === "YearEndModerated";
