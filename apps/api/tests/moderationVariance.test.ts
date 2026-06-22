import { describe, expect, it } from "vitest";
import { hasModeratedMonthVariance, monthsForVarianceView } from "../src/moderationVariance.js";

describe("moderationVariance", () => {
  it("flags variance when moderated months differ", () => {
    const series = [
      monthsForVarianceView([10, 10, 10, 0, 0, 0, 0, 0, 0, 0, 0, 0], "Q1"),
      monthsForVarianceView([50, 50, 50, 0, 0, 0, 0, 0, 0, 0, 0, 0], "Q1")
    ];
    expect(hasModeratedMonthVariance(series)).toBe(true);
  });

  it("ignores achievement differences when moderated months match", () => {
    const months = [25, 25, 25, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const series = [monthsForVarianceView(months, "Q1"), monthsForVarianceView(months, "Q1")];
    expect(hasModeratedMonthVariance(series)).toBe(false);
  });
});
