import { BalancedScorecardPerspective, StaffScorecardTier } from "@prisma/client";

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

export const WEIGHT_TOLERANCE = 0.02;

const ALL_PERSPECTIVES: BalancedScorecardPerspective[] = [
  "Financial",
  "Customer",
  "InternalProcess",
  "LearningAndGrowth"
];

export function validatePerspectiveAssignmentWeights(
  sums: Record<BalancedScorecardPerspective, number>,
  totalWeight: number,
  tier: StaffScorecardTier
): { ok: boolean; errors: string[] } {
  const target = TIER_PERSPECTIVE_WEIGHTS[tier];
  const errors: string[] = [];
  for (const p of ALL_PERSPECTIVES) {
    const got = sums[p] ?? 0;
    if (Math.abs(got - target[p]) > WEIGHT_TOLERANCE) {
      errors.push(
        `Perspective ${p}: expected sum ${target[p]}% for tier ${tier}, current line weights sum to ${got.toFixed(2)}%`
      );
    }
  }
  if (Math.abs(totalWeight - 100) > WEIGHT_TOLERANCE) {
    errors.push(`Total assignment line weights expected 100%, got ${totalWeight.toFixed(2)}%`);
  }
  return { ok: errors.length === 0, errors };
}

/** Shared reporting: one outcome, multiple assignees; individual differentiation via process owner and contribution. */
export const SHARED_KPI_SCORING_NOTES = {
  summary:
    "Use canonical / shared actuals for the KPI outcome. Differentiate people with isProcessOwner and contribution or collaboration signals (per product policy), not different actual values for the same financial fact."
} as const;
