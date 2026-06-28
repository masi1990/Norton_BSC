import { BalancedScorecardPerspective, StaffScorecardTier } from "#prisma";
import { MAX_SCORECARD_WEIGHT } from "./perspectiveWeightDistribution.js";

/** Tier targets: percentage of the individual scorecard for each BSC perspective (sum 100). */
export const TIER_PERSPECTIVE_WEIGHTS: Record<
  StaffScorecardTier,
  Record<BalancedScorecardPerspective, number>
> = {
  TopManagement: {
    Financial: 15,
    Customer: 15,
    InternalProcess: 60,
    LearningAndGrowth: 10
  },
  Middle: {
    Financial: 10,
    Customer: 15,
    InternalProcess: 65,
    LearningAndGrowth: 10
  },
  Normal: {
    Financial: 0,
    Customer: 15,
    InternalProcess: 75,
    LearningAndGrowth: 10
  }
};

/** Rounding tolerance for perspective sums and total weight (target 100, max 100.01). */
export const WEIGHT_TOLERANCE = 0.01;

const ALL_PERSPECTIVES: BalancedScorecardPerspective[] = [
  "Financial",
  "Customer",
  "InternalProcess",
  "LearningAndGrowth"
];

/** Perspectives where the employee has at least one assignment line this year. */
export function activePerspectivesFromRows(
  rows: { perspective: BalancedScorecardPerspective }[]
): Set<BalancedScorecardPerspective> {
  return new Set(rows.map((row) => row.perspective));
}

/**
 * Expected total line weight for this employee: sum tier targets only for perspectives
 * that have assignments. Missing perspectives (e.g. no Learning & growth lines yet)
 * do not count toward the required total.
 */
export function expectedTotalWeightForTier(
  tier: StaffScorecardTier,
  activePerspectives: Iterable<BalancedScorecardPerspective>
): number {
  const targets = TIER_PERSPECTIVE_WEIGHTS[tier];
  let total = 0;
  for (const perspective of activePerspectives) {
    total += targets[perspective];
  }
  return total;
}

export type PerspectiveWeightValidation = {
  ok: boolean;
  errors: string[];
  expectedTotalWeight: number;
  activePerspectives: BalancedScorecardPerspective[];
};

export function validatePerspectiveAssignmentWeights(
  sums: Record<BalancedScorecardPerspective, number>,
  totalWeight: number,
  tier: StaffScorecardTier,
  activePerspectives: Set<BalancedScorecardPerspective> = new Set(ALL_PERSPECTIVES)
): PerspectiveWeightValidation {
  const target = TIER_PERSPECTIVE_WEIGHTS[tier];
  const errors: string[] = [];
  const activeList = ALL_PERSPECTIVES.filter((p) => activePerspectives.has(p));

  for (const p of activeList) {
    const got = sums[p] ?? 0;
    const t = target[p];
    if (got > t + WEIGHT_TOLERANCE) {
      errors.push(
        `Perspective ${p}: weight sum ${got.toFixed(2)}% exceeds tier target ${t}% (max ${(t + WEIGHT_TOLERANCE).toFixed(2)}%)`
      );
    } else if (Math.abs(got - t) > WEIGHT_TOLERANCE) {
      errors.push(
        `Perspective ${p}: expected sum ${t}% for tier ${tier}, current line weights sum to ${got.toFixed(2)}%`
      );
    }
  }

  const expectedTotalWeight = expectedTotalWeightForTier(tier, activePerspectives);

  if (totalWeight > MAX_SCORECARD_WEIGHT) {
    errors.push(`Total assignment line weights cannot exceed ${MAX_SCORECARD_WEIGHT}%, got ${totalWeight.toFixed(2)}%`);
  } else if (Math.abs(totalWeight - expectedTotalWeight) > WEIGHT_TOLERANCE) {
    errors.push(
      `Total assignment line weights expected ${expectedTotalWeight.toFixed(2)}% for assigned perspectives, got ${totalWeight.toFixed(2)}%`
    );
  }

  return { ok: errors.length === 0, errors, expectedTotalWeight, activePerspectives: activeList };
}

/** Hard limits for employee self-redistribution and plan signature (exceeded tier targets, total over 100.01). */
export function validateWeightDistributionHardLimits(
  sums: Record<BalancedScorecardPerspective, number>,
  totalWeight: number,
  tier: StaffScorecardTier,
  activePerspectives: Set<BalancedScorecardPerspective>
): { ok: boolean; errors: string[] } {
  const target = TIER_PERSPECTIVE_WEIGHTS[tier];
  const errors: string[] = [];

  for (const p of ALL_PERSPECTIVES) {
    if (!activePerspectives.has(p)) continue;
    const got = sums[p] ?? 0;
    const t = target[p];
    if (got > t + WEIGHT_TOLERANCE) {
      errors.push(
        `Perspective ${p}: weight sum ${got.toFixed(1)}% exceeds tier target ${t}% (max ${(t + WEIGHT_TOLERANCE).toFixed(2)}%)`
      );
    }
  }

  if (totalWeight > MAX_SCORECARD_WEIGHT) {
    errors.push(
      `Total assignment line weights cannot exceed ${MAX_SCORECARD_WEIGHT}%, got ${totalWeight.toFixed(1)}%`
    );
  }

  return { ok: errors.length === 0, errors };
}

/** Non-blocking notice when total weight is below the tier expectation (sign still allowed). */
export function weightDistributionSignWarning(
  totalWeight: number,
  expectedTotalWeight: number
): string | null {
  if (totalWeight > MAX_SCORECARD_WEIGHT) return null;
  if (Math.abs(totalWeight - expectedTotalWeight) <= WEIGHT_TOLERANCE) return null;
  return `Your line weights total ${totalWeight.toFixed(1)}%, which does not balance to the expected ${expectedTotalWeight.toFixed(1)}% for your assigned perspectives (up to ${WEIGHT_TOLERANCE}% rounding is allowed). You may still sign, but your distribution is not complete.`;
}

/** Shared reporting: one outcome, multiple assignees; individual differentiation via process owner and contribution. */
export const SHARED_KPI_SCORING_NOTES = {
  summary:
    "Use canonical / shared actuals for the KPI outcome. Differentiate people with isProcessOwner and contribution or collaboration signals (per product policy), not different actual values for the same financial fact."
} as const;
