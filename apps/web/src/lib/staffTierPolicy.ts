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
