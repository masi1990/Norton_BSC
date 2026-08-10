"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { apiJson } from "@/lib/api";
import { STANDARDS_STAGE_CATALOG } from "@/lib/standardsStageCatalog";

type PipelineReport = {
  summary: {
    totalProjects: number;
    pipelineCount: number;
    publishedCount: number;
    publishedTarget: number;
    publishedProgressPct: number;
  };
  funnel: Array<{ stage: string; label: string; index: number; count: number }>;
};

type Props = {
  fiscalYearId?: string;
  className?: string;
  refreshKey?: number;
};

export function StandardsProcessPanel({ fiscalYearId, className = "", refreshKey = 0 }: Props) {
  const [report, setReport] = useState<PipelineReport | null>(null);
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
      const data = await apiJson<PipelineReport>(
        `/api/reports/standards-pipeline?fiscalYearId=${encodeURIComponent(fiscalYearId)}`
      );
      setReport(data);
    } catch (e) {
      setReport(null);
      setError(e instanceof Error ? e.message : "Failed to load standards pipeline");
    } finally {
      setLoading(false);
    }
  }, [fiscalYearId, refreshKey]);

  useEffect(() => {
    void load();
  }, [load]);

  const stageAbbrev = Object.fromEntries(
    STANDARDS_STAGE_CATALOG.map((row) => [row.index, row.abbreviation])
  );

  return (
    <section
      className={`rounded-xl border border-violet-200 bg-gradient-to-br from-violet-50 to-white p-4 shadow-sm ${className}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-violet-800">Standards SSOT</p>
          <h2 className="text-lg font-semibold text-slate-900">Pipeline by stage (0–7)</h2>
          <p className="mt-1 text-sm text-slate-600">
            Stages 0–6 in pipeline; stage 7 <strong className="font-medium">ARS</strong> published.
          </p>
        </div>
        <Link
          href="/standards/pipeline"
          className="rounded-lg border border-violet-300 bg-white px-3 py-1.5 text-sm font-medium text-violet-900 hover:bg-violet-50"
        >
          Full pipeline report
        </Link>
      </div>

      {loading ? <p className="mt-3 text-sm text-slate-600">Loading standards summary…</p> : null}
      {error ? <p className="mt-3 text-sm text-rose-700">{error}</p> : null}

      {report ? (
        <>
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-violet-100 bg-white/80 p-3">
              <p className="text-xs text-slate-500">In pipeline (0–6)</p>
              <p className="text-xl font-semibold tabular-nums text-slate-900">{report.summary.pipelineCount}</p>
            </div>
            <div className="rounded-lg border border-violet-100 bg-white/80 p-3">
              <p className="text-xs text-slate-500">Published ARS (7)</p>
              <p className="text-xl font-semibold tabular-nums text-slate-900">{report.summary.publishedCount}</p>
            </div>
            <div className="rounded-lg border border-violet-100 bg-white/80 p-3">
              <p className="text-xs text-slate-500">Published vs target</p>
              <p className="text-xl font-semibold tabular-nums text-slate-900">
                {report.summary.publishedProgressPct.toFixed(1)}%
              </p>
            </div>
          </div>
          <div className="mt-4 flex flex-wrap gap-1.5">
            {report.funnel.map((row) => (
              <span
                key={row.stage}
                className="inline-flex items-center gap-1 rounded-full border border-violet-200 bg-white px-2 py-0.5 text-[11px] text-slate-700"
                title={row.label}
              >
                <span className="font-semibold text-violet-900">{stageAbbrev[row.index] ?? row.index}</span>
                <span className="tabular-nums">{row.count}</span>
              </span>
            ))}
          </div>
        </>
      ) : null}
    </section>
  );
}
