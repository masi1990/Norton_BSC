/**
 * Standardized reporting for KPIs shared by many staff: one shared outcome, consistent evidence,
 * and individual differentiation (process owner, contribution) — not different raw actuals
 * for the same financial or approved metric.
 */
export const EVIDENCE_CHECKLIST = [
  "All assignees use the same approved data source and period (no conflicting self-keyed actuals for shared metrics).",
  "Evidence file names reference the same KPI, fiscal year, and reporting period across assignees when applicable.",
  "Process owner: attach sign-off on measurement methodology where required.",
  "Non-owner contributors: brief contribution note and link to the shared team outcome."
] as const;

export const CONTRIBUTION_VERSUS_OUTCOME = `Shared KPI outcome is identical for everyone on the line; managers capture individual
contribution, collaboration, and process ownership in review — not a second copy of the core metric.`;

export function sharedKpiReportingSummary() {
  return {
    version: 1,
    title: "Shared KPI reporting (many staff, one line)",
    contributionVersusOutcome: CONTRIBUTION_VERSUS_OUTCOME,
    evidenceChecklist: [...EVIDENCE_CHECKLIST]
  };
}
