"use client";

import type { ReactNode } from "react";
import { tabButtonA11y, tabPanelId, tabPanelProps } from "@/lib/accessibleTabs";
import { type PortalAccent, portalTabClass } from "@/lib/portalButtonStyles";

export type WorkspaceTabDef = {
  key: string;
  label: string;
  hint?: string;
};

type WorkspaceTabNavProps = {
  tabs: WorkspaceTabDef[];
  active: string;
  onChange: (key: string) => void;
  className?: string;
  ariaLabel?: string;
  /** Prefix for tab/tabpanel element ids. Default: `workspace`. */
  idPrefix?: string;
  /** Override tabpanel id for the content region below this nav. */
  panelId?: string;
  children?: ReactNode;
  /** When false, only the tablist is rendered. Default true when `children` is provided. */
  showPanel?: boolean;
  accent?: PortalAccent;
};

export function WorkspaceTabNav({
  tabs,
  active,
  onChange,
  className = "mt-4",
  ariaLabel = "Workspace sections",
  idPrefix = "workspace",
  panelId: panelIdProp,
  children,
  showPanel,
  accent = "neutral"
}: WorkspaceTabNavProps) {
  const panelId = tabPanelId(idPrefix, panelIdProp);
  const renderPanel = showPanel ?? Boolean(children);

  return (
    <>
      <nav
        className={`${className} flex flex-wrap gap-2`}
        role="tablist"
        aria-label={ariaLabel}
      >
        {tabs.map((tab) => {
          const isActive = tab.key === active;
          return (
            <button
              key={tab.key}
              type="button"
              {...tabButtonA11y(idPrefix, tab.key, panelId, isActive)}
              onClick={() => onChange(tab.key)}
              className={portalTabClass(accent, isActive)}
            >
              {tab.label}
              {tab.hint ? <span className="ml-1 text-xs font-normal opacity-80">({tab.hint})</span> : null}
            </button>
          );
        })}
      </nav>
      {renderPanel && children ? (
        <div {...tabPanelProps(idPrefix, active, panelIdProp)} className="mt-4">
          {children}
        </div>
      ) : null}
    </>
  );
}

type WorkspaceQuickLinkProps = {
  title: string;
  description: string;
  onClick: () => void;
  badge?: string;
};

export function WorkspaceQuickLinkCard({ title, description, onClick, badge }: WorkspaceQuickLinkProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full flex-col rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-slate-300 hover:bg-slate-50"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="font-semibold text-slate-900">{title}</p>
        {badge ? (
          <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900">
            {badge}
          </span>
        ) : null}
      </div>
      <p className="mt-1 text-sm text-slate-600">{description}</p>
    </button>
  );
}
