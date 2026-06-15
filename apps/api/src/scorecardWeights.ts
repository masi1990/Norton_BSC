import { BalancedScorecardPerspective } from "@prisma/client";

const ZERO: Record<BalancedScorecardPerspective, number> = {
  Financial: 0,
  Customer: 0,
  InternalProcess: 0,
  LearningAndGrowth: 0
};

export function sumWeightsByPerspective(
  rows: { perspective: BalancedScorecardPerspective; weight: number }[]
): Record<BalancedScorecardPerspective, number> {
  const out = { ...ZERO };
  for (const r of rows) {
    out[r.perspective] += r.weight;
  }
  return out;
}

export function totalLineWeight(
  rows: { weight: number }[]
): number {
  return rows.reduce((s, r) => s + r.weight, 0);
}
