import { describe, expect, it } from "vitest";

import { Measure } from "#prisma";

import {

  calculateScorecard,

  capPercentageMeasureValue,

  cumulativeTotalThroughQuarter,

  deriveCumulativeKri,

  deriveKriBand,

  deriveQuarterKri,

  deriveTargetProximityWarning,

  MAX_PERCENTAGE_MEASURE_VALUE,

  proRataTargetForQuarter,

  proRataQuarterAchieve,

  QUARTER_KRI_SHARES,

  quarterKriThreshold,

  rollupInitiativeTargets,

  halfYearWeightedScore,
  halfYearYtdAchievePercent

} from "../src/calculation.js";



describe("calculateScorecard", () => {

  it("calculates Number measure with pro-rata quarter achievement", () => {

    const result = calculateScorecard({

      measure: Measure.Number,

      targetOutput: 100,

      weight: 20,

      months: [10, 10, 10, 5, 5, 5, 0, 0, 0, 20, 10, 0],

      allowOverachievement: true

    });



    expect(result.q1.total).toBe(30);

    expect(result.q1.achieve).toBeCloseTo(120, 2);

    expect(result.q1.weighted).toBe(20);

    expect(result.q2.achieve).toBeCloseTo(30, 2);

    expect(result.q2.weighted).toBeCloseTo(6, 2);

    expect(result.cumulativeTotal).toBe(75);

    expect(result.cumulativeAchieve).toBe(75);

    expect(result.cumulativeWeighted).toBe(15);

    expect(result.policy.formulaVersion).toBe("v3.0.0");

  });



  it("calculates Percentage measure using pro-rata cumulative targets", () => {

    const result = calculateScorecard({

      measure: Measure.Percentage,

      targetOutput: 80,

      weight: 10,

      months: [90, 0, 70, 80, 0, 0, 60, 60, 0, 100, 0, 0]

    });



    expect(result.q1.total).toBeCloseTo(53.3333333, 6);

    expect(result.q1.achieve).toBe(100);

    expect(result.q1.weighted).toBe(10);

    expect(result.q2.total).toBeCloseTo(26.6666667, 6);

    expect(result.q2.achieve).toBeCloseTo(66.6666667, 4);

    expect(result.q3.total).toBe(40);

    expect(result.q3.achieve).toBeCloseTo(66.6666667, 4);

    expect(result.cumulativeTotal).toBeCloseTo(38.3333333, 6);

  });



  it("matches donor-funds Q1 example (Currency sum, pro-rata achievement, weighted score)", () => {

    const result = calculateScorecard({

      measure: Measure.Currency,

      targetOutput: 374_204,

      weight: 10,

      months: [12_340, 56_780, 90_123, 0, 0, 0, 0, 0, 0, 0, 0, 0],

      allowOverachievement: true

    });



    expect(result.q1.total).toBe(159_243);

    expect(proRataTargetForQuarter(374_204, 1)).toBeCloseTo(93_551, 0);

    expect(result.q1.achieve).toBeCloseTo(170.22, 1);

    expect(result.q1.weighted).toBe(10);

    expect(deriveQuarterKri(result.q1.total, 374_204, QUARTER_KRI_SHARES[1])).toBe("OK");

    expect(quarterKriThreshold(374_204, QUARTER_KRI_SHARES[1])).toBeCloseTo(84_195.9, 1);

  });



  it("matches Testing KPI Q1 example (Percentage target 100, months 30/30/30, weight 1%)", () => {

    const result = calculateScorecard({

      measure: Measure.Percentage,

      targetOutput: 100,

      weight: 1,

      months: [30, 30, 30, 0, 0, 0, 0, 0, 0, 0, 0, 0]

    });



    expect(result.q1.total).toBe(30);

    expect(proRataTargetForQuarter(100, 1)).toBe(25);

    expect(result.q1.achieve).toBe(100);

    expect(result.q1.weighted).toBe(1);

  });



  it("applies pro-rata KRI shares through each quarter", () => {

    const target = 100;

    const months = [8, 8, 8, 5, 5, 5, 0, 0, 0, 0, 0, 0];



    expect(

      deriveQuarterKri(cumulativeTotalThroughQuarter(Measure.Number, months, 1), target, QUARTER_KRI_SHARES[1])

    ).toBe("OK");

    expect(

      deriveQuarterKri(cumulativeTotalThroughQuarter(Measure.Number, months, 2), target, QUARTER_KRI_SHARES[2])

    ).toBe("ADDRESS");

    expect(

      deriveQuarterKri(cumulativeTotalThroughQuarter(Measure.Number, months, 3), target, QUARTER_KRI_SHARES[3])

    ).toBe("ADDRESS");

    expect(quarterKriThreshold(target, QUARTER_KRI_SHARES[2])).toBe(45);

    expect(quarterKriThreshold(target, QUARTER_KRI_SHARES[3])).toBe(67.5);

    expect(quarterKriThreshold(target, QUARTER_KRI_SHARES[4])).toBe(90);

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



  it("caps % achievement at 100 by default so weighted score cannot exceed line weight", () => {

    const result = calculateScorecard({

      measure: Measure.Currency,

      targetOutput: 123,

      weight: 5,

      months: [12, 113, 0, 8, 8, 8, 0, 0, 0, 0, 0, 0]

    });



    expect(result.q1.achieve).toBe(100);

    expect(result.q1.weighted).toBe(5);

    expect(result.policy.allowOverachievement).toBe(false);

  });



  it("can still allow overachievement when policy explicitly enabled", () => {

    const result = calculateScorecard({

      measure: Measure.Currency,

      targetOutput: 123,

      weight: 5,

      months: [12, 113, 0, 8, 8, 8, 0, 0, 0, 0, 0, 0],

      allowOverachievement: true

    });



    expect(result.q1.achieve).toBeGreaterThan(100);

    expect(result.q1.weighted).toBe(5);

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

    expect(deriveTargetProximityWarning(20, 100, QUARTER_KRI_SHARES[1])).toBe(true);

    expect(deriveTargetProximityWarning(25, 100, QUARTER_KRI_SHARES[1])).toBe(false);

    expect(deriveQuarterKri(20, 100, QUARTER_KRI_SHARES[1])).toBe("ADDRESS");

    expect(deriveCumulativeKri(89, 100)).toBe("ADDRESS");

    expect(deriveCumulativeKri(90, 100)).toBe("OK");

  });



  it("proRataQuarterAchieve uses cumulative output through the quarter", () => {

    expect(

      proRataQuarterAchieve(30, 100, 1, true, Measure.Number)

    ).toBeCloseTo(120, 2);

    expect(

      proRataQuarterAchieve(45, 100, 2, true, Measure.Number)

    ).toBeCloseTo(90, 2);

  });

  it("Q2 uses M4–M6 only vs 50% target; half-year uses M1–M6 vs 50%", () => {
    const result = calculateScorecard({
      measure: Measure.Percentage,
      targetOutput: 100,
      weight: 5,
      months: [20, 20, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0]
    });

    expect(result.q1.total).toBe(20);
    expect(result.q2.total).toBe(0);
    expect(result.q2.achieve).toBe(0);
    expect(result.q2.weighted).toBe(0);
    expect(halfYearYtdAchievePercent([20, 20, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0], Measure.Percentage, 100)).toBeCloseTo(20, 1);
  });

  it("halfYearWeightedScore caps at line weight", () => {

    expect(halfYearWeightedScore(55.9, 43.3)).toBeCloseTo(24.2, 1);

    expect(halfYearWeightedScore(120, 20)).toBe(20);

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

describe("rollupInitiativeTargets", () => {
  it("sums Number and Currency initiative targets", () => {
    expect(rollupInitiativeTargets(Measure.Number, [40, 60])).toBe(100);
    expect(rollupInitiativeTargets(Measure.Currency, [10, 20, 30])).toBe(60);
  });

  it("averages Percentage initiative targets", () => {
    expect(rollupInitiativeTargets(Measure.Percentage, [100, 100, 100, 100, 100, 100])).toBe(100);
    expect(rollupInitiativeTargets(Measure.Percentage, [80, 100])).toBe(90);
  });
});
