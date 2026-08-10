import { describe, expect, it } from "vitest";
import { REVIEW_PERIOD_TABS, reviewDetailPresentationForView } from "@/lib/reviewPerformanceView";

describe("reviewDetailPresentationForView", () => {
  it("keeps year-end average separate from cumulative M1-M12", () => {
    expect(REVIEW_PERIOD_TABS.map((tab) => tab.key)).toContain("cumulative");
    expect(REVIEW_PERIOD_TABS.map((tab) => tab.key)).toContain("all");

    expect(reviewDetailPresentationForView("cumulative")).toEqual({
      kind: "quarterlyAverage",
      quarters: ["Q1", "Q2", "Q3", "Q4"]
    });

    expect(reviewDetailPresentationForView("all")).toEqual({
      kind: "months",
      quarters: ["Q1", "Q2", "Q3", "Q4"],
      monthIndexes: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]
    });
  });
});
