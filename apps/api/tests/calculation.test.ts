import { describe, expect, it } from "vitest";
import { Measure } from "#prisma";
import {
  calculateScorecard,
  capPercentageMeasureValue,
  deriveCumulativeKri,
  deriveKriBand,
  deriveQuarterKri,
  deriveTargetProximityWarning,
  MAX_PERCENTAGE_MEASURE_VALUE,
  quarterKriThreshold
} from "../src/calculation.js";

describe("calculateScorecard", () => {
  it("calculates Number measure totals and weighted score", () => {
    const result = calculateScorecard({
      measure: Measure.Number,
      targetOutput: 100,
      weight: 20,
      months: [10, 10, 10, 5, 5, 5, 0, 0, 0, 20, 10, 0]
    });

    expect(result.q1.total).toBe(30);
    expect(result.q1.achieve).toBe(30);
    expect(result.q1.weighted).toBe(6);
    expect(result.cumulativeTotal).toBe(75);
    expect(result.cumulativeWeighted).toBe(15);
  });

  it("calculates Percentage measure using simple averages of quarter months", () => {
    const result = calculateScorecard({
      measure: Measure.Percentage,
      targetOutput: 80,
      weight: 10,
      months: [90, 0, 70, 80, 0, 0, 60, 60, 0, 100, 0, 0]
    });

    expect(result.q1.total).toBeCloseTo(53.3333333, 6);
    expect(result.q2.total).toBeCloseTo(26.6666667, 6);
    expect(result.q3.total).toBe(40);
    expect(result.q4.total).toBeCloseTo(33.3333333, 6);
    expect(result.q1.weighted).toBeCloseTo(6.6666667, 6);
    expect(result.cumulativeTotal).toBeCloseTo(38.3333333, 6);
    expect(result.cumulativeWeighted).toBeCloseTo(4.7916667, 6);
  });

  it("matches donor-funds Q1 example (Currency sum, achievement, weighted score)", () => {
    const result = calculateScorecard({
      measure: Measure.Currency,
      targetOutput: 374_204,
      weight: 10,
      months: [12_340, 56_780, 90_123, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    });

    expect(result.q1.total).toBe(159_243);
    expect(result.q1.achieve).toBeCloseTo(42.56, 2);
    expect(result.q1.weighted).toBeCloseTo(4.26, 2);
    expect(deriveQuarterKri(result.q1.total, 374_204)).toBe("OK");
    expect(quarterKriThreshold(374_204)).toBeCloseTo(84_195.9, 1);
  });

  it("caps Percentage measure achievement at 100%", () => {
    const result = calculateScorecard({
      measure: Measure.Percentage,
      targetOutput: 50,
      weight: 10,
      months: [100, 100, 100, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    });

    expect(result.q1.total).toBe(100);
    expect(result.q1.achieve).toBe(100);
    expect(result.q1.weighted).toBe(10);
  });

  it("caps weighted score at line weight when achievement exceeds 100%", () => {
    const result = calculateScorecard({
      measure: Measure.Currency,
      targetOutput: 123,
      weight: 5,
      months: [12, 113, 0, 8, 8, 8, 0, 0, 0, 0, 0, 0]
    });

    expect(result.q1.achieve).toBeGreaterThan(100);
    expect(result.q1.weighted).toBe(5);
    expect(result.q1.weighted).toBeLessThanOrEqual(5);
  });

  it("caps overachievement when policy disabled and computes legacy kri helpers", () => {
    const result = calculateScorecard({
      measure: Measure.Number,
      targetOutput: 100,
      weight: 10,
      months: [200, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      allowOverachievement: false
    });

    expect(result.q1.achieve).toBe(100);
    expect(result.policy.allowOverachievement).toBe(false);
    expect(deriveKriBand(80)).toBe("Green");
    expect(deriveKriBand(50)).toBe("Yellow");
    expect(deriveKriBand(49.99)).toBe("Red");
    expect(deriveTargetProximityWarning(20, 100)).toBe(true);
    expect(deriveTargetProximityWarning(25, 100)).toBe(false);
    expect(deriveQuarterKri(20, 100)).toBe("ADDRESS");
    expect(deriveCumulativeKri(89, 100)).toBe("ADDRESS");
    expect(deriveCumulativeKri(90, 100)).toBe("OK");
  });
});

describe("capPercentageMeasureValue", () => {
  it("clamps percentage targets and monthly actuals to 0–100", () => {
    expect(MAX_PERCENTAGE_MEASURE_VALUE).toBe(100);
    expect(capPercentageMeasureValue(1000)).toBe(100);
    expect(capPercentageMeasureValue(-5)).toBe(0);
    expect(capPercentageMeasureValue(72.5)).toBe(72.5);
  });
});
