import { BalancedScorecardPerspective, StaffScorecardTier } from "#prisma";
import { TIER_PERSPECTIVE_WEIGHTS, WEIGHT_TOLERANCE } from "./staffTierPolicy.js";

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

/**
 * Corporate Plan KPIs: ignore prior weight magnitudes and even-split each
 * perspective to CORPORATE_PERSPECTIVE_TARGET_WEIGHTS, rounded for storage.
 */
export const computeEvenCorporateKpiWeights = (
  rows: PerspectiveWeightRow[]
): Record<string, number> => {
  const equalized: PerspectiveWeightRow[] = rows.map((row) => ({
    id: row.id,
    perspective: row.perspective,
    weight: 1
  }));
  const raw = redistributePerspectiveWeights(equalized, CORPORATE_PERSPECTIVE_TARGET_WEIGHTS);
  return roundRedistributedWeightsForStorage(
    equalized,
    raw,
    CORPORATE_PERSPECTIVE_TARGET_WEIGHTS
  );
};

/** Individual-card redistribution using the employee's scorecard tier targets. */
export const redistributePerspectiveWeightsForTier = (
  tier: StaffScorecardTier,
  rows: PerspectiveWeightRow[]
): Record<string, number> => redistributePerspectiveWeights(rows, TIER_PERSPECTIVE_WEIGHTS[tier]);

/**
 * Individual assignment redistribution: scales down when a perspective exceeds its tier
 * target; even-splits when new lines still have weight 0 so late-added KPIs get a share.
 */
export const redistributeIndividualAssignmentWeightsForTier = (
  tier: StaffScorecardTier,
  rows: PerspectiveWeightRow[]
): Record<string, number> => {
  const targetWeights = TIER_PERSPECTIVE_WEIGHTS[tier];
  const byId: Record<string, number> = {};
  for (const perspective of CORPORATE_PERSPECTIVE_ORDER) {
    const perspectiveRows = rows.filter((r) => r.perspective === perspective);
    if (perspectiveRows.length === 0) continue;
    const target = targetWeights[perspective];
    const sum = perspectiveRows.reduce((total, row) => total + Number(row.weight || 0), 0);
    const hasUnset = perspectiveRows.some((row) => Number(row.weight || 0) === 0);
    const exceedsTarget = sum > target + WEIGHT_TOLERANCE;

    if (hasUnset && !exceedsTarget) {
      const even = Number((target / perspectiveRows.length).toFixed(4));
      let assigned = 0;
      perspectiveRows.forEach((row, index) => {
        const normalized = index === perspectiveRows.length - 1 ? target - assigned : even;
        byId[row.id] = Number(normalized.toFixed(4));
        assigned += byId[row.id];
      });
      continue;
    }

    const proportionRows = perspectiveRows.map((row) => ({
      ...row,
      weight: Number(row.weight || 0) > 0 ? Number(row.weight) : 1
    }));
    Object.assign(byId, redistributePerspectiveWeights(proportionRows, targetWeights));
  }
  return byId;
};

/** Stored assignment weights use one decimal place in the UI and database. */
export const STORED_WEIGHT_DECIMALS = 1;

const weightToTenths = (value: number): number => Math.round(value * 10);

type StoredWeightEntry = { id: string; tenths: number; remainder: number };

/**
 * Largest-remainder (Hamilton) apportionment at 0.1% precision so perspective
 * line weights sum exactly to the tier target — never 15.1% or 14.9% when target is 15%.
 */
const apportionStoredWeightsForPerspective = (
  perspectiveRows: PerspectiveWeightRow[],
  weightById: Record<string, number>,
  target: number
): Record<string, number> => {
  const byId: Record<string, number> = {};
  if (perspectiveRows.length === 0) return byId;

  const targetTenths = weightToTenths(target);
  if (targetTenths === 0) {
    for (const row of perspectiveRows) byId[row.id] = 0;
    return byId;
  }

  const entries: StoredWeightEntry[] = perspectiveRows.map((row) => {
    const scaled = (weightById[row.id] ?? 0) * 10;
    const floored = Math.floor(scaled + 1e-9);
    return { id: row.id, tenths: floored, remainder: scaled - floored };
  });

  let assignedTenths = entries.reduce((sum, entry) => sum + entry.tenths, 0);
  let remainingTenths = targetTenths - assignedTenths;

  if (remainingTenths > 0) {
    const sorted = [...entries].sort(
      (a, b) => b.remainder - a.remainder || a.id.localeCompare(b.id)
    );
    let index = 0;
    while (remainingTenths > 0) {
      sorted[index % sorted.length].tenths += 1;
      remainingTenths -= 1;
      index += 1;
    }
  } else if (remainingTenths < 0) {
    const sorted = [...entries].sort(
      (a, b) => a.remainder - b.remainder || a.id.localeCompare(b.id)
    );
    let index = 0;
    let guard = 0;
    while (remainingTenths < 0 && guard < entries.length * targetTenths * 2) {
      const entry = sorted[index % sorted.length];
      if (entry.tenths > 0) {
        entry.tenths -= 1;
        remainingTenths += 1;
      }
      index += 1;
      guard += 1;
    }
  }

  for (const entry of entries) {
    byId[entry.id] = entry.tenths / 10;
  }
  return byId;
};

/** Round redistributed weights for persistence to one decimal per line, exact per perspective. */
export const roundRedistributedWeightsForStorage = (
  rows: PerspectiveWeightRow[],
  weightById: Record<string, number>,
  targetWeights: Record<BalancedScorecardPerspective, number>
): Record<string, number> => {
  const byId: Record<string, number> = {};
  for (const perspective of CORPORATE_PERSPECTIVE_ORDER) {
    const perspectiveRows = rows.filter((r) => r.perspective === perspective);
    if (perspectiveRows.length === 0) continue;
    Object.assign(
      byId,
      apportionStoredWeightsForPerspective(
        perspectiveRows,
        weightById,
        targetWeights[perspective]
      )
    );
  }
  return byId;
};

/** Cap a weighted-score roll-up so it never exceeds 100. */
export const capWeightedScoreTotal = (value: number): number =>
  Math.min(Math.max(0, value), MAX_ACHIEVEMENT_PERCENT);
