import type { CSSProperties } from "react";
import {
  frozenCellLayout,
  frozenColumnEdgeStyle,
  type ScorecardFreezeTier
} from "@/lib/scorecardTableLayout";

export function scorecardIdentityCellProps(
  columnIndex: number,
  tier: ScorecardFreezeTier,
  options: { isHeader?: boolean; background: string; extraClassName?: string }
): { className: string; style?: CSSProperties } {
  const layout = frozenCellLayout(columnIndex, tier, {
    isHeader: options.isHeader,
    top: options.isHeader ? 0 : undefined
  });
  const pad = tier === "compact" || tier === "minimal" ? "p-1" : "p-1.5 sm:p-2";
  const base = `${pad} align-top text-xs sm:text-sm ${options.background} ${options.extraClassName ?? ""}`.trim();
  if (!layout.frozen) {
    return { className: base };
  }
  return {
    className: `sticky ${base}`,
    style: {
      left: layout.left,
      width: layout.width,
      minWidth: layout.width,
      maxWidth: layout.width,
      zIndex: layout.zIndex,
      top: options.isHeader ? 0 : undefined,
      ...frozenColumnEdgeStyle(layout.isLastFrozen)
    }
  };
}
