import { describe, expect, it } from "vitest";
import { mergeMonthPatches } from "../src/scorecardPatch.js";

describe("mergeMonthPatches", () => {
  it("applies client patches then financial SSOT overrides", () => {
    const base = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const merged = mergeMonthPatches(base, { month2: 5, month3: 9 }, { month3: 100 });
    expect(merged[1]).toBe(5);
    expect(merged[2]).toBe(100);
  });
});
