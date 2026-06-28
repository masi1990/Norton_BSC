"use client";

import { Search, X } from "lucide-react";
import {
  BSC_PERSPECTIVE_LABELS,
  BSC_PERSPECTIVE_ORDER,
  type BscPerspective
} from "@/lib/bscPerspectives";
import {
  DEFAULT_LINE_FILTERS,
  SCORECARD_STATUS_FILTER_OPTIONS,
  type ScorecardLineFilterState
} from "@/lib/scorecardLineFilters";

type ScorecardToolbarProps = {
  filters: ScorecardLineFilterState;
  onChange: (filters: ScorecardLineFilterState) => void;
  onSearch?: () => void;
  resultCount?: number;
  totalCount?: number;
  showStatusFilter?: boolean;
  className?: string;
  id?: string;
};

export function ScorecardToolbar({
  filters,
  onChange,
  onSearch,
  resultCount,
  totalCount,
  showStatusFilter = true,
  className = "",
  id = "workspace-filters"
}: ScorecardToolbarProps) {
  const set = (patch: Partial<ScorecardLineFilterState>) => onChange({ ...filters, ...patch });

  const clearFilters = () => onChange({ ...DEFAULT_LINE_FILTERS });

  const hasActiveFilters =
    filters.searchQuery.trim() !== "" ||
    filters.perspective !== "all" ||
    (showStatusFilter && filters.status !== "all");

  return (
    <section
      id={id}
      className={`rounded-xl border border-slate-200 bg-white p-4 shadow-sm scroll-mt-24 ${className}`}
      tabIndex={-1}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-slate-900">Search & filters</h2>
        {typeof resultCount === "number" && typeof totalCount === "number" ? (
          <p className="text-xs text-slate-600 tabular-nums">
            Showing <span className="font-semibold text-slate-900">{resultCount}</span> of {totalCount} lines
          </p>
        ) : null}
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-12">
        <label className="text-sm lg:col-span-5">
          <span className="mb-1 block text-slate-700">Search KPI lines</span>
          <div className="flex gap-2">
            <input
              type="search"
              value={filters.searchQuery}
              onChange={(e) => set({ searchQuery: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter") onSearch?.();
              }}
              placeholder="Title, initiative, department, objective…"
              className="min-w-0 flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm"
              aria-label="Search KPI lines"
            />
            <button
              type="button"
              onClick={() => onSearch?.()}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
              aria-label="Search and jump to results"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              Search
            </button>
          </div>
        </label>

        <label className="text-sm lg:col-span-3">
          <span className="mb-1 block text-slate-700">Quadrant</span>
          <select
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
            value={filters.perspective}
            onChange={(e) => set({ perspective: e.target.value as ScorecardLineFilterState["perspective"] })}
          >
            <option value="all">All quadrants</option>
            {BSC_PERSPECTIVE_ORDER.map((p) => (
              <option key={p} value={p}>{BSC_PERSPECTIVE_LABELS[p]}</option>
            ))}
          </select>
        </label>

        {showStatusFilter ? (
          <label className="text-sm lg:col-span-3">
            <span className="mb-1 block text-slate-700">Status</span>
            <select
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              value={filters.status}
              onChange={(e) => set({ status: e.target.value })}
            >
              {SCORECARD_STATUS_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </label>
        ) : null}

        <div className="flex items-end lg:col-span-1">
          {hasActiveFilters ? (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex w-full items-center justify-center gap-1 rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              Clear
            </button>
          ) : null}
        </div>
      </div>
    </section>
  );
}

export type { BscPerspective };
