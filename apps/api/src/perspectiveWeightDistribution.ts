import { BalancedScorecardPerspective, StaffScorecardTier } from "#prisma";
import { TIER_PERSPECTIVE_WEIGHTS } from "./staffTierPolicy.js";

/** Maximum total scorecard weight (allows minor rounding drift). */
export const MAX_SCORECARD_WEIGHT = 100.01;

/** Maximum achievement % for Percentage measures and weighted-score roll-up caps. */
export const MAX_ACHIEVEMENT_PERCENT = 100;

export const CORPORATE_PERSPECTIVE_ORDER: BalancedScorecardPerspective[] = [
  "Financial",
  "Customer",
  "InternalProcess",
  "LearningAndGrowth"
];

/** Corporate / top-management perspective budget (sums to 100). */
export const CORPORATE_PERSPECTIVE_TARGET_WEIGHTS: Record<BalancedScorecardPerspective, number> = {
  Financial: 15,
  Customer: 15,
  InternalProcess: 60,
  LearningAndGrowth: 10
};

export type PerspectiveWeightRow = {
  id: string;
  perspective: BalancedScorecardPerspective;
  weight: number;
};

/**
 * Spread line weights within each perspective to hit target shares.
 * Last line in each perspective absorbs rounding remainder so the perspective sums exactly.
 */
export const redistributePerspectiveWeights = (
  rows: PerspectiveWeightRow[],
  targetWeights: Record<BalancedScorecardPerspective, number> = CORPORATE_PERSPECTIVE_TARGET_WEIGHTS
): Record<string, number> => {
  const byId: Record<string, number> = {};
  for (const perspective of CORPORATE_PERSPECTIVE_ORDER) {
    const perspectiveRows = rows.filter((r) => r.perspective === perspective);
    if (perspectiveRows.length === 0) continue;
    const target = targetWeights[perspective];
    const originalTotal = perspectiveRows.reduce((sum, row) => sum + Number(row.weight || 0), 0);
    if (originalTotal > 0) {
      let assigned = 0;
      perspectiveRows.forEach((row, index) => {
        const raw = (Number(row.weight || 0) / originalTotal) * target;
        const normalized =
          index === perspectiveRows.length - 1 ? target - assigned : Number(raw.toFixed(4));
        byId[row.id] = Number(normalized.toFixed(4));
        assigned += byId[row.id];
      });
    } else {
      const even = Number((target / perspectiveRows.length).toFixed(4));
      let assigned = 0;
      perspectiveRows.forEach((row, index) => {
        const normalized = index === perspectiveRows.length - 1 ? target - assigned : even;
        byId[row.id] = Number(normalized.toFixed(4));
        assigned += byId[row.id];
      });
    }
  }
  return byId;
};

/** Individual-card redistribution using the employee's scorecard tier targets. */
export const redistributePerspectiveWeightsForTier = (
  tier: StaffScorecardTier,
  rows: PerspectiveWeightRow[]
): Record<string, number> => redistributePerspectiveWeights(rows, TIER_PERSPECTIVE_WEIGHTS[tier]);

/** Cap a weighted-score roll-up so it never exceeds 100. */
export const capWeightedScoreTotal = (value: number): number =>
  Math.min(Math.max(0, value), MAX_ACHIEVEMENT_PERCENT);
