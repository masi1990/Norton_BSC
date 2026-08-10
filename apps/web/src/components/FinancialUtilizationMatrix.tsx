"use client";

import { useMemo } from "react";

const MONTH_LABELS = ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun"];

type InitiativeRow = {
  id: string;
  title: string;
  targetOutput: number;
  fiscalYearTotal: number;
  months: number[];
  utilizationPercent: number | null;
};

type LineRow = {
  corporateKpiId: string;
  title: string;
  measure: string;
  targetOutput: number;
  fiscalYearTotal: number;
  utilizationPercent: number | null;
  months: number[];
  initiativeCount: number;
  initiatives: InitiativeRow[];
};

type Report = {
  totalTarget: number;
  totalActual: number;
  utilizationPercent: number | null;
  monthlyTotals: number[];
  monthlyUtilization: Array<number | null>;
  lines: LineRow[];
};

type Props = {
  report: Report;
  className?: string;
};

function utilizationClass(pct: number | null): string {
  if (pct == null) return "text-slate-500";
  if (pct >= 100) return "text-emerald-700 font-semibold";
  if (pct >= 75) return "text-cyan-800";
  if (pct >= 50) return "text-amber-700";
  return "text-rose-700";
}

function utilizationBg(pct: number | null): string {
  if (pct == null) return "bg-slate-50";
  if (pct >= 100) return "bg-emerald-50";
  if (pct >= 75) return "bg-cyan-50";
  if (pct >= 50) return "bg-amber-50";
  return "bg-rose-50";
}

function fmt(value: number): string {
  return value.toLocaleString(undefined, { maximumFractionDigits: 0 });
}

function pctLabel(pct: number | null): string {
  return pct != null ? `${pct}%` : "—";
}

type MatrixRow = {
  key: string;
  label: string;
  depth: number;
  target: number;
  months: number[];
  ytd: number;
  utilizationPercent: number | null;
  measure: string;
};

export function FinancialUtilizationMatrix({ report, className = "" }: Props) {
  const rows = useMemo(() => {
    const out: MatrixRow[] = [];
    for (const line of report.lines) {
      out.push({
        key: line.corporateKpiId,
        label: line.title,
        depth: 0,
        target: line.targetOutput,
        months: line.months,
        ytd: line.fiscalYearTotal,
        utilizationPercent: line.utilizationPercent,
        measure: line.measure
      });
      for (const init of line.initiatives) {
        out.push({
          key: init.id,
          label: init.title,
          depth: 1,
          target: init.targetOutput,
          months: init.months,
          ytd: init.fiscalYearTotal,
          utilizationPercent: init.utilizationPercent,
          measure: line.measure
        });
      }
    }
    return out;
  }, [report.lines]);

  return (
    <section className={`rounded-xl border border-slate-200 bg-white shadow-sm ${className}`}>
      <div className="border-b border-slate-200 px-4 py-3">
        <h3 className="text-base font-semibold text-slate-900">Fund utilization matrix</h3>
        <p className="mt-0.5 text-xs text-slate-600">
          Financial quadrant — same monthly totals as the staff scorecard grid (canonical finance SSOT when set,
          otherwise rolled up from assignee M1–M12). Util % = YTD actual ÷ annual target.
        </p>
      </div>

      <div className="overflow-x-auto">
        <table className="min-w-[1320px] table-fixed border-collapse text-xs">
          <colgroup>
            <col className="w-[15rem]" />
            {MONTH_LABELS.map((label) => (
              <col key={label} className="w-[5.75rem]" />
            ))}
            <col className="w-[7rem]" />
            <col className="w-[7rem]" />
            <col className="w-[5.5rem]" />
          </colgroup>
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-[11px] uppercase tracking-wide text-slate-500">
              <th className="sticky left-0 z-10 bg-slate-50 px-3 py-2 font-semibold">Budget line</th>
              {MONTH_LABELS.map((label) => (
                <th key={label} className="px-2 py-2 text-right font-semibold tabular-nums">
                  {label}
                </th>
              ))}
              <th className="px-2 py-2 text-right font-semibold">YTD</th>
              <th className="px-2 py-2 text-right font-semibold">Target</th>
              <th className="px-2 py-2 text-right font-semibold">Util %</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-b border-slate-100 hover:bg-slate-50/80">
                <td
                  className={`sticky left-0 z-10 whitespace-normal break-words bg-white px-3 py-1.5 align-top font-medium leading-snug text-slate-900 ${row.depth ? "pl-6 text-slate-700" : ""}`}
                >
                  {row.depth ? "↳ " : ""}
                  {row.label}
                </td>
                {row.months.map((value, idx) => (
                  <td key={idx} className="whitespace-normal break-words px-2 py-1.5 text-right tabular-nums text-slate-700">
                    {fmt(value)}
                  </td>
                ))}
                <td className="px-2 py-1.5 text-right tabular-nums font-medium text-slate-900">
                  {fmt(row.ytd)}
                </td>
                <td className="px-2 py-1.5 text-right tabular-nums text-slate-600">{fmt(row.target)}</td>
                <td
                  className={`px-2 py-1.5 text-right tabular-nums ${utilizationClass(row.utilizationPercent)} ${utilizationBg(row.utilizationPercent)}`}
                >
                  {pctLabel(row.utilizationPercent)}
                </td>
              </tr>
            ))}
            <tr className="border-t-2 border-slate-300 bg-cyan-50/60 font-semibold">
              <td className="sticky left-0 z-10 bg-cyan-50/60 px-3 py-2 text-slate-900">Financial quadrant total</td>
              {report.monthlyTotals.map((value, idx) => (
                <td key={idx} className="px-2 py-2 text-right tabular-nums text-slate-900">
                  {fmt(value)}
                </td>
              ))}
              <td className="px-2 py-2 text-right tabular-nums text-slate-900">{fmt(report.totalActual)}</td>
              <td className="px-2 py-2 text-right tabular-nums text-slate-700">{fmt(report.totalTarget)}</td>
              <td
                className={`px-2 py-2 text-right tabular-nums ${utilizationClass(report.utilizationPercent)}`}
              >
                {pctLabel(report.utilizationPercent)}
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap gap-4 border-t border-slate-100 px-4 py-2 text-[11px] text-slate-600">
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded bg-emerald-100 ring-1 ring-emerald-300" />
          ≥100% on target
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded bg-cyan-100 ring-1 ring-cyan-300" />
          75–99%
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded bg-amber-100 ring-1 ring-amber-300" />
          50–74%
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded bg-rose-100 ring-1 ring-rose-300" />
          &lt;50%
        </span>
      </div>
    </section>
  );
}
