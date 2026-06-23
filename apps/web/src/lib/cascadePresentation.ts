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
  if (input.useCanonicalFinancialValues) {
    return "Official actuals come from the canonical financial table — months are read-only here.";
  }
  if (input.isStandardsKpi && !input.isProcessOwner) {
    return "Standards counts are maintained by the TC manager — your line shows the synced outcome.";
  }
  if (isSharedOutcomeMode(input.aggregationMode) && !input.isProcessOwner) {
    return "Shared outcome KPI — only the process owner enters official months; you may add contribution evidence.";
  }
  if (input.readOnlyMonths) {
    return "Months are read-only on this line.";
  }
  return null;
}

export function processOwnerEligible(mode?: string | null, isStandardsKpi?: boolean): boolean {
  return isSharedOutcomeMode(mode) || Boolean(isStandardsKpi);
}
