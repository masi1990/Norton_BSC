/** Mirrors API `staffTierPolicy` — keep in sync with `apps/api/src/staffTierPolicy.ts`. */

export type StaffScorecardTier = "TopManagement" | "Middle" | "Normal";

export type BscPerspective = "Financial" | "Customer" | "InternalProcess" | "LearningAndGrowth";

export const STAFF_SCORECARD_TIERS: readonly StaffScorecardTier[] = [
  "TopManagement",
  "Middle",
  "Normal"
];

export const TIER_PERSPECTIVE_WEIGHTS: Record<StaffScorecardTier, Record<BscPerspective, number>> = {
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

export const TIER_LABEL: Record<StaffScorecardTier, string> = {
  TopManagement: "Top management",
  Middle: "Middle management",
  Normal: "Normal staff"
};

/** Rounding tolerance for perspective sums and total weight (target 100, max 100.01). */
export const WEIGHT_TOLERANCE = 0.01;

export const MAX_SCORECARD_WEIGHT = 100.01;

export function expectedTotalWeightForTier(
  tier: StaffScorecardTier,
  activePerspectives: readonly BscPerspective[]
): number {
  const targets = TIER_PERSPECTIVE_WEIGHTS[tier];
  return activePerspectives.reduce((sum, perspective) => sum + targets[perspective], 0);
}

const PERSPECTIVE_GUIDE_LABEL: Record<BscPerspective, string> = {
  Financial: "Financial",
  Customer: "Customer",
  InternalProcess: "Internal process",
  LearningAndGrowth: "Learning & growth"
};

const PERSPECTIVE_ORDER: readonly BscPerspective[] = [
  "Financial",
  "Customer",
  "InternalProcess",
  "LearningAndGrowth"
];

export function formatTierWeightGuide(tier: StaffScorecardTier): string {
  const weights = TIER_PERSPECTIVE_WEIGHTS[tier];
  return PERSPECTIVE_ORDER.map((p) => `${PERSPECTIVE_GUIDE_LABEL[p]} ${weights[p]}%`).join(", ");
}

export function tierLabel(tier: string | null | undefined): string {
  if (!tier) return "—";
  if (tier in TIER_LABEL) {
    return TIER_LABEL[tier as StaffScorecardTier];
  }
  return tier;
}

export function isStaffScorecardTier(value: string): value is StaffScorecardTier {
  return (STAFF_SCORECARD_TIERS as readonly string[]).includes(value);
}

/** Hard limits for employee self-redistribution and plan signature (exceeded tier targets, total over 100.01). */
export function validateWeightDistributionHardLimits(
  sums: Record<BscPerspective, number>,
  totalWeight: number,
  tier: StaffScorecardTier,
  activePerspectives: ReadonlySet<BscPerspective>
): { ok: boolean; errors: string[] } {
  const target = TIER_PERSPECTIVE_WEIGHTS[tier];
  const errors: string[] = [];

  for (const p of PERSPECTIVE_ORDER) {
    if (!activePerspectives.has(p)) continue;
    const got = sums[p] ?? 0;
    const t = target[p];
    if (got > t + WEIGHT_TOLERANCE) {
      errors.push(
        `${PERSPECTIVE_GUIDE_LABEL[p]}: weight sum ${got.toFixed(1)}% exceeds tier target ${t}%`
      );
    }
  }

  if (totalWeight > MAX_SCORECARD_WEIGHT) {
    errors.push(
      `Total line weights cannot exceed ${MAX_SCORECARD_WEIGHT}%, current draft is ${totalWeight.toFixed(1)}%`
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
