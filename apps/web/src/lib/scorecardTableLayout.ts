import type { CSSProperties } from "react";

export const KPIS_PER_PAGE = 5;

/** Identifier column widths (No. → Weight). */
export const SCORECARD_COLUMN_WIDTHS = [40, 56, 160, 160, 96, 80, 80, 64] as const;

/** Table column indices that may be frozen when scrolling. */
export const SCORECARD_OBJECTIVE_COLUMN_INDICES = [2, 3] as const;

export type ScorecardFreezeTier = "full" | "compact" | "minimal" | "off";

type FreezeTierConfig = {
  frozenIndices: readonly number[];
  widths: readonly number[];
};

/** Only Strategic Objective (2) and Specific objective (3) are ever pinned. */
const FREEZE_TIER_CONFIG: Record<ScorecardFreezeTier, FreezeTierConfig> = {
  full: {
    frozenIndices: [2, 3],
    widths: [160, 160]
  },
  compact: {
    frozenIndices: [2, 3],
    widths: [96, 112]
  },
  minimal: {
    frozenIndices: [2, 3],
    widths: [80, 96]
  },
  off: {
    frozenIndices: [],
    widths: []
  }
};

/** @deprecated Use {@link SCORECARD_COLUMN_WIDTHS} */
export const SCORECARD_FROZEN_COLUMN_WIDTHS = SCORECARD_COLUMN_WIDTHS;

export const SCORECARD_FROZEN_COLUMN_COUNT = SCORECARD_OBJECTIVE_COLUMN_INDICES.length;

export const SCORECARD_LAST_FROZEN_COLUMN_INDEX =
  SCORECARD_OBJECTIVE_COLUMN_INDICES[SCORECARD_OBJECTIVE_COLUMN_INDICES.length - 1];

export const SCORECARD_FROZEN_TOTAL_WIDTH = FREEZE_TIER_CONFIG.full.widths.reduce(
  (sum, width) => sum + width,
  0
);

export function resolveScorecardFreezeTier(
  containerWidth: number,
  options: { pinObjectives: boolean; wideMonthView: boolean }
): ScorecardFreezeTier {
  if (!options.pinObjectives || containerWidth <= 0) return "off";

  if (options.wideMonthView) {
    if (containerWidth >= 900) return "full";
    if (containerWidth >= 620) return "compact";
    if (containerWidth >= 320) return "minimal";
    return "off";
  }

  if (containerWidth >= 800) return "full";
  if (containerWidth >= 520) return "compact";
  if (containerWidth >= 320) return "minimal";
  return "off";
}

export function frozenTierHint(tier: ScorecardFreezeTier): string | null {
  switch (tier) {
    case "compact":
      return "Compact pin — only Strategic Objective and Specific objective stay visible; scroll horizontally for all other columns.";
    case "minimal":
      return "Narrow pin — objective columns use less width. Scroll horizontally for month entry fields.";
    case "off":
      return "All columns scroll freely — use the horizontal scrollbar below the table.";
    default:
      return null;
  }
}

export function frozenTierFrozenWidth(tier: ScorecardFreezeTier): number {
  return FREEZE_TIER_CONFIG[tier].widths.reduce((sum, width) => sum + width, 0);
}

export function isScorecardColumnFrozen(columnIndex: number, tier: ScorecardFreezeTier): boolean {
  return FREEZE_TIER_CONFIG[tier].frozenIndices.includes(columnIndex);
}

export function frozenColumnLeft(index: number): number {
  let left = 0;
  for (let i = 0; i < index; i += 1) {
    left += SCORECARD_COLUMN_WIDTHS[i] ?? 0;
  }
  return left;
}

export type ScorecardRowGroup<T extends { rowType: string }> = {
  parent: T;
  children: T[];
};

/** Group flat grid rows into parent KPI lines with their initiative children. */
export function groupScorecardRowsByParent<T extends { rowType: string }>(rows: T[]): ScorecardRowGroup<T>[] {
  const groups: ScorecardRowGroup<T>[] = [];
  let current: ScorecardRowGroup<T> | null = null;
  for (const row of rows) {
    if (row.rowType === "parent") {
      if (current) groups.push(current);
      current = { parent: row, children: [] };
      continue;
    }
    if (current) {
      current.children.push(row);
    }
  }
  if (current) groups.push(current);
  return groups;
}

export function flattenScorecardRowGroups<T extends { rowType: string }>(groups: ScorecardRowGroup<T>[]): T[] {
  return groups.flatMap((group) => [group.parent, ...group.children]);
}

/** Parent rows with initiative children show a subtotal; initiative lines show their scorecard weight. */
export function formatScorecardWeightLabel(
  row: { rowType: string; weight: number },
  parentHasChildren: boolean
): string {
  if (row.rowType === "parent" && parentHasChildren) {
    return `${row.weight.toFixed(1)}% Σ`;
  }
  return `${row.weight.toFixed(1)}%`;
}

export function parentHasChildRowsByKey<T extends { rowType: string; rowKey: string }>(
  rows: T[]
): Map<string, boolean> {
  const map = new Map<string, boolean>();
  for (const group of groupScorecardRowsByParent(rows)) {
    map.set(group.parent.rowKey, group.children.length > 0);
  }
  return map;
}

export function paginateScorecardGroups<T>(groups: T[], page: number, pageSize = KPIS_PER_PAGE): T[] {
  const safePage = Math.max(0, page);
  const start = safePage * pageSize;
  return groups.slice(start, start + pageSize);
}

export function scorecardPageCount(totalGroups: number, pageSize = KPIS_PER_PAGE): number {
  return Math.max(1, Math.ceil(Math.max(totalGroups, 1) / pageSize));
}

export function rawWeightedScore(achievePercent: number, weight: number): number {
  return (achievePercent * weight) / 100;
}

/** Weighted score capped at the line weight (over-achievement cannot exceed allocated weight). */
export function cappedWeightedScore(achievePercent: number, weight: number): number {
  if (weight <= 0) return 0;
  return Math.min(rawWeightedScore(achievePercent, weight), weight);
}

/** True when achievement exceeds 100% so the weighted score is capped at the line weight. */
export function isWeightedScoreCapped(achievePercent: number, weight: number): boolean {
  if (weight <= 0 || !Number.isFinite(achievePercent)) return false;
  return achievePercent > 100.005;
}

export function frozenCellLayout(
  columnIndex: number,
  tier: ScorecardFreezeTier,
  options: { isHeader?: boolean; top?: number }
): {
  frozen: boolean;
  left: number;
  width: number;
  zIndex: number;
  top?: number;
  isLastFrozen: boolean;
} {
  const config = FREEZE_TIER_CONFIG[tier];
  const position = config.frozenIndices.indexOf(columnIndex);
  if (position < 0) {
    return { frozen: false, left: 0, width: 0, zIndex: 0, isLastFrozen: false };
  }

  const width = config.widths[position] ?? 64;
  const left = config.widths.slice(0, position).reduce((sum, value) => sum + value, 0);
  const zBase = options.isHeader ? 40 : 20;

  return {
    frozen: true,
    left,
    width,
    zIndex: zBase + (config.frozenIndices.length - position),
    isLastFrozen: position === config.frozenIndices.length - 1,
    ...(options.top != null ? { top: options.top } : {})
  };
}

/** @deprecated Use {@link frozenCellLayout} with an explicit tier. */
export function frozenCellStyle(
  columnIndex: number,
  options: { isHeader?: boolean; top?: number }
): { left: number; width: number; zIndex: number; top?: number; isLastFrozen: boolean } {
  const layout = frozenCellLayout(columnIndex, "full", options);
  return {
    left: layout.left,
    width: layout.width,
    zIndex: layout.zIndex,
    isLastFrozen: layout.isLastFrozen,
    ...(layout.top != null ? { top: layout.top } : {})
  };
}

export const frozenColumnEdgeStyle = (isLastFrozen: boolean): CSSProperties =>
  isLastFrozen
    ? {
        boxShadow: "4px 0 8px -2px rgba(15, 23, 42, 0.12)",
        borderRight: "2px solid rgb(203 213 225)"
      }
    : { borderRight: "1px solid rgb(226 232 240)" };
