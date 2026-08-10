import {
  aggregationModeHelp,
  aggregationModeLabel,
  type KpiAggregationMode
} from "@/lib/kpiAggregationMode";

export type CascadeAggregationMode = KpiAggregationMode | string;

export function normalizeAggregationMode(mode?: string | null): KpiAggregationMode {
  if (mode === "SharedOutcome" || mode === "DecomposedSum" || mode === "IndependentWeighted") {
    return mode;
  }
  return "IndependentWeighted";
}

export function isSharedOutcomeMode(mode?: string | null): boolean {
  return normalizeAggregationMode(mode) === "SharedOutcome";
}

export function aggregationModeShortLabel(mode?: string | null): string {
  return aggregationModeLabel[normalizeAggregationMode(mode)];
}

export function aggregationModeDescription(mode?: string | null): string {
  return aggregationModeHelp[normalizeAggregationMode(mode)];
}

export function rollupSourceLabel(source?: string | null): string | null {
  if (!source) return null;
  const labels: Record<string, string> = {
    canonical: "Canonical financial SSOT",
    processOwner: "Process owner entry",
    moderated: "Moderated roll-up",
    averaged: "Average of assignee performance",
    self: "Self assessment"
  };
  return labels[source] ?? source;
}

export function monthEntryHint(input: {
  aggregationMode?: string | null;
  isProcessOwner?: boolean;
  readOnlyMonths?: boolean;
  isStandardsKpi?: boolean;
  useCanonicalFinancialValues?: boolean;
}): string | null {
  if (input.useCanonicalFinancialValues && input.isProcessOwner) {
    return "You are the KPI owner — enter official months here. Saves update canonical finance SSOT and sync every assignee on this line.";
  }
  if (input.useCanonicalFinancialValues) {
    return "Canonical financial line — months sync from the KPI owner or Finance. You may add contribution evidence.";
  }
  if (input.isStandardsKpi && input.isProcessOwner) {
    return "You are the KPI owner — enter official months here or update via the Standards register (both sync to the team).";
  }
  if (input.isStandardsKpi) {
    return "Standards counts sync from the KPI owner — your line updates when they save the register or monthly actuals.";
  }
  if (isSharedOutcomeMode(input.aggregationMode) && !input.isProcessOwner) {
    return "Shared outcome KPI — only the KPI owner enters official months; your line updates when they save (same database values).";
  }
  if (normalizeAggregationMode(input.aggregationMode) === "IndependentWeighted") {
    return "Independent weighted — enter your own monthly performance on this line.";
  }
  if (input.readOnlyMonths && !input.isProcessOwner) {
    return "Months are read-only — only the KPI owner enters official actuals on this line.";
  }
  if (input.readOnlyMonths) {
    return "Months are read-only on this line.";
  }
  return null;
}

export function processOwnerEligible(mode?: string | null, isStandardsKpi?: boolean): boolean {
  return isSharedOutcomeMode(mode) || Boolean(isStandardsKpi);
}

/** Whether month cells on the staff / individual scorecard grid accept direct entry. */
export function canEditScorecardMonths(input: {
  isStandardsKpi?: boolean;
  isProcessOwner?: boolean;
  performance?: { readOnlyMonths?: boolean; scorecardId?: string | null; status?: string | null } | null;
}): boolean {
  if (!input.performance?.scorecardId) return false;
  if (input.performance.status === "Locked") return false;
  if (input.isStandardsKpi && input.isProcessOwner) return true;
  return !input.performance.readOnlyMonths;
}
