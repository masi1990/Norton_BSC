"use client";

import type { ReactNode } from "react";
import type { IndividualPerformancePeriod, PeriodTabDef } from "@/lib/individualPerformanceMetrics";
import { tabButtonA11y, tabPanelId, tabPanelProps } from "@/lib/accessibleTabs";
import { type PortalAccent, portalTabClass } from "@/lib/portalButtonStyles";

type Props = {
  tabs: PeriodTabDef[];
  active: IndividualPerformancePeriod;
  onChange: (key: IndividualPerformancePeriod) => void;
  accent?: "cyan" | "amber" | "emerald";
  /** Prefix for tab/tabpanel element ids. Default: `performance-period`. */
  idPrefix?: string;
  /** Override tabpanel id (must match `aria-controls` on tabs). */
  panelId?: string;
  /** Extra content rendered inside the active tabpanel (below the period description). */
  children?: ReactNode;
  /** When false, only the tablist is rendered (use `tabPanelProps` on external content). Default true. */
  showPanel?: boolean;
};

const ACCENT_MAP: Record<NonNullable<Props["accent"]>, PortalAccent> = {
  cyan: "do",
  amber: "check",
  emerald: "act"
};

export function IndividualPerformancePeriodTabs({
  tabs,
  active,
  onChange,
  accent = "cyan",
  idPrefix = "performance-period",
  panelId: panelIdProp,
  children,
  showPanel = true
}: Props) {
  const activeTab = tabs.find((tab) => tab.key === active);
  const panelId = tabPanelId(idPrefix, panelIdProp);
  const portalAccent = ACCENT_MAP[accent];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2" role="tablist" aria-label="Performance period">
        {tabs.map((tab) => {
          const isActive = tab.key === active;
          return (
            <button
              key={tab.key}
              type="button"
              {...tabButtonA11y(idPrefix, tab.key, panelId, isActive)}
              onClick={() => onChange(tab.key)}
              className={portalTabClass(portalAccent, isActive)}
            >
              {tab.label}
              {tab.hint ? <span className="ml-1 text-xs font-normal opacity-80">({tab.hint})</span> : null}
            </button>
          );
        })}
      </div>
      {showPanel ? (
        <div {...tabPanelProps(idPrefix, active, panelIdProp)}>
          {activeTab ? (
            <p className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
              {activeTab.description}
            </p>
          ) : null}
          {children ? <div className="mt-3">{children}</div> : null}
        </div>
      ) : null}
    </div>
  );
}

export function IndividualPerformanceSourceLegend({
  variant
}: {
  variant: "check" | "act";
}) {
  return (
    <div className="flex flex-wrap gap-3 text-xs">
      <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 font-medium text-slate-700">
        <span className="h-2.5 w-2.5 rounded-full bg-slate-400" aria-hidden="true" />
        Self-evaluated — what the employee entered
      </span>
      <span className="inline-flex items-center gap-2 rounded-full border border-violet-200 bg-violet-50 px-3 py-1.5 font-medium text-violet-900">
        <span className="h-2.5 w-2.5 rounded-full bg-violet-500" aria-hidden="true" />
        Moderated — {variant === "act" ? "CEO-adopted official record" : "manager-calibrated official values"}
      </span>
      <span className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-slate-600">
        Achievement % vs pro-rata target · Weighted = weight × achievement % ÷ 100 (capped at line weight)
      </span>
    </div>
  );
}
