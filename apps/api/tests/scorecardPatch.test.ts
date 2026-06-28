import { describe, expect, it } from "vitest";
import { ScorecardStatus } from "#prisma";
import { mergeMonthPatches } from "../src/scorecardPatch.js";
import { scorecardToModeratedMonths } from "../src/sharedKpiPerformance.js";

const scorecardStub = (overrides: Record<string, unknown> = {}) =>
  ({
    status: ScorecardStatus.Submitted,
    weight: 10,
    moderatedWeight: 0,
    month1: 5,
    month2: 6,
    month3: 7,
    month4: 0,
    month5: 0,
    month6: 0,
    month7: 0,
    month8: 0,
    month9: 0,
    month10: 0,
    month11: 0,
    month12: 0,
    moderatedMonth1: 0,
    moderatedMonth2: 0,
    moderatedMonth3: 0,
    moderatedMonth4: 0,
    moderatedMonth5: 0,
    moderatedMonth6: 0,
    moderatedMonth7: 0,
    moderatedMonth8: 0,
    moderatedMonth9: 0,
    moderatedMonth10: 0,
    moderatedMonth11: 0,
    moderatedMonth12: 0,
    ...overrides
  }) as Parameters<typeof scorecardToModeratedMonths>[0];

describe("mergeMonthPatches", () => {
  it("updates only the months included in the patch", () => {
    const base = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120];
    const merged = mergeMonthPatches(base, { month1: 15, month4: 45 });
    expect(merged).toEqual([15, 20, 30, 45, 50, 60, 70, 80, 90, 100, 110, 120]);
  });

  it("leaves other quarters untouched when patching one quarter", () => {
    const base = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    const merged = mergeMonthPatches(base, { month5: 99, month6: 88 });
    expect(merged.slice(0, 3)).toEqual([1, 2, 3]);
    expect(merged.slice(3, 6)).toEqual([4, 99, 88]);
    expect(merged.slice(6)).toEqual([7, 8, 9, 10, 11, 12]);
  });
});

describe("scorecardToModeratedMonths", () => {
  it("falls back to self months for submitted lines (matches moderation + check views)", () => {
    const months = scorecardToModeratedMonths(scorecardStub(), { fallbackToSelf: true });
    expect(months.slice(0, 3)).toEqual([5, 6, 7]);
  });

  it("uses saved moderated months once moderation is saved", () => {
    const months = scorecardToModeratedMonths(
      scorecardStub({
        status: ScorecardStatus.Moderated,
        moderatedMonth1: 11,
        moderatedMonth2: 12,
        moderatedMonth3: 13
      }),
      { fallbackToSelf: true }
    );
    expect(months.slice(0, 3)).toEqual([11, 12, 13]);
  });
});
