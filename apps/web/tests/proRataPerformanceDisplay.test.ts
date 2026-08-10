import { describe, expect, it } from "vitest";
import {
  isAchievementPercentCapped,
  linePerformanceDisplay,
  periodTargetCaption,
  proRataTargetForPeriod,
  uncappedAchievementPercent
} from "../src/lib/proRataPerformanceDisplay";

describe("proRataPerformanceDisplay", () => {
  it("computes quarter pro-rata targets from the annual plan target", () => {
    expect(proRataTargetForPeriod(100, "Q1")).toBe(25);
    expect(proRataTargetForPeriod(100, "halfYear")).toBe(50);
    expect(proRataTargetForPeriod(100, "cumulative")).toBe(100);
  });

  it("labels period targets for display", () => {
    expect(periodTargetCaption("Q2")).toBe("Q2 target (50%)");
    expect(periodTargetCaption("halfYear")).toBe("Half-year target (50%)");
  });

  it("detects capped achievement percentages", () => {
    expect(isAchievementPercentCapped(100, 132.4)).toBe(true);
    expect(isAchievementPercentCapped(88, 88)).toBe(false);
  });

  it("computes uncapped achievement from YTD output", () => {
    expect(uncappedAchievementPercent(60, 100, "halfYear")).toBe(120);
  });

  it("uses YTD average for Percentage half-year total (not Q1+Q2 quarter averages)", () => {
    const perf = {
      month1: 10,
      month2: 20,
      month3: 30,
      month4: 0,
      month5: 0,
      month6: 0,
      month7: 0,
      month8: 0,
      month9: 0,
      month10: 0,
      month11: 0,
      month12: 0,
      q1Total: 20,
      q2Total: 0,
      q3Total: 0,
      q4Total: 0,
      q1Achieve: 80,
      q2Achieve: 20,
      q3Achieve: 0,
      q4Achieve: 0,
      q1Weighted: 12,
      q2Weighted: 3,
      q3Weighted: 0,
      q4Weighted: 0,
      cumulativeTotal: 10,
      cumulativeAchieve: 20,
      cumulativeWeighted: 15
    };

    const display = linePerformanceDisplay(perf, "halfYear", 100, 15, "Percentage");

    expect(display?.total).toBeCloseTo(10, 6);
    expect(display?.achieve).toBe(20);
    expect(display?.weighted).toBeCloseTo(3, 6);
  });

  it("uses Q1+Q2 sum for Number half-year total", () => {
    const perf = {
      month1: 10,
      month2: 10,
      month3: 10,
      month4: 5,
      month5: 5,
      month6: 5,
      month7: 0,
      month8: 0,
      month9: 0,
      month10: 0,
      month11: 0,
      month12: 0,
      q1Total: 30,
      q2Total: 15,
      q3Total: 0,
      q4Total: 0,
      q1Achieve: 120,
      q2Achieve: 90,
      q3Achieve: 0,
      q4Achieve: 0,
      q1Weighted: 20,
      q2Weighted: 18,
      q3Weighted: 0,
      q4Weighted: 0,
      cumulativeTotal: 45,
      cumulativeAchieve: 90,
      cumulativeWeighted: 38
    };

    const display = linePerformanceDisplay(perf, "halfYear", 100, 20, "Number");

    expect(display?.total).toBe(45);
    expect(display?.achieve).toBe(90);
    expect(display?.weighted).toBeCloseTo(18, 6);
  });

  it("separates year-end quarterly average from cumulative M1-M12 display", () => {
    const perf = {
      month1: 10,
      month2: 10,
      month3: 10,
      month4: 20,
      month5: 20,
      month6: 20,
      month7: 30,
      month8: 30,
      month9: 30,
      month10: 40,
      month11: 40,
      month12: 40,
      q1Total: 30,
      q2Total: 60,
      q3Total: 90,
      q4Total: 120,
      q1Achieve: 40,
      q2Achieve: 60,
      q3Achieve: 80,
      q4Achieve: 100,
      q1Weighted: 4,
      q2Weighted: 6,
      q3Weighted: 8,
      q4Weighted: 10,
      cumulativeTotal: 300,
      cumulativeAchieve: 100,
      cumulativeWeighted: 28
    };

    const yearEnd = linePerformanceDisplay(perf, "cumulative", 300, 10, "Number");
    const m1ToM12 = linePerformanceDisplay(perf, "all", 300, 10, "Number");

    expect(yearEnd?.total).toBe(75);
    expect(yearEnd?.achieve).toBe(70);
    expect(yearEnd?.weighted).toBe(7);
    expect(m1ToM12?.total).toBe(300);
    expect(m1ToM12?.achieve).toBe(100);
    expect(m1ToM12?.weighted).toBe(28);
    expect(m1ToM12?.targetCaption).toBe("Cumulative M1-M12 target (100%)");
  });
});
