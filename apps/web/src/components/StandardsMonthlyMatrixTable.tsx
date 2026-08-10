"use client";

import type { StandardsMonthlyMatrixReport, StandardsStageKey } from "@/lib/standardsStageCatalog";
import { performanceMonthInputClass } from "@/lib/performanceInputStyles";

function MatrixTable({
  title,
  subtitle,
  rows,
  monthLabels,
  totals,
  editable,
  disabled,
  onMonthChange
}: {
  title: string;
  subtitle: string;
  rows: StandardsMonthlyMatrixReport["pipeline"];
  monthLabels: string[];
  totals: number[];
  editable?: boolean;
  disabled?: boolean;
  onMonthChange?: (stage: StandardsStageKey, monthIndex: number, value: string) => void;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <header className="border-b border-slate-200 bg-slate-50 px-4 py-3">
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        <p className="mt-1 text-xs text-slate-600">{subtitle}</p>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[960px] text-left text-xs">
          <thead className="bg-slate-50 text-slate-600">
            <tr>
              <th className="sticky left-0 z-10 bg-slate-50 p-2 font-medium">Stage</th>
              <th className="p-2 font-medium">Document</th>
              <th className="p-2 font-medium">Abbr.</th>
              {monthLabels.map((label) => (
                <th key={label} className="p-2 text-center font-medium tabular-nums">
                  {label}
                </th>
              ))}
              <th className="p-2 text-center font-medium">Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.stage} className="border-t border-slate-100">
                <td className="sticky left-0 z-10 bg-white p-2 font-medium text-slate-800">
                  {row.stageLabel}
                </td>
                <td className="p-2 text-slate-700">{row.documentName}</td>
                <td className="p-2 font-mono text-slate-600">{row.abbreviation}</td>
                {row.months.map((value, idx) => (
                  <td key={`${row.stage}-${idx}`} className="p-1 text-center tabular-nums">
                    {editable && onMonthChange ? (
                      <input
                        type="number"
                        min={0}
                        step={1}
                        disabled={disabled}
                        className={`mx-auto ${performanceMonthInputClass({ saving: disabled })} text-center`}
                        value={value > 0 ? value : ""}
                        placeholder="0"
                        aria-label={`${row.abbreviation} ${monthLabels[idx]}`}
                        onChange={(e) => onMonthChange(row.stage, idx, e.target.value)}
                        onWheel={(e) => e.currentTarget.blur()}
                      />
                    ) : (
                      <span className="text-slate-800">{value > 0 ? value : "—"}</span>
                    )}
                  </td>
                ))}
                <td className="p-2 text-center font-semibold tabular-nums text-slate-900">{row.total}</td>
              </tr>
            ))}
            <tr className="border-t border-slate-200 bg-slate-50 font-semibold text-slate-900">
              <td className="sticky left-0 z-10 bg-slate-50 p-2" colSpan={3}>
                Monthly total
              </td>
              {totals.map((value, idx) => (
                <td key={`total-${idx}`} className="p-2 text-center tabular-nums">
                  {value > 0 ? value : "—"}
                </td>
              ))}
              <td className="p-2 text-center tabular-nums">{totals.reduce((s, n) => s + n, 0)}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function StandardsMonthlyMatrixPanels({
  matrix,
  showPipeline = true,
  showPublished = true,
  editable = false,
  disabled = false,
  onMonthChange
}: {
  matrix: StandardsMonthlyMatrixReport;
  showPipeline?: boolean;
  showPublished?: boolean;
  editable?: boolean;
  disabled?: boolean;
  onMonthChange?: (section: "pipeline" | "published", stage: StandardsStageKey, monthIndex: number, value: string) => void;
}) {
  const matrixSubtitle = editable
    ? "Enter counts per stage and fiscal month. Monthly totals sync to scorecards when you save."
    : undefined;

  return (
    <div className="space-y-6">
      {showPipeline ? (
        <MatrixTable
          title="Status of standards under development"
          subtitle={
            matrixSubtitle ??
            "Stages 0–6 — current pipeline projects by procedural stage and fiscal month of last update."
          }
          rows={matrix.pipeline}
          monthLabels={matrix.monthLabels}
          totals={matrix.pipelineTotals}
          editable={editable}
          disabled={disabled}
          onMonthChange={
            onMonthChange
              ? (stage, monthIndex, value) => onMonthChange("pipeline", stage, monthIndex, value)
              : undefined
          }
        />
      ) : null}
      {showPublished ? (
        <MatrixTable
          title="Develop standards in the following sectors"
          subtitle={
            matrixSubtitle ??
            "Stage 7 — published African Regional Standards (ARS) by fiscal month."
          }
          rows={matrix.published}
          monthLabels={matrix.monthLabels}
          totals={matrix.publishedTotals}
          editable={editable}
          disabled={disabled}
          onMonthChange={
            onMonthChange
              ? (stage, monthIndex, value) => onMonthChange("published", stage, monthIndex, value)
              : undefined
          }
        />
      ) : null}
    </div>
  );
}
