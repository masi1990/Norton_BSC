import { describe, expect, it } from "vitest";
import { BalancedScorecardPerspective, KpiApplicabilityScope } from "#prisma";
import {
  activePerspectivesFromRows,
  expectedTotalWeightForTier,
  TIER_PERSPECTIVE_WEIGHTS,
  validatePerspectiveAssignmentWeights,
  validateWeightDistributionHardLimits,
  WEIGHT_TOLERANCE
} from "../src/staffTierPolicy.js";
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
    expect(v.expectedTotalWeight).toBe(100);
  });

  it("passes for Normal tier with no Learning & growth lines (expected total 90%)", () => {
    const rows = [
      { perspective: "Financial" as const, weight: 0 },
      { perspective: "Customer" as const, weight: 15 },
      { perspective: "InternalProcess" as const, weight: 75 }
    ];
    const active = activePerspectivesFromRows(rows);
    const sums = sumWeightsByPerspective(rows);
    const total = totalLineWeight(rows);
    expect(expectedTotalWeightForTier("Normal", active)).toBe(90);
    const v = validatePerspectiveAssignmentWeights(sums, total, "Normal", active);
    expect(v.ok).toBe(true);
    expect(v.expectedTotalWeight).toBe(90);
  });

  it("fails when Financial weight exceeds Normal tier zero budget", () => {
    const rows = [
      { perspective: "Financial" as const, weight: 15 },
      { perspective: "Customer" as const, weight: 15 },
      { perspective: "InternalProcess" as const, weight: 75 }
    ];
    const active = activePerspectivesFromRows(rows);
    const sums = sumWeightsByPerspective(rows);
    const v = validatePerspectiveAssignmentWeights(sums, 105, "Normal", active);
    expect(v.ok).toBe(false);
    expect(v.errors.some((e) => e.includes("Financial"))).toBe(true);
    expect(v.errors.some((e) => e.includes("105"))).toBe(true);
  });

  it("does not require Learning & growth weight when that perspective has no lines", () => {
    const rows = [
      { perspective: "Financial" as const, weight: 0 },
      { perspective: "Customer" as const, weight: 15 },
      { perspective: "InternalProcess" as const, weight: 75 }
    ];
    const active = activePerspectivesFromRows(rows);
    const sums = sumWeightsByPerspective(rows);
    const v = validatePerspectiveAssignmentWeights(sums, 90, "Normal", active);
    expect(v.ok).toBe(true);
    expect(v.errors.some((e) => e.includes("LearningAndGrowth"))).toBe(false);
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

  it("hard limits allow partial distribution under tier caps", () => {
    const rows = [
      { perspective: "Financial" as const, weight: 10 },
      { perspective: "Financial" as const, weight: 2.5 }
    ];
    const active = activePerspectivesFromRows(rows);
    const sums = sumWeightsByPerspective(rows);
    const total = totalLineWeight(rows);
    const v = validateWeightDistributionHardLimits(sums, total, "TopManagement", active);
    expect(v.ok).toBe(true);
    expect(total).toBe(12.5);
  });

  it("hard limits still reject exceeded perspective caps", () => {
    const rows = [{ perspective: "Financial" as const, weight: 15.1 }];
    const active = activePerspectivesFromRows(rows);
    const sums = sumWeightsByPerspective(rows);
    const v = validateWeightDistributionHardLimits(sums, 15.1, "TopManagement", active);
    expect(v.ok).toBe(false);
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
