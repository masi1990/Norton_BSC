import { describe, expect, it } from "vitest";
import { BalancedScorecardPerspective, KpiApplicabilityScope } from "@prisma/client";
import { TIER_PERSPECTIVE_WEIGHTS, validatePerspectiveAssignmentWeights, WEIGHT_TOLERANCE } from "../src/staffTierPolicy.js";
import { sumWeightsByPerspective, totalLineWeight } from "../src/scorecardWeights.js";
import { resolveDepartmentsForCascade } from "../src/kpiScope.js";
describe("staff tier perspective validation", () => {
  it("passes for Normal tier when sums match policy", () => {
    const sums: Record<BalancedScorecardPerspective, number> = {
      Financial: 0,
      Customer: 15,
      InternalProcess: 75,
      LearningAndGrowth: 10
    };
    const v = validatePerspectiveAssignmentWeights(sums, 100, "Normal");
    expect(v.ok).toBe(true);
  });

  it("fails when a perspective is off (within tolerance check)", () => {
    const sums: Record<BalancedScorecardPerspective, number> = {
      Financial: 5,
      Customer: 15,
      InternalProcess: 70,
      LearningAndGrowth: 10
    };
    const v = validatePerspectiveAssignmentWeights(sums, 100, "Normal");
    expect(v.ok).toBe(false);
    expect(v.errors.length).toBeGreaterThan(0);
  });

  it("allows float tolerance", () => {
    const t = TIER_PERSPECTIVE_WEIGHTS.TopManagement.Financial;
    const sums: Record<BalancedScorecardPerspective, number> = {
      Financial: t + WEIGHT_TOLERANCE * 0.5,
      Customer: 15,
      InternalProcess: 60,
      LearningAndGrowth: 10
    };
    const v = validatePerspectiveAssignmentWeights(sums, 100, "TopManagement");
    expect(v.ok).toBe(true);
  });
});

describe("scorecard weight aggregation", () => {
  it("sums by perspective and total", () => {
    const rows = [
      { perspective: "Financial" as const, weight: 10 },
      { perspective: "Financial" as const, weight: 5 },
      { perspective: "Customer" as const, weight: 20 }
    ];
    const sums = sumWeightsByPerspective(rows);
    expect(sums.Financial).toBe(15);
    expect(sums.Customer).toBe(20);
    expect(sums.InternalProcess).toBe(0);
    expect(sums.LearningAndGrowth).toBe(0);
    expect(totalLineWeight(rows)).toBe(35);
  });
});

describe("cascade scope resolution", () => {
  it("resolves all departments for AllDepartments", () => {
    const ids = resolveDepartmentsForCascade(KpiApplicabilityScope.AllDepartments, ["a", "b"], [
      "d1",
      "d2",
      "d3"
    ]);
    expect(ids.sort()).toEqual(["d1", "d2", "d3"].sort());
  });

  it("resolves only selected for SelectedDepartments", () => {
    const ids = resolveDepartmentsForCascade(KpiApplicabilityScope.SelectedDepartments, ["d1", "d2"], [
      "d1",
      "d2",
      "d3"
    ]);
    expect(ids).toEqual(["d1", "d2"]);
  });
});
