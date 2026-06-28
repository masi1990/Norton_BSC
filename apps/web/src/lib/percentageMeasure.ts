export const MAX_PERCENTAGE_MEASURE_VALUE = 100;

export const isPercentageMeasure = (measure: string | null | undefined): boolean =>
  measure === "Percentage";

/** Cap targets and monthly actuals for Percentage-measure KPI lines. */
export const clampPercentageMeasureValue = (value: number): number =>
  Math.min(Math.max(0, value), MAX_PERCENTAGE_MEASURE_VALUE);

export const capTargetOutputForMeasure = (
  measure: string | null | undefined,
  value: number
): number => (isPercentageMeasure(measure) ? clampPercentageMeasureValue(value) : value);
