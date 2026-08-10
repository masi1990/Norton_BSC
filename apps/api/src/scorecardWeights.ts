import { BalancedScorecardPerspective, ScorecardStatus } from "#prisma";

const ZERO: Record<BalancedScorecardPerspective, number> = {
  Financial: 0,
  Customer: 0,
  InternalProcess: 0,
  LearningAndGrowth: 0
};

/** Plan-phase line weight: scorecard snapshot when set, otherwise the cascaded assignment. */
export function effectiveSelfWeight(
  scorecard: { weight: number; status?: ScorecardStatus } | null | undefined,
  assignmentWeight: number
): number {
  if (!scorecard) return assignmentWeight;
  if (scorecard.weight > 0 || assignmentWeight === 0) return scorecard.weight;
  return assignmentWeight;
}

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
