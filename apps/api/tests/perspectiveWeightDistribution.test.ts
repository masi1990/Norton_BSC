import { describe, expect, it } from "vitest";
import {
  computeEvenCorporateKpiWeights,
  CORPORATE_PERSPECTIVE_TARGET_WEIGHTS,
  MAX_SCORECARD_WEIGHT,
  redistributeIndividualAssignmentWeightsForTier,
  redistributePerspectiveWeights,
  redistributePerspectiveWeightsForTier,
  roundRedistributedWeightsForStorage
} from "../src/perspectiveWeightDistribution.js";
import { TIER_PERSPECTIVE_WEIGHTS, WEIGHT_TOLERANCE } from "../src/staffTierPolicy.js";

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

  it("even-splits when a new zero-weight line is added within an on-target perspective", () => {
    const rows = [
      { id: "f1", perspective: "Financial" as const, weight: 7.5 },
      { id: "f2", perspective: "Financial" as const, weight: 7.5 },
      { id: "f3", perspective: "Financial" as const, weight: 0 }
    ];
    const byId = redistributeIndividualAssignmentWeightsForTier("TopManagement", rows);
    expect(byId.f1).toBeCloseTo(5, 1);
    expect(byId.f2).toBeCloseTo(5, 1);
    expect(byId.f3).toBeCloseTo(5, 1);
    expect((byId.f1 ?? 0) + (byId.f2 ?? 0) + (byId.f3 ?? 0)).toBeCloseTo(15, 2);
  });

  it("scales down when a perspective exceeds its tier target", () => {
    const rows = [
      { id: "f1", perspective: "Financial" as const, weight: 10 },
      { id: "f2", perspective: "Financial" as const, weight: 8.8 }
    ];
    const byId = redistributeIndividualAssignmentWeightsForTier("TopManagement", rows);
    expect((byId.f1 ?? 0) + (byId.f2 ?? 0)).toBeCloseTo(15, 2);
    expect(byId.f1).toBeCloseTo(7.98, 1);
    expect(byId.f2).toBeCloseTo(7.02, 1);
  });

  it("stores one-decimal weights without exceeding perspective targets after rounding", () => {
    const rows = [
      { id: "f1", perspective: "Financial" as const, weight: 4 },
      { id: "f2", perspective: "Financial" as const, weight: 4 },
      { id: "f3", perspective: "Financial" as const, weight: 4 },
      { id: "f4", perspective: "Financial" as const, weight: 4 },
      { id: "c1", perspective: "Customer" as const, weight: 15 },
      { id: "i1", perspective: "InternalProcess" as const, weight: 60 },
      { id: "l1", perspective: "LearningAndGrowth" as const, weight: 10 }
    ];
    const byId = redistributeIndividualAssignmentWeightsForTier("TopManagement", rows);
    const stored = roundRedistributedWeightsForStorage(
      rows,
      byId,
      TIER_PERSPECTIVE_WEIGHTS.TopManagement
    );
    const financial =
      (stored.f1 ?? 0) + (stored.f2 ?? 0) + (stored.f3 ?? 0) + (stored.f4 ?? 0);
    expect(financial).toBeLessThanOrEqual(
      TIER_PERSPECTIVE_WEIGHTS.TopManagement.Financial + WEIGHT_TOLERANCE
    );
    expect(financial).toBeCloseTo(TIER_PERSPECTIVE_WEIGHTS.TopManagement.Financial, 2);
    const total = Object.values(stored).reduce((sum, w) => sum + w, 0);
    expect(total).toBeLessThanOrEqual(MAX_SCORECARD_WEIGHT);
    expect(total).toBeCloseTo(100, 2);
  });

  it("apportions stored weights to exact tier targets (no ±0.1% delta)", () => {
    const rows = [
      { id: "f1", perspective: "Financial" as const, weight: 3.8 },
      { id: "f2", perspective: "Financial" as const, weight: 3.8 },
      { id: "f3", perspective: "Financial" as const, weight: 3.8 },
      { id: "f4", perspective: "Financial" as const, weight: 3.6 },
      { id: "c1", perspective: "Customer" as const, weight: 5.04 },
      { id: "c2", perspective: "Customer" as const, weight: 9.96 },
      { id: "i1", perspective: "InternalProcess" as const, weight: 9.95 },
      { id: "i2", perspective: "InternalProcess" as const, weight: 50.05 },
      { id: "l1", perspective: "LearningAndGrowth" as const, weight: 10 }
    ];
    const byId = redistributeIndividualAssignmentWeightsForTier("TopManagement", rows);
    const stored = roundRedistributedWeightsForStorage(
      rows,
      byId,
      TIER_PERSPECTIVE_WEIGHTS.TopManagement
    );
    const sumByPerspective = {
      Financial: (stored.f1 ?? 0) + (stored.f2 ?? 0) + (stored.f3 ?? 0) + (stored.f4 ?? 0),
      Customer: (stored.c1 ?? 0) + (stored.c2 ?? 0),
      InternalProcess: (stored.i1 ?? 0) + (stored.i2 ?? 0),
      LearningAndGrowth: stored.l1 ?? 0
    };
    for (const perspective of Object.keys(TIER_PERSPECTIVE_WEIGHTS.TopManagement) as Array<
      keyof (typeof TIER_PERSPECTIVE_WEIGHTS)["TopManagement"]
    >) {
      const target = TIER_PERSPECTIVE_WEIGHTS.TopManagement[perspective];
      const got = sumByPerspective[perspective];
      expect(Math.abs(got - target)).toBeLessThanOrEqual(WEIGHT_TOLERANCE);
    }
    const total = Object.values(stored).reduce((sum, w) => sum + w, 0);
    expect(total).toBeCloseTo(100, 2);
  });
});

describe("computeEvenCorporateKpiWeights", () => {
  it("even-splits Financial 15 across 4 lines (3.75 each)", () => {
    const rows = [
      { id: "f1", perspective: "Financial" as const, weight: 99 },
      { id: "f2", perspective: "Financial" as const, weight: 1 },
      { id: "f3", perspective: "Financial" as const, weight: 0 },
      { id: "f4", perspective: "Financial" as const, weight: 50 }
    ];
    const byId = computeEvenCorporateKpiWeights(rows);
    expect(byId.f1).toBe(3.8);
    expect(byId.f2).toBe(3.8);
    expect(byId.f3).toBe(3.7);
    expect(byId.f4).toBe(3.7);
    const values = ["f1", "f2", "f3", "f4"].map((id) => byId[id] ?? 0);
    expect(values.reduce((a, b) => a + b, 0)).toBeCloseTo(15, 10);
    expect(new Set(values.map((v) => v.toFixed(1))).size).toBeLessThanOrEqual(2);
    for (const v of values) {
      expect(Math.abs(v - 3.75)).toBeLessThanOrEqual(0.05 + 1e-9);
    }
  });

  it("sums InternalProcess lines exactly to 60 for a large set", () => {
    const rows = Array.from({ length: 98 }, (_, i) => ({
      id: `i${i}`,
      perspective: "InternalProcess" as const,
      weight: 2
    }));
    const byId = computeEvenCorporateKpiWeights(rows);
    const sum = Object.values(byId).reduce((a, b) => a + b, 0);
    expect(sum).toBeCloseTo(60, 10);
    expect(sum).toBeLessThanOrEqual(MAX_SCORECARD_WEIGHT);
  });

  it("four populated perspectives sum to 100 and stay within 100.01", () => {
    const rows = [
      { id: "f1", perspective: "Financial" as const, weight: 10 },
      { id: "f2", perspective: "Financial" as const, weight: 10 },
      { id: "f3", perspective: "Financial" as const, weight: 10 },
      { id: "f4", perspective: "Financial" as const, weight: 10 },
      ...Array.from({ length: 9 }, (_, i) => ({
        id: `c${i}`,
        perspective: "Customer" as const,
        weight: 5
      })),
      ...Array.from({ length: 98 }, (_, i) => ({
        id: `i${i}`,
        perspective: "InternalProcess" as const,
        weight: 1
      })),
      ...Array.from({ length: 6 }, (_, i) => ({
        id: `l${i}`,
        perspective: "LearningAndGrowth" as const,
        weight: 3
      }))
    ];
    const byId = computeEvenCorporateKpiWeights(rows);
    const sumPerspective = (p: string) =>
      rows.filter((r) => r.perspective === p).reduce((s, r) => s + (byId[r.id] ?? 0), 0);
    expect(sumPerspective("Financial")).toBeCloseTo(15, 10);
    expect(sumPerspective("Customer")).toBeCloseTo(15, 10);
    expect(sumPerspective("InternalProcess")).toBeCloseTo(60, 10);
    expect(sumPerspective("LearningAndGrowth")).toBeCloseTo(10, 10);
    const total = Object.values(byId).reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(100, 10);
    expect(total).toBeLessThanOrEqual(MAX_SCORECARD_WEIGHT);
  });

  it("skips empty perspectives without reallocating their target", () => {
    const rows = [
      { id: "f1", perspective: "Financial" as const, weight: 1 },
      { id: "c1", perspective: "Customer" as const, weight: 1 }
    ];
    const byId = computeEvenCorporateKpiWeights(rows);
    expect(byId.f1).toBeCloseTo(15, 10);
    expect(byId.c1).toBeCloseTo(15, 10);
    const total = Object.values(byId).reduce((a, b) => a + b, 0);
    expect(total).toBeCloseTo(30, 10);
  });

  it("is idempotent when run twice on the same equalized result shape", () => {
    const rows = [
      { id: "l1", perspective: "LearningAndGrowth" as const, weight: 7 },
      { id: "l2", perspective: "LearningAndGrowth" as const, weight: 3 }
    ];
    const first = computeEvenCorporateKpiWeights(rows);
    const second = computeEvenCorporateKpiWeights(
      rows.map((r) => ({ ...r, weight: first[r.id] ?? 0 }))
    );
    expect(second).toEqual(first);
  });
});
