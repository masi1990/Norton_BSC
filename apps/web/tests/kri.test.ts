import { describe, expect, it } from "vitest";
import { kriForPerformancePeriod } from "../src/lib/kri";

const perf = {
  q1Total: 100,
  q2Total: 100,
  q3Total: 100,
  q4Total: 100,
  cumulativeTotal: 400,
  cumulativeAchieve: 100,
  month1: 100,
  month2: 0,
  month3: 0,
  month4: 0,
  month5: 0,
  month6: 0,
  month7: 0,
  month8: 0,
  month9: 0,
  month10: 0,
  month11: 0,
  month12: 0
};

describe("kriForPerformancePeriod", () => {
  it("does not mark zero-weight KPI lines as OK", () => {
    expect(kriForPerformancePeriod(perf, "Q1", 100, "Number", { lineWeight: 0 })).toBe("ADDRESS");
  });

  it("does not calculate KRI for simple year-end average display", () => {
    expect(kriForPerformancePeriod(perf, "cumulative", 100, "Number", { suppressCumulativeKri: true })).toBeNull();
  });
});
