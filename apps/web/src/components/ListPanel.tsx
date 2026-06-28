"use client";

import { FormEvent, useMemo, useState, type ReactNode } from "react";
import { type PortalAccent, portalPrimaryBtnClass } from "@/lib/portalButtonStyles";

type ListPanelProps<T> = {
  items: T[];
  pageSize?: number;
  searchPlaceholder?: string;
  /** Client-side filter — return true when item matches query */
  filterItem?: (item: T, query: string) => boolean;
  renderItem: (item: T, index: number) => ReactNode;
  emptyMessage?: string;
  header?: ReactNode;
  accent?: PortalAccent;
  className?: string;
  /** Optional stable key per item for React lists */
  getItemKey?: (item: T, index: number) => string;
};

export function ListPanel<T>({
  items,
  pageSize = 5,
  searchPlaceholder = "Search…",
  filterItem,
  renderItem,
  emptyMessage = "No items to show.",
  header,
  accent = "neutral",
  className = "",
  getItemKey
}: ListPanelProps<T>) {
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q || !filterItem) return items;
    return items.filter((item) => filterItem(item, q));
  }, [items, search, filterItem]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const applySearch = (e: FormEvent) => {
    e.preventDefault();
    setSearch(searchDraft);
    setPage(1);
  };

  return (
    <div className={`space-y-3 ${className}`}>
      {header ? <div>{header}</div> : null}
      {filterItem ? (
        <form onSubmit={applySearch} className="flex flex-wrap items-end gap-2">
          <label className="block min-w-[12rem] flex-1 text-sm">
            <span className="font-medium text-slate-700">Search</span>
            <input
              type="search"
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              placeholder={searchPlaceholder}
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
            />
          </label>
          <button type="submit" className={portalPrimaryBtnClass(accent)}>Search</button>
          {search ? (
            <button
              type="button"
              className="rounded-md border-2 border-slate-300 bg-white px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
              onClick={() => {
                setSearch("");
                setSearchDraft("");
                setPage(1);
              }}
            >
              Clear
            </button>
          ) : null}
        </form>
      ) : null}
      {filtered.length === 0 ? (
        <p className="text-sm text-slate-600">{emptyMessage}</p>
      ) : (
        <ul className="space-y-2">
          {pageItems.map((item, idx) => {
            const globalIdx = (safePage - 1) * pageSize + idx;
            const key = getItemKey ? getItemKey(item, globalIdx) : globalIdx;
            return <li key={key}>{renderItem(item, globalIdx)}</li>;
          })}
        </ul>
      )}
      {filtered.length > pageSize ? (
        <nav
          className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm"
          aria-label="List pagination"
        >
          <span className="text-slate-600">
            Page {safePage} of {totalPages} · {filtered.length} item{filtered.length === 1 ? "" : "s"}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={safePage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-md border-2 border-slate-300 bg-white px-3 py-1.5 text-sm disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={safePage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-md border-2 border-slate-300 bg-white px-3 py-1.5 text-sm disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </nav>
      ) : null}
    </div>
  );
}
