"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { apiJson } from "@/lib/api";
import { ListPanel } from "@/components/ListPanel";
import { FinancialUtilizationMatrix } from "@/components/FinancialUtilizationMatrix";
import { ScorecardPdfExportButton } from "@/lib/scorecardPdfExport";
import { downloadFinancialMatrixPdf } from "@/lib/financialMatrixPdfExport";

type FinancialCanonicalReport = {
  fiscalYearId: string;
  fiscalYear: { id: string; year: number };
  lineCount: number;
  totalTarget: number;
  totalActual: number;
  utilizationPercent: number | null;
  monthlyTotals: number[];
  monthlyUtilization: Array<number | null>;
  lines: Array<{
    corporateKpiId: string;
    title: string;
    measure: string;
    targetOutput: number;
    fiscalYearTotal: number;
    utilizationPercent: number | null;
    months: number[];
    initiativeCount: number;
    initiatives: Array<{
      id: string;
      title: string;
      targetOutput: number;
      fiscalYearTotal: number;
      months: number[];
      utilizationPercent: number | null;
    }>;
  }>;
};

type Props = {
  fiscalYearId?: string;
  className?: string;
  refreshKey?: number;
};

export function FinancialCanonicalPanel({ fiscalYearId, className = "", refreshKey = 0 }: Props) {
  const [report, setReport] = useState<FinancialCanonicalReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!fiscalYearId) {
      setReport(null);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await apiJson<FinancialCanonicalReport>(
        `/api/reports/financial-canonical?fiscalYearId=${encodeURIComponent(fiscalYearId)}`
      );
      setReport(data);
    } catch (e) {
      setReport(null);
      setError(e instanceof Error ? e.message : "Failed to load financial summary");
    } finally {
      setLoading(false);
    }
  }, [fiscalYearId, refreshKey]);

  useEffect(() => {
    void load();
  }, [load]);

  const pct = report?.utilizationPercent ?? null;

  return (
    <section
      className={`rounded-xl border border-cyan-200 bg-gradient-to-br from-cyan-50 to-white p-4 shadow-sm ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-cyan-800">Financial SSOT</p>
          <h2 className="text-lg font-semibold text-slate-900">Canonical budget lines</h2>
          <p className="mt-1 text-sm text-slate-600">
            Official finance actuals from corporate KPI budget initiatives (Check / Act).
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {report ? (
            <ScorecardPdfExportButton
              onExport={() => downloadFinancialMatrixPdf(report)}
              documentTitle="Export financial matrix PDF"
              label="Export PDF"
            />
          ) : null}
          <Link
            href="/corporate-scorecard/kpis"
            className="rounded-lg border border-cyan-300 bg-white px-3 py-1.5 text-sm font-medium text-cyan-900 hover:bg-cyan-50"
          >
            Manage KPI lines
          </Link>
        </div>
      </div>

      {loading ? <p className="mt-3 text-sm text-slate-600">Loading financial summary…</p> : null}
      {error ? <p className="mt-3 text-sm text-rose-700">{error}</p> : null}

      {report ? (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-cyan-100 bg-white/80 p-3">
              <p className="text-xs text-slate-500">Canonical KPI lines</p>
              <p className="text-xl font-semibold tabular-nums text-slate-900">{report.lineCount}</p>
            </div>
            <div className="rounded-lg border border-cyan-100 bg-white/80 p-3">
              <p className="text-xs text-slate-500">FY actual (sum)</p>
              <p className="text-xl font-semibold tabular-nums text-slate-900">
                {report.totalActual.toLocaleString(undefined, { maximumFractionDigits: 0 })}
              </p>
            </div>
            <div className="rounded-lg border border-cyan-100 bg-white/80 p-3">
              <p className="text-xs text-slate-500">vs target</p>
              <p className="text-xl font-semibold tabular-nums text-slate-900">
                {pct != null ? `${pct}%` : "—"}
              </p>
            </div>
          </div>
          <div className="mt-4">
            <FinancialUtilizationMatrix report={report} />
          </div>
          <div className="mt-4">
            <ListPanel
              items={report.lines}
              accent="do"
              searchPlaceholder="Search KPI line title…"
              filterItem={(line, q) => line.title.toLowerCase().includes(q)}
              getItemKey={(line) => line.corporateKpiId}
              emptyMessage="No canonical financial KPI lines for this fiscal year yet."
              renderItem={(line) => (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-sm">
                  <span className="font-medium text-slate-900">{line.title}</span>
                  <span className="text-xs tabular-nums text-slate-600">
                    {line.fiscalYearTotal.toLocaleString(undefined, { maximumFractionDigits: 0 })} /{" "}
                    {line.targetOutput.toLocaleString(undefined, { maximumFractionDigits: 0 })}{" "}
                    {line.measure}
                    {line.utilizationPercent != null ? ` · ${line.utilizationPercent}% utilized` : ""}
                    {line.initiativeCount > 0 ? ` · ${line.initiativeCount} lines` : ""}
                  </span>
                </div>
              )}
            />
          </div>
        </>
      ) : null}
    </section>
  );
}
