import { describe, expect, it } from "vitest";
import { ScorecardStatus } from "#prisma";
import { effectiveSelfWeight } from "../src/scorecardWeights.js";

describe("effectiveSelfWeight", () => {
  it("uses scorecard weight when the snapshot is set", () => {
    expect(
      effectiveSelfWeight({ weight: 5, status: ScorecardStatus.Draft }, 8)
    ).toBe(5);
  });

  it("falls back to assignment weight when draft scorecard is still zero", () => {
    expect(
      effectiveSelfWeight({ weight: 0, status: ScorecardStatus.Draft }, 7.5)
    ).toBe(7.5);
  });

  it("uses assignment weight when no scorecard exists", () => {
    expect(effectiveSelfWeight(null, 4.2)).toBe(4.2);
  });

  it("keeps signed scorecard weight even when assignment drifted", () => {
    expect(
      effectiveSelfWeight({ weight: 6, status: ScorecardStatus.Submitted }, 3)
    ).toBe(6);
  });
});
