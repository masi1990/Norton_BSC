import { describe, expect, it } from "vitest";

import { Measure } from "#prisma";

import {
  averageAssigneeMonthSeries,
  combineMonthSeries
} from "../src/sharedKpiPerformance.js";

describe("KPI monthly aggregation matrix", () => {
  it("sums IndependentWeighted Number monthly performance across assignees", () => {
    const months = averageAssigneeMonthSeries(
      [
        [10, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [5, 15, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
      ],
      Measure.Number
    );

    expect(months.slice(0, 3)).toEqual([17, 35, 0]);
  });

  it("averages IndependentWeighted Percentage monthly performance across assignees", () => {
    const months = averageAssigneeMonthSeries(
      [
        [80, 90, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [60, 70, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
      ],
      Measure.Percentage
    );

    expect(months.slice(0, 3)).toEqual([70, 80, 0]);
  });

  it("sums DecomposedSum Number and averages DecomposedSum Percentage initiatives", () => {
    const numberMonths = combineMonthSeries(
      [
        [100, 50, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [25, 75, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
      ],
      Measure.Number
    );
    const percentageMonths = combineMonthSeries(
      [
        [90, 60, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
        [70, 100, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]
      ],
      Measure.Percentage
    );

    expect(numberMonths.slice(0, 3)).toEqual([125, 125, 0]);
    expect(percentageMonths.slice(0, 3)).toEqual([80, 80, 0]);
  });
});
