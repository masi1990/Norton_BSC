export type StaffScorecardTier = "TopManagement" | "Middle" | "Normal";

export type TierPerspective = "Financial" | "Customer" | "InternalProcess" | "LearningAndGrowth";

/** Mirrors API `staffTierPolicy.ts` — percentage of individual card weight per quadrant (sum 100). */
export const TIER_PERSPECTIVE_WEIGHTS: Record<
  StaffScorecardTier,
  Record<TierPerspective, number>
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

export const TIER_LABEL: Record<StaffScorecardTier, string> = {
  TopManagement: "Top management",
  Middle: "Middle management",
  Normal: "Normal staff"
};

export const tierDistributionSummary = (tier: StaffScorecardTier): string => {
  const w = TIER_PERSPECTIVE_WEIGHTS[tier];
  return `Financial ${w.Financial}% · Customer ${w.Customer}% · Internal process ${w.InternalProcess}% · Learning & growth ${w.LearningAndGrowth}%`;
};
