"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiJson } from "@/lib/api";

type MonthRow = { month: number; value: number };

type Props = {
  corporateKpiId: string;
  initiativeId?: string | null;
  initiativeTitle?: string;
  measure?: string;
  canEdit?: boolean;
  compact?: boolean;
};

const MONTH_LABELS = ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun"];

function normalizeApiMonths(
  rows: MonthRow[] | number[] | { months: MonthRow[] | number[] }
): number[] {
  if (rows && typeof rows === "object" && "months" in rows) {
    return normalizeApiMonths(rows.months);
  }
  if (Array.isArray(rows) && rows.length === 12 && typeof rows[0] === "number") {
    return rows as number[];
  }
  const map = new Map<number, number>();
  for (const row of rows as MonthRow[]) {
    map.set(row.month, row.value);
  }
  return Array.from({ length: 12 }, (_unused, idx) => map.get(idx + 1) ?? 0);
}

export function CanonicalFinancialMonthsEditor({
  corporateKpiId,
  initiativeId,
  initiativeTitle,
  measure = "Currency",
  canEdit = true,
  compact = false
}: Props) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [syncNote, setSyncNote] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<string[]>(Array(12).fill("0"));

  const query = initiativeId ? `?initiativeId=${encodeURIComponent(initiativeId)}` : "";

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiJson<MonthRow[] | number[]>(
        `/api/kpis/corporate/${corporateKpiId}/financial-values${query}`
      );
      const months = normalizeApiMonths(data);
      setDrafts(months.map((value) => String(value)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load financial months");
    } finally {
      setLoading(false);
    }
  }, [corporateKpiId, query]);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const ytdTotal = useMemo(() => {
    const values = drafts.map((value) => Number(value || 0));
    if (measure === "Percentage") {
      return values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;
    }
    return values.reduce((sum, value) => sum + value, 0);
  }, [drafts, measure]);

  const save = async () => {
    setSaving(true);
    setError(null);
    setSyncNote(null);
    try {
      const values = drafts.map((value, index) => ({
        month: index + 1,
        value: Number(value || 0)
      }));
      const response = await apiJson<
        MonthRow[] | number[] | { months: MonthRow[] | number[]; syncedScorecards?: number }
      >(`/api/kpis/corporate/${corporateKpiId}/financial-values`, {
        method: "PUT",
        body: JSON.stringify({
          initiativeId: initiativeId ?? null,
          values
        })
      });
      const months = normalizeApiMonths(response);
      setDrafts(months.map((value) => String(value)));
      if (response && typeof response === "object" && "syncedScorecards" in response) {
        const count = response.syncedScorecards ?? 0;
        setSyncNote(
          count > 0
            ? `Saved — ${count} scorecard${count === 1 ? "" : "s"} updated with M1–M12 performance.`
            : "Saved — canonical months stored (no assignee scorecards yet)."
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save financial months");
    } finally {
      setSaving(false);
    }
  };

  if (!canEdit) {
    return null;
  }

  return (
    <div className={compact ? "mt-2" : "mt-3 rounded-md border border-cyan-200 bg-cyan-50/40 p-2"}>
      <button
        type="button"
        className="text-left text-xs font-medium text-cyan-900 hover:underline"
        onClick={() => setOpen((prev) => !prev)}
      >
        {open ? "Hide" : "Edit"} canonical months
        {initiativeTitle ? ` — ${initiativeTitle}` : ""}
        {!open ? (
          <span className="ml-1 font-normal text-cyan-800">(finance SSOT; overwrites KPI-owner values)</span>
        ) : null}
      </button>
      {open ? (
        <div className="mt-2 space-y-2">
          {error ? <p className="text-xs text-rose-700">{error}</p> : null}
          {syncNote ? <p className="text-xs text-emerald-800">{syncNote}</p> : null}
          {loading ? (
            <p className="text-xs text-slate-600">Loading months…</p>
          ) : (
            <>
              <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6">
                {drafts.map((value, index) => (
                  <label key={MONTH_LABELS[index]} className="text-[11px] text-slate-700">
                    <span className="mb-0.5 block font-medium">{MONTH_LABELS[index]}</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      className="w-full rounded border border-slate-300 px-1.5 py-1 text-xs tabular-nums"
                      value={value}
                      onChange={(e) =>
                        setDrafts((prev) => {
                          const next = [...prev];
                          next[index] = e.target.value;
                          return next;
                        })
                      }
                      onWheel={(e) => e.currentTarget.blur()}
                    />
                  </label>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
                <span>
                  FY total:{" "}
                  <strong className="tabular-nums">
                    {ytdTotal.toLocaleString(undefined, { maximumFractionDigits: 2 })} {measure}
                  </strong>
                  <span className="ml-1 text-slate-500">
                    Saved canonical months sync over the KPI owner and all assignee scorecards.
                  </span>
                </span>
                <button
                  type="button"
                  disabled={saving}
                  className="rounded-md bg-cyan-800 px-2.5 py-1 text-xs font-medium text-white hover:bg-cyan-900 disabled:opacity-60"
                  onClick={() => void save()}
                >
                  {saving ? "Saving…" : "Save months"}
                </button>
              </div>
            </>
          )}
        </div>
      ) : null}
    </div>
  );
}
