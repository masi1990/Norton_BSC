export type KpiAggregationMode = "SharedOutcome" | "DecomposedSum" | "IndependentWeighted";

export const KPI_AGGREGATION_MODES: KpiAggregationMode[] = [
  "SharedOutcome",
  "DecomposedSum",
  "IndependentWeighted"
];

export const aggregationModeLabel: Record<KpiAggregationMode, string> = {
  SharedOutcome: "Shared outcome",
  DecomposedSum: "Decomposed sum",
  IndependentWeighted: "Independent weighted"
};

export const aggregationModeHelp: Record<KpiAggregationMode, string> = {
  SharedOutcome:
    "One number for the whole organisation; only the process owner enters official actuals.",
  DecomposedSum: "Each person owns part of the target; parts must add up to the parent target.",
  IndependentWeighted:
    "Each assignee enters their own monthly performance. Manager and CEO cards show the average across assignees."
};
