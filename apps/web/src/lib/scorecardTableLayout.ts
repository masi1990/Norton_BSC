export const KPIS_PER_PAGE = 5;

/** Fixed pixel widths for the eight frozen identifier columns (left → right). */
export const SCORECARD_FROZEN_COLUMN_WIDTHS = [40, 56, 160, 160, 96, 80, 80, 64] as const;

export const SCORECARD_FROZEN_COLUMN_COUNT = SCORECARD_FROZEN_COLUMN_WIDTHS.length;

export const SCORECARD_FROZEN_TOTAL_WIDTH = SCORECARD_FROZEN_COLUMN_WIDTHS.reduce(
  (sum, width) => sum + width,
  0
);

export function frozenColumnLeft(index: number): number {
  let left = 0;
  for (let i = 0; i < index; i += 1) {
    left += SCORECARD_FROZEN_COLUMN_WIDTHS[i] ?? 0;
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

/** True when achievement exceeds 100% so the weighted score is capped at the line weight. */
export function isWeightedScoreCapped(achievePercent: number, weight: number): boolean {
  if (weight <= 0 || !Number.isFinite(achievePercent)) return false;
  return achievePercent > 100.005;
}

export function frozenCellStyle(
  columnIndex: number,
  options: { isHeader?: boolean; top?: number }
): { left: number; width: number; zIndex: number; top?: number } {
  const zBase = options.isHeader ? 40 : 20;
  return {
    left: frozenColumnLeft(columnIndex),
    width: SCORECARD_FROZEN_COLUMN_WIDTHS[columnIndex] ?? 64,
    zIndex: zBase + (SCORECARD_FROZEN_COLUMN_COUNT - columnIndex),
    ...(options.top != null ? { top: options.top } : {})
  };
}
