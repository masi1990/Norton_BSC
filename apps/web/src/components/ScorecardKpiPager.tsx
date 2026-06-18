"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { KPIS_PER_PAGE } from "@/lib/scorecardTableLayout";

type ScorecardKpiPagerProps = {
  page: number;
  totalItems: number;
  pageSize?: number;
  onPageChange: (page: number) => void;
  itemLabel?: string;
};

export function ScorecardKpiPager({
  page,
  totalItems,
  pageSize = KPIS_PER_PAGE,
  onPageChange,
  itemLabel = "KPI"
}: ScorecardKpiPagerProps) {
  const totalPages = Math.max(1, Math.ceil(Math.max(totalItems, 1) / pageSize));
  if (totalItems <= pageSize) return null;

  const start = page * pageSize + 1;
  const end = Math.min((page + 1) * pageSize, totalItems);

  return (
    <div className="flex flex-wrap items-center justify-end gap-2 text-xs">
      <span className="text-slate-600">
        {start}–{end} of {totalItems} {itemLabel}
        {totalItems === 1 ? "" : "s"}
      </span>
      <button
        type="button"
        disabled={page <= 0}
        onClick={() => onPageChange(page - 1)}
        className="inline-flex items-center gap-0.5 rounded border border-slate-300 bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
        aria-label="Previous page"
      >
        <ChevronLeft className="h-3.5 w-3.5" />
        Prev
      </button>
      <span className="tabular-nums text-slate-600">
        {page + 1} / {totalPages}
      </span>
      <button
        type="button"
        disabled={page >= totalPages - 1}
        onClick={() => onPageChange(page + 1)}
        className="inline-flex items-center gap-0.5 rounded border border-slate-300 bg-white px-2 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
        aria-label="Next page"
      >
        Next
        <ChevronRight className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
