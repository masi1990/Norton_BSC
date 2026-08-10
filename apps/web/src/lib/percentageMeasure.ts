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

/** Parent KPI target from initiative lines: Percentage → average; Number/Currency → sum. */
export const rollupInitiativeTargets = (
  measure: string | null | undefined,
  values: Array<number | string | null | undefined>
): number => {
  const nums = values
    .map((value) => Number(value))
    .filter((value) => Number.isFinite(value));
  if (nums.length === 0) return 0;
  const total = nums.reduce((acc, value) => acc + value, 0);
  const rolled = isPercentageMeasure(measure) ? total / nums.length : total;
  return capTargetOutputForMeasure(measure, rolled);
};
