"use client";

import type { StandardsMonthlyMatrixReport } from "@/lib/standardsStageCatalog";

function MatrixTable({
  title,
  subtitle,
  rows,
  monthLabels,
  totals
}: {
  title: string;
  subtitle: string;
  rows: StandardsMonthlyMatrixReport["pipeline"];
  monthLabels: string[];
  totals: number[];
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
                  <td key={`${row.stage}-${idx}`} className="p-2 text-center tabular-nums text-slate-800">
                    {value > 0 ? value : "—"}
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

export function StandardsMonthlyMatrixPanels({ matrix }: { matrix: StandardsMonthlyMatrixReport }) {
  return (
    <div className="space-y-6">
      <MatrixTable
        title="Status of standards under development"
        subtitle="Stages 0–6 — counts by procedural stage and fiscal month (from stage history)."
        rows={matrix.pipeline}
        monthLabels={matrix.monthLabels}
        totals={matrix.pipelineTotals}
      />
      <MatrixTable
        title="Develop standards in the following sectors"
        subtitle="Stage 7 — published African Regional Standards (ARS) by fiscal month."
        rows={matrix.published}
        monthLabels={matrix.monthLabels}
        totals={matrix.publishedTotals}
      />
    </div>
  );
}
