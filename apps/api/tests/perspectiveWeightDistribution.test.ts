import { describe, expect, it } from "vitest";
import {
  CORPORATE_PERSPECTIVE_TARGET_WEIGHTS,
  MAX_SCORECARD_WEIGHT,
  redistributePerspectiveWeights,
  redistributePerspectiveWeightsForTier
} from "../src/perspectiveWeightDistribution.js";

describe("redistributePerspectiveWeights", () => {
  it("scales lines within each perspective to corporate top-management targets", () => {
    const rows = [
      { id: "f1", perspective: "Financial" as const, weight: 20 },
      { id: "f2", perspective: "Financial" as const, weight: 10 },
      { id: "c1", perspective: "Customer" as const, weight: 25 },
      { id: "i1", perspective: "InternalProcess" as const, weight: 40 },
      { id: "l1", perspective: "LearningAndGrowth" as const, weight: 5 }
    ];
    const byId = redistributePerspectiveWeights(rows);
    const financial = (byId.f1 ?? 0) + (byId.f2 ?? 0);
    const customer = byId.c1 ?? 0;
    const internal = byId.i1 ?? 0;
    const learning = byId.l1 ?? 0;
    expect(financial).toBeCloseTo(CORPORATE_PERSPECTIVE_TARGET_WEIGHTS.Financial, 4);
    expect(customer).toBeCloseTo(CORPORATE_PERSPECTIVE_TARGET_WEIGHTS.Customer, 4);
    expect(internal).toBeCloseTo(CORPORATE_PERSPECTIVE_TARGET_WEIGHTS.InternalProcess, 4);
    expect(learning).toBeCloseTo(CORPORATE_PERSPECTIVE_TARGET_WEIGHTS.LearningAndGrowth, 4);
    const total = Object.values(byId).reduce((sum, w) => sum + w, 0);
    expect(total).toBeLessThanOrEqual(MAX_SCORECARD_WEIGHT);
    expect(total).toBeCloseTo(100, 2);
  });

  it("zeros Financial lines for Normal tier while keeping other perspectives", () => {
    const rows = [
      { id: "f1", perspective: "Financial" as const, weight: 3.8 },
      { id: "f2", perspective: "Financial" as const, weight: 1.875 },
      { id: "f3", perspective: "Financial" as const, weight: 6.25 },
      { id: "c1", perspective: "Customer" as const, weight: 1.25 },
      { id: "i1", perspective: "InternalProcess" as const, weight: 75 },
      { id: "i2", perspective: "InternalProcess" as const, weight: 0 }
    ];
    const byId = redistributePerspectiveWeightsForTier("Normal", rows);
    expect(byId.f1).toBe(0);
    expect(byId.f2).toBe(0);
    expect(byId.f3).toBe(0);
    expect(byId.c1).toBeCloseTo(15, 1);
    expect((byId.i1 ?? 0) + (byId.i2 ?? 0)).toBeCloseTo(75, 1);
    const total = Object.values(byId).reduce((sum, w) => sum + w, 0);
    expect(total).toBeCloseTo(90, 1);
  });

  it("uses scorecard tier targets for individual auto-balance", () => {
    const rows = [
      { id: "f1", perspective: "Financial" as const, weight: 28.8 },
      { id: "c1", perspective: "Customer" as const, weight: 27.5 },
      { id: "i1", perspective: "InternalProcess" as const, weight: 60 },
      { id: "l1", perspective: "LearningAndGrowth" as const, weight: 0 }
    ];
    const byId = redistributePerspectiveWeightsForTier("TopManagement", rows);
    expect(byId.f1).toBeCloseTo(15, 1);
    expect(byId.c1).toBeCloseTo(15, 1);
    expect(byId.i1).toBeCloseTo(60, 1);
    expect(byId.l1).toBeCloseTo(10, 1);
    const total = Object.values(byId).reduce((sum, w) => sum + w, 0);
    expect(total).toBeLessThanOrEqual(MAX_SCORECARD_WEIGHT);
    expect(total).toBeCloseTo(100, 2);
  });

  it("distributes evenly when perspective lines have zero weight", () => {
    const rows = [
      { id: "l1", perspective: "LearningAndGrowth" as const, weight: 0 },
      { id: "l2", perspective: "LearningAndGrowth" as const, weight: 0 }
    ];
    const byId = redistributePerspectiveWeightsForTier("TopManagement", rows);
    expect(byId.l1).toBeCloseTo(5, 4);
    expect(byId.l2).toBeCloseTo(5, 4);
  });
});
