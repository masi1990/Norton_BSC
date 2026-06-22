"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiJson } from "@/lib/api";
import { PERSP_LABEL, PERSPECTIVE_ORDER, PERSPECTIVE_STYLES } from "@/lib/quadrant-totals";

type Perspective = (typeof PERSPECTIVE_ORDER)[number];
type QuarterKey = "Q1" | "Q2" | "Q3" | "Q4";
type PerformanceView = QuarterKey | "cumulative";

type Fy = { id: string; year: number; isActive?: boolean };

type CorporatePerformanceLine = {
  id: string | null;
  lineKey: string;
  rowType: "parent" | "child";
  corporateKpiId: string;
  initiativeId: string | null;
  no: number;
  kpiTitle: string;
  initiativeTitle: string | null;
  perspective: Perspective;
  measure: string;
  targetOutput: number;
  weight: number;
  rollupMonths: number[];
  standardMonths: number[];
  employeeCount: number;
  canApply: boolean;
  moderatedAt: string | null;
  moderatedBy: { id: string; name: string } | null;
  lastAppliedAt: string | null;
  lastAppliedBy: { id: string; name: string } | null;
};

type CorporatePerformanceResponse = {
  fiscalYearId: string;
  fiscalYear: number;
  lines: CorporatePerformanceLine[];
};

const QUARTER_MONTH_INDEXES: Record<QuarterKey, number[]> = {
  Q1: [0, 1, 2],
  Q2: [3, 4, 5],
  Q3: [6, 7, 8],
  Q4: [9, 10, 11]
};

const QUARTER_TABS: { key: PerformanceView; label: string; hint?: string }[] = [
  { key: "Q1", label: "Q1", hint: "M1–M3" },
  { key: "Q2", label: "Q2", hint: "M4–M6" },
  { key: "Q3", label: "Q3", hint: "M7–M9" },
  { key: "Q4", label: "Q4", hint: "M10–M12" },
  { key: "cumulative", label: "Cumulative", hint: "M1–M12" }
];

const fmt = (value: number) =>
  Number.isFinite(value) ? value.toLocaleString(undefined, { maximumFractionDigits: 2 }) : "0";

function quarterTotal(months: number[], quarter: QuarterKey) {
  return QUARTER_MONTH_INDEXES[quarter].reduce((sum, idx) => sum + Number(months[idx] ?? 0), 0);
}

function LineEditor({
  line,
  view,
  draftMonths,
  onDraftChange,
  onCopyRollup,
  onSave,
  onApply,
  saving,
  applying
}: {
  line: CorporatePerformanceLine;
  view: PerformanceView;
  draftMonths: string[];
  onDraftChange: (monthIndex: number, value: string) => void;
  onCopyRollup: () => void;
  onSave: () => void;
  onApply: () => void;
  saving: boolean;
  applying: boolean;
}) {
  const quarters: QuarterKey[] = view === "cumulative" ? ["Q1", "Q2", "Q3", "Q4"] : [view];
  const editable = line.canApply;

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[48rem] text-left text-xs">
        <thead className="text-slate-500">
          <tr>
            <th className="py-1 pr-3 font-medium">Source</th>
            <th className="py-1 pr-3 font-medium">Target ({line.measure})</th>
            <th className="py-1 pr-3 font-medium">Weight</th>
            {quarters.map((q) =>
              QUARTER_MONTH_INDEXES[q].map((idx) => (
                <th key={idx} className="py-1 pr-3 font-medium">
                  M{idx + 1}
                </th>
              ))
            )}
            {quarters.map((q) => (
              <th key={`${q}-total`} className="py-1 pr-3 font-medium">
                {q} total
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-slate-200 bg-slate-50/80 text-slate-800">
            <td className="py-2 pr-3 font-semibold text-slate-600">Employee roll-up</td>
            <td className="py-2 pr-3 tabular-nums">{fmt(line.targetOutput)}</td>
            <td className="py-2 pr-3 tabular-nums">{line.weight.toFixed(1)}%</td>
            {quarters.map((q) =>
              QUARTER_MONTH_INDEXES[q].map((idx) => (
                <td key={idx} className="py-2 pr-3 tabular-nums">
                  {fmt(Number(line.rollupMonths[idx] ?? 0))}
                </td>
              ))
            )}
            {quarters.map((q) => (
              <td key={`${q}-rollup`} className="py-2 pr-3 tabular-nums font-medium">
                {fmt(quarterTotal(line.rollupMonths, q))}
              </td>
            ))}
          </tr>
          <tr className="border-t border-violet-200 bg-violet-50/60 text-slate-900">
            <td className="py-2 pr-3 font-semibold text-violet-900">Corporate standard</td>
            <td className="py-2 pr-3 tabular-nums text-slate-500">{fmt(line.targetOutput)}</td>
            <td className="py-2 pr-3 tabular-nums text-slate-500">{line.weight.toFixed(1)}%</td>
            {quarters.map((q) =>
              QUARTER_MONTH_INDEXES[q].map((idx) => (
                <td key={idx} className="py-1 pr-3 tabular-nums">
                  {editable ? (
                    <input
                      type="number"
                      step="any"
                      className="w-16 rounded border border-violet-300 bg-white px-1 py-0.5"
                      value={draftMonths[idx] ?? "0"}
                      onChange={(e) => onDraftChange(idx, e.target.value)}
                      aria-label={`Standard month ${idx + 1}`}
                    />
                  ) : (
                    fmt(Number(line.standardMonths[idx] ?? 0))
                  )}
                </td>
              ))
            )}
            {quarters.map((q) => (
              <td key={`${q}-std`} className="py-2 pr-3 tabular-nums font-medium">
                {fmt(quarterTotal(draftMonths.map((v) => Number(v || 0)), q))}
              </td>
            ))}
          </tr>
        </tbody>
      </table>

      {editable ? (
        <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-violet-200/80 pt-3">
          <button
            type="button"
            className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
            onClick={onCopyRollup}
          >
            Copy from roll-up
          </button>
          <button
            type="button"
            disabled={saving || applying}
            onClick={onSave}
            className="rounded-md bg-violet-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-violet-900 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save standard"}
          </button>
          <button
            type="button"
            disabled={saving || applying || !line.id}
            onClick={onApply}
            className="rounded-md bg-amber-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-amber-900 disabled:opacity-50"
            title={!line.id ? "Save the standard before applying to employees" : undefined}
          >
            {applying ? "Applying…" : `Apply to ${line.employeeCount} employee${line.employeeCount === 1 ? "" : "s"}`}
          </button>
        </div>
      ) : (
        <p className="mt-2 text-xs text-slate-500">
          Parent summary line — set standards on initiative child rows below.
        </p>
      )}

      {line.moderatedBy || line.lastAppliedBy ? (
        <p className="mt-2 text-xs text-slate-500">
          {line.moderatedBy ? (
            <>
              Saved by {line.moderatedBy.name}
              {line.moderatedAt ? ` · ${new Date(line.moderatedAt).toLocaleString()}` : ""}
            </>
          ) : null}
          {line.lastAppliedBy ? (
            <>
              {line.moderatedBy ? " · " : ""}
              Last applied by {line.lastAppliedBy.name}
              {line.lastAppliedAt ? ` · ${new Date(line.lastAppliedAt).toLocaleString()}` : ""}
            </>
          ) : null}
        </p>
      ) : null}
    </div>
  );
}

function LineCard({
  line,
  view,
  expanded,
  onToggle,
  draftMonths,
  onDraftChange,
  onCopyRollup,
  onSave,
  onApply,
  saving,
  applying,
  message,
  error
}: {
  line: CorporatePerformanceLine;
  view: PerformanceView;
  expanded: boolean;
  onToggle: () => void;
  draftMonths: string[];
  onDraftChange: (monthIndex: number, value: string) => void;
  onCopyRollup: () => void;
  onSave: () => void;
  onApply: () => void;
  saving: boolean;
  applying: boolean;
  message: string | null;
  error: string | null;
}) {
  const style = PERSPECTIVE_STYLES[line.perspective];
  const saved = Boolean(line.id);

  return (
    <article className="rounded-xl border border-slate-200 bg-white shadow-sm">
      <button
        type="button"
        className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left hover:bg-slate-50/80"
        onClick={onToggle}
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-slate-500">#{line.no}</span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${style.header} ${style.pillText}`}
            >
              <span className={`inline-block h-1.5 w-1.5 rounded-full ${style.swatch}`} aria-hidden="true" />
              {PERSP_LABEL[line.perspective]}
            </span>
            {line.rowType === "child" ? (
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">
                Initiative
              </span>
            ) : null}
            {saved ? (
              <span className="rounded-full bg-violet-100 px-2 py-0.5 text-[10px] font-medium text-violet-800">
                Standard saved
              </span>
            ) : null}
          </div>
          <h3 className="mt-1 font-medium text-slate-900">{line.kpiTitle}</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            {line.measure} · target {fmt(line.targetOutput)} · weight {line.weight.toFixed(1)}%
            {line.canApply ? ` · ${line.employeeCount} employee${line.employeeCount === 1 ? "" : "s"}` : ""}
          </p>
        </div>
        <span className="shrink-0 text-sm font-medium text-violet-800">{expanded ? "Hide" : "Edit"}</span>
      </button>

      {expanded ? (
        <div className="border-t border-slate-100 px-4 py-3">
          <LineEditor
            line={line}
            view={view}
            draftMonths={draftMonths}
            onDraftChange={onDraftChange}
            onCopyRollup={onCopyRollup}
            onSave={onSave}
            onApply={onApply}
            saving={saving}
            applying={applying}
          />
          {error ? <p className="mt-2 text-xs text-rose-700">{error}</p> : null}
          {message ? <p className="mt-2 text-xs text-emerald-700">{message}</p> : null}
        </div>
      ) : null}
    </article>
  );
}

export function CorporatePerformanceStandards() {
  const [fiscalYears, setFiscalYears] = useState<Fy[]>([]);
  const [fyId, setFyId] = useState("");
  const [data, setData] = useState<CorporatePerformanceResponse | null>(null);
  const [view, setView] = useState<PerformanceView>("Q1");
  const [quadrant, setQuadrant] = useState<"all" | Perspective>("all");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [draftByLine, setDraftByLine] = useState<Record<string, string[]>>({});
  const [lineWorking, setLineWorking] = useState<Record<string, "save" | "apply">>({});
  const [lineMessage, setLineMessage] = useState<Record<string, string>>({});
  const [lineError, setLineError] = useState<Record<string, string>>({});
  const [applyAllWorking, setApplyAllWorking] = useState(false);
  const [applyAllMessage, setApplyAllMessage] = useState<string | null>(null);

  const loadData = useCallback(async (fiscalYearId: string, options?: { silent?: boolean }) => {
    if (!fiscalYearId) return;
    if (!options?.silent) setLoading(true);
    setErr(null);
    try {
      const response = await apiJson<CorporatePerformanceResponse>(
        `/api/moderation/corporate-performance?fiscalYearId=${encodeURIComponent(fiscalYearId)}`
      );
      setData(response);
      setDraftByLine(
        Object.fromEntries(
          response.lines.map((line) => [
            line.lineKey,
            line.standardMonths.map((value) => String(value))
          ])
        )
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load corporate performance standards");
      if (!options?.silent) setData(null);
    } finally {
      if (!options?.silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      try {
        const fy = await apiJson<Fy[]>("/api/ref/fiscal-years?all=1");
        setFiscalYears(fy);
        const active = fy.find((f) => f.isActive) ?? fy[0];
        setFyId(active?.id ?? "");
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Failed to load fiscal years");
      }
    })();
  }, []);

  useEffect(() => {
    if (!fyId) return;
    void loadData(fyId);
  }, [fyId, loadData]);

  const filteredLines = useMemo(() => {
    const lines = data?.lines ?? [];
    if (quadrant === "all") return lines;
    return lines.filter((line) => line.perspective === quadrant);
  }, [data?.lines, quadrant]);

  const applicableCount = useMemo(
    () => (data?.lines ?? []).filter((line) => line.canApply && line.id).length,
    [data?.lines]
  );

  const saveLine = async (line: CorporatePerformanceLine) => {
    if (!fyId || !line.canApply) return;
    const draft = draftByLine[line.lineKey] ?? line.standardMonths.map(String);
    setLineWorking((prev) => ({ ...prev, [line.lineKey]: "save" }));
    setLineMessage((prev) => ({ ...prev, [line.lineKey]: "" }));
    setLineError((prev) => ({ ...prev, [line.lineKey]: "" }));
    try {
      await apiJson("/api/moderation/corporate-performance/lines", {
        method: "PUT",
        body: JSON.stringify({
          fiscalYearId: fyId,
          corporateKpiId: line.corporateKpiId,
          initiativeId: line.initiativeId,
          months: draft.map((value) => Number(value || 0))
        })
      });
      await loadData(fyId, { silent: true });
      setLineMessage((prev) => ({ ...prev, [line.lineKey]: "Corporate standard saved." }));
    } catch (e) {
      setLineError((prev) => ({
        ...prev,
        [line.lineKey]: e instanceof Error ? e.message : "Save failed"
      }));
    } finally {
      setLineWorking((prev) => {
        const next = { ...prev };
        delete next[line.lineKey];
        return next;
      });
    }
  };

  const applyLine = async (line: CorporatePerformanceLine) => {
    if (!fyId || !line.canApply || !line.id) return;
    setLineWorking((prev) => ({ ...prev, [line.lineKey]: "apply" }));
    setLineMessage((prev) => ({ ...prev, [line.lineKey]: "" }));
    setLineError((prev) => ({ ...prev, [line.lineKey]: "" }));
    try {
      const result = await apiJson<{ applied: number; failed: number; errors: string[] }>(
        "/api/moderation/corporate-performance/apply",
        {
          method: "POST",
          body: JSON.stringify({
            fiscalYearId: fyId,
            corporateKpiId: line.corporateKpiId,
            initiativeId: line.initiativeId
          })
        }
      );
      await loadData(fyId, { silent: true });
      const suffix = result.failed > 0 ? ` (${result.failed} failed)` : "";
      setLineMessage((prev) => ({
        ...prev,
        [line.lineKey]: `Applied to ${result.applied} employee scorecard${result.applied === 1 ? "" : "s"}${suffix}.`
      }));
    } catch (e) {
      setLineError((prev) => ({
        ...prev,
        [line.lineKey]: e instanceof Error ? e.message : "Apply failed"
      }));
    } finally {
      setLineWorking((prev) => {
        const next = { ...prev };
        delete next[line.lineKey];
        return next;
      });
    }
  };

  const applyAll = async () => {
    if (!fyId) return;
    setApplyAllWorking(true);
    setApplyAllMessage(null);
    try {
      const result = await apiJson<{ lines: number; applied: number; failed: number; errors: string[] }>(
        "/api/moderation/corporate-performance/apply-all",
        {
          method: "POST",
          body: JSON.stringify({ fiscalYearId: fyId })
        }
      );
      await loadData(fyId, { silent: true });
      const suffix = result.failed > 0 ? ` (${result.failed} scorecards failed)` : "";
      setApplyAllMessage(
        `Applied ${result.lines} corporate standard${result.lines === 1 ? "" : "s"} to ${result.applied} employee scorecard${result.applied === 1 ? "" : "s"}${suffix}.`
      );
    } catch (e) {
      setApplyAllMessage(e instanceof Error ? e.message : "Apply all failed");
    } finally {
      setApplyAllWorking(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-end gap-4">
          <label className="block text-sm">
            <span className="font-medium text-slate-700">Fiscal year</span>
            <select
              className="mt-1 block min-w-[8rem] rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              value={fyId}
              onChange={(e) => setFyId(e.target.value)}
            >
              {fiscalYears.map((fy) => (
                <option key={fy.id} value={fy.id}>
                  FY {fy.year}
                  {fy.isActive ? " (active)" : ""}
                </option>
              ))}
            </select>
          </label>

          <div className="flex-1">
            <span className="text-sm font-medium text-slate-700">Performance period</span>
            <div className="mt-1 flex flex-wrap gap-2">
              {QUARTER_TABS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setView(tab.key)}
                  className={
                    view === tab.key
                      ? "rounded-md bg-violet-800 px-3 py-1.5 text-sm font-medium text-white"
                      : "rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
                  }
                >
                  {tab.label}
                  {tab.hint ? <span className="ml-1 text-xs opacity-80">({tab.hint})</span> : null}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={applyAllWorking || loading || applicableCount === 0}
            onClick={() => void applyAll()}
            className="rounded-md bg-amber-800 px-3 py-2 text-sm font-medium text-white hover:bg-amber-900 disabled:opacity-50"
          >
            {applyAllWorking ? "Applying all…" : `Apply all saved standards (${applicableCount})`}
          </button>
        </div>

        {!loading && data ? (
          <div className="border-t border-slate-100 pt-4">
            <h2 className="text-sm font-semibold text-slate-900">Quadrant</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setQuadrant("all")}
                className={
                  quadrant === "all"
                    ? "rounded-md bg-violet-800 px-3 py-1.5 text-sm font-medium text-white"
                    : "rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
                }
              >
                All quadrants
              </button>
              {PERSPECTIVE_ORDER.map((perspective) => {
                const style = PERSPECTIVE_STYLES[perspective];
                const isActive = quadrant === perspective;
                return (
                  <button
                    key={perspective}
                    type="button"
                    onClick={() => setQuadrant(perspective)}
                    className={
                      isActive
                        ? `rounded-md border-2 px-3 py-1.5 text-sm font-medium ${style.border} ${style.header}`
                        : "rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
                    }
                  >
                    <span className={`inline-flex items-center gap-1.5 ${isActive ? style.pillText : ""}`}>
                      <span className={`inline-block h-2 w-2 rounded-full ${style.swatch}`} aria-hidden="true" />
                      {PERSP_LABEL[perspective]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
      </section>

      {err ? <p className="text-sm text-rose-700">{err}</p> : null}
      {applyAllMessage ? <p className="text-sm text-emerald-700">{applyAllMessage}</p> : null}

      {loading ? (
        <p className="text-sm text-slate-500">Loading corporate performance standards…</p>
      ) : (
        <div className="space-y-3">
          {filteredLines.length === 0 ? (
            <p className="text-sm text-slate-500">No KPI lines for this filter.</p>
          ) : (
            filteredLines.map((line) => (
              <LineCard
                key={line.lineKey}
                line={line}
                view={view}
                expanded={expandedKey === line.lineKey}
                onToggle={() =>
                  setExpandedKey((current) => (current === line.lineKey ? null : line.lineKey))
                }
                draftMonths={
                  draftByLine[line.lineKey] ?? line.standardMonths.map((value) => String(value))
                }
                onDraftChange={(monthIndex, value) => {
                  setDraftByLine((prev) => {
                    const current = [...(prev[line.lineKey] ?? line.standardMonths.map(String))];
                    current[monthIndex] = value;
                    return { ...prev, [line.lineKey]: current };
                  });
                }}
                onCopyRollup={() => {
                  setDraftByLine((prev) => ({
                    ...prev,
                    [line.lineKey]: line.rollupMonths.map((value) => String(value))
                  }));
                }}
                onSave={() => void saveLine(line)}
                onApply={() => void applyLine(line)}
                saving={lineWorking[line.lineKey] === "save"}
                applying={lineWorking[line.lineKey] === "apply"}
                message={lineMessage[line.lineKey] ?? null}
                error={lineError[line.lineKey] ?? null}
              />
            ))
          )}
        </div>
      )}
    </div>
  );
}
