export type BscPerspective = "Financial" | "Customer" | "InternalProcess" | "LearningAndGrowth";

export const BSC_PERSPECTIVE_ORDER: readonly BscPerspective[] = [
  "Financial",
  "Customer",
  "InternalProcess",
  "LearningAndGrowth"
] as const;

export const BSC_PERSPECTIVE_LABELS: Record<BscPerspective, string> = {
  Financial: "Financial Perspective",
  Customer: "Customer Perspective",
  InternalProcess: "Internal Business Processes",
  LearningAndGrowth: "Learning and Growth"
};

export const BSC_PERSPECTIVE_SHORT_LABELS: Record<BscPerspective, string> = {
  Financial: "Financial",
  Customer: "Customer",
  InternalProcess: "Internal process",
  LearningAndGrowth: "Learning & growth"
};

/** Auto-distributed weight share per BSC quadrant (must sum to 100). */
export const BSC_PERSPECTIVE_TARGET_WEIGHTS: Record<BscPerspective, number> = {
  Financial: 15,
  Customer: 15,
  InternalProcess: 60,
  LearningAndGrowth: 10
};

export const BSC_PERSPECTIVE_ACCENT: Record<BscPerspective, string> = {
  Financial: "border-l-emerald-500",
  Customer: "border-l-sky-500",
  InternalProcess: "border-l-violet-500",
  LearningAndGrowth: "border-l-amber-500"
};
