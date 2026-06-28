"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { apiJson } from "@/lib/api";
import { ScorecardPdfExportButton } from "@/lib/scorecardPdfExport";
import { downloadStandardsPipelinePdf } from "@/lib/scorecardPdfBuilder";
import { StandardsMonthlyMatrixPanels } from "@/components/StandardsMonthlyMatrixTable";
import { CascadeHelpCallout } from "@/components/CascadeHelpCallout";
import { SectionJumpNav } from "@/components/SectionJumpNav";
import { ListPanel } from "@/components/ListPanel";
import type { StandardsMonthlyMatrixReport } from "@/lib/standardsStageCatalog";

type FiscalYear = { id: string; year: number; isActive?: boolean };

type StandardsStage =
  | "Preliminary"
  | "Proposal"
  | "Preparatory"
  | "Committee"
  | "Enquiry"
  | "Ballot"
  | "Approval"
  | "PublishedStandard";

type PipelineReport = {
  fiscalYearId: string;
  fiscalYear: { id: string; year: number; isActive: boolean };
  summary: {
    totalProjects: number;
    pipelineCount: number;
    publishedCount: number;
    publishedTarget: number;
    publishedProgressPct: number;
    agingCount: number;
  };
  funnel: Array<{ stage: StandardsStage; label: string; index: number; count: number }>;
  byTechnicalCommittee: Array<{
    technicalCommitteeId: string | null;
    code: string;
    name: string;
    pipelineCount: number;
    publishedCount: number;
    projectCount: number;
    lastUpdatedAt: string | null;
    lastUpdatedBy: string | null;
  }>;
  byDocumentType: Array<{ documentType: string; pipelineCount: number; publishedCount: number }>;
  recentActivity: Array<{
    id: string;
    projectRef: string;
    title: string | null;
    documentType: string;
    proceduralStage: StandardsStage;
    technicalCommitteeCode: string | null;
    updatedAt: string;
    enteredByName: string;
  }>;
  monthlyMatrix: StandardsMonthlyMatrixReport;
};

type ActiveContext = {
  fiscalYear: { id: string; year: number } | null;
};

const POLL_MS = 60_000;

const STAGE_SHORT: Record<StandardsStage, string> = {
  Preliminary: "0",
  Proposal: "1",
  Preparatory: "2",
  Committee: "3",
  Enquiry: "4",
  Ballot: "5",
  Approval: "6",
  PublishedStandard: "7"
};

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export default function StandardsPipelinePage() {
  const [fiscalYearId, setFiscalYearId] = useState<string | null>(null);
  const [fiscalYears, setFiscalYears] = useState<FiscalYear[]>([]);
  const [report, setReport] = useState<PipelineReport | null>(null);
  const [tcManagers, setTcManagers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadReport = useCallback(async (fyId: string, options?: { silent?: boolean }) => {
    if (!options?.silent) {
      setLoading(true);
      setError(null);
    }
    try {
      const data = await apiJson<PipelineReport>(`/api/reports/standards-pipeline?fiscalYearId=${fyId}`);
      setReport(data);
    } catch (err) {
      if (!options?.silent) {
        setReport(null);
        setError(err instanceof Error ? err.message : "Failed to load standards pipeline report");
      }
    } finally {
      if (!options?.silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    apiJson<Array<{ id: string; code: string; tcManager: { name: string } | null }>>(
      "/api/ref/technical-committees"
    )
      .then((rows) => {
        const map: Record<string, string> = {};
        for (const row of rows) {
          if (row.tcManager?.name) map[row.code] = row.tcManager.name;
        }
        setTcManagers(map);
      })
      .catch(() => setTcManagers({}));
  }, []);

  useEffect(() => {
    apiJson<FiscalYear[]>("/api/ref/fiscal-years?all=1")
      .then(setFiscalYears)
      .catch(() => setFiscalYears([]));
    apiJson<ActiveContext>("/api/ref/active-context")
      .then((ctx) => {
        if (ctx.fiscalYear?.id) {
          setFiscalYearId(ctx.fiscalYear.id);
          return loadReport(ctx.fiscalYear.id);
        }
        setError("No active fiscal year — set one in Setup hub");
        setLoading(false);
      })
      .catch(() => {
        setError("Failed to load active fiscal year");
        setLoading(false);
      });
  }, [loadReport]);

  useEffect(() => {
    if (!fiscalYearId) return;
    const id = window.setInterval(() => {
      void loadReport(fiscalYearId, { silent: true });
    }, POLL_MS);
    return () => window.clearInterval(id);
  }, [fiscalYearId, loadReport]);

  const handleExportPdf = useCallback(() => {
    if (!report) return;
    downloadStandardsPipelinePdf({
      fileName: `standards-pipeline-FY${report.fiscalYear.year}`,
      metadata: {
        title: "Standards pipeline report",
        quarter: "Full fiscal year",
        userName: "Organisation",
        department: "Standards development",
        strategicPeriod: "—",
        fiscalYear: `FY ${report.fiscalYear.year}`
      },
      report
    });
  }, [report]);

  const maxFunnel = Math.max(1, ...(report?.funnel.map((row) => row.count) ?? [1]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Standards pipeline</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Executive and TC oversight of standards development — stage funnel, committee totals, deliverable mix,
            and FY published progress against corporate targets.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {report ? (
            <ScorecardPdfExportButton
              onExport={handleExportPdf}
              documentTitle="Export standards pipeline PDF"
            />
          ) : null}
          <Link
            href="/staff"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          >
            Individual workspace
          </Link>
          <Link
            href="/dashboard"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          >
            Performance dashboard
          </Link>
        </div>
      </div>

      {report ? (
        <p className="text-sm text-slate-600">
          Fiscal year <span className="font-semibold text-slate-900">FY {report.fiscalYear.year}</span>
          {report.fiscalYear.isActive ? (
            <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
              Active
            </span>
          ) : null}
        </p>
      ) : null}

      <CascadeHelpCallout variant="check" />

      <div
        id="standards-scope"
        className="scroll-mt-24 flex flex-wrap items-end gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
        tabIndex={-1}
      >
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Fiscal year</span>
          <select
            className="mt-1 block min-w-[8rem] rounded-md border-2 border-slate-300 bg-white px-3 py-2 text-sm"
            value={fiscalYearId ?? ""}
            onChange={(e) => {
              const next = e.target.value;
              setFiscalYearId(next);
              void loadReport(next);
            }}
          >
            {fiscalYears.map((fy) => (
              <option key={fy.id} value={fy.id}>
                FY {fy.year}
                {fy.isActive ? " (active)" : ""}
              </option>
            ))}
          </select>
        </label>
        <p className="text-xs text-slate-500">Auto-refreshes every 60 seconds while this page is open.</p>
      </div>

      <SectionJumpNav
        accent="check"
        sections={[
          { id: "standards-scope", label: "Scope" },
          { id: "standards-summary", label: "Summary" },
          { id: "standards-matrix", label: "Half-year" },
          { id: "standards-funnel", label: "Period" },
          { id: "standards-committees", label: "Committees" },
          { id: "standards-activity", label: "Activity" }
        ]}
      />

      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{error}</div>
      ) : null}

      {loading ? (
        <p className="text-sm text-slate-500">Loading pipeline report…</p>
      ) : report ? (
        <>
          <section id="standards-summary" className="scroll-mt-24 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" tabIndex={-1}>
            {[
              { label: "In pipeline", value: report.summary.pipelineCount, sub: "Stages 0–6" },
              { label: "Published (FY)", value: report.summary.publishedCount, sub: "Stage 7" },
              {
                label: "FY target progress",
                value: `${report.summary.publishedProgressPct.toFixed(0)}%`,
                sub: `${report.summary.publishedCount} / ${report.summary.publishedTarget} target`
              },
              { label: "Aging (>90d)", value: report.summary.agingCount, sub: "Non-published projects" }
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{card.label}</p>
                <p className="mt-2 text-3xl font-semibold text-slate-900">{card.value}</p>
                <p className="mt-1 text-xs text-slate-500">{card.sub}</p>
              </div>
            ))}
          </section>

          {report.monthlyMatrix ? (
            <div id="standards-matrix" className="scroll-mt-24" tabIndex={-1}>
              <StandardsMonthlyMatrixPanels matrix={report.monthlyMatrix} />
            </div>
          ) : null}

          <div className="grid gap-6 lg:grid-cols-2">
            <section
              id="standards-funnel"
              className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              tabIndex={-1}
            >
              <h2 className="text-sm font-semibold text-slate-900">Stage funnel</h2>
              <p className="mt-1 text-xs text-slate-500">Count per procedural stage (0–7)</p>
              <ul className="mt-4 space-y-3">
                {report.funnel.map((row) => (
                  <li key={row.stage} className="flex items-center gap-3">
                    <span className="w-36 shrink-0 text-xs text-slate-600">{row.label}</span>
                    <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <div
                        className={`h-full rounded-full ${
                          row.stage === "PublishedStandard" ? "bg-emerald-500" : "bg-indigo-500"
                        }`}
                        style={{ width: `${(row.count / maxFunnel) * 100}%` }}
                      />
                    </div>
                    <span className="w-8 text-right text-sm font-medium text-slate-900">{row.count}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <h2 className="text-sm font-semibold text-slate-900">By document type</h2>
              <p className="mt-1 text-xs text-slate-500">Pipeline vs published per deliverable type</p>
              <div className="mt-4">
                <ListPanel
                  items={report.byDocumentType}
                  accent="check"
                  searchPlaceholder="Search document type…"
                  filterItem={(row, q) => row.documentType.toLowerCase().includes(q)}
                  getItemKey={(row) => row.documentType}
                  renderItem={(row) => (
                    <div className="flex justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                      <span className="font-medium text-slate-800">{row.documentType}</span>
                      <span className="text-slate-600">
                        Pipeline {row.pipelineCount} · Published {row.publishedCount}
                      </span>
                    </div>
                  )}
                  emptyMessage="No standards projects recorded this FY."
                />
              </div>
            </section>
          </div>

          <section
            id="standards-committees"
            className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            tabIndex={-1}
          >
            <h2 className="text-sm font-semibold text-slate-900">By technical committee</h2>
            <p className="mt-1 text-xs text-slate-500">Pipeline and published totals with last SSOT update</p>
            <div className="mt-4">
              <ListPanel
                items={report.byTechnicalCommittee}
                accent="check"
                searchPlaceholder="Search TC code or name…"
                filterItem={(row, q) =>
                  row.code.toLowerCase().includes(q) || row.name.toLowerCase().includes(q)
                }
                getItemKey={(row) => row.code}
                renderItem={(row) => (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-indigo-800">{row.code}</span>
                      <span className="text-slate-600">
                        Pipeline {row.pipelineCount} · Published {row.publishedCount} · Projects {row.projectCount}
                      </span>
                    </div>
                    <p className="mt-1 text-slate-800">{row.name}</p>
                    <p className="text-xs text-slate-500">
                      TC manager: {tcManagers[row.code] ?? "—"}
                      {row.lastUpdatedAt
                        ? ` · Updated ${fmtDate(row.lastUpdatedAt)}${row.lastUpdatedBy ? ` · ${row.lastUpdatedBy}` : ""}`
                        : ""}
                    </p>
                  </div>
                )}
                emptyMessage="No committee assignments yet."
              />
            </div>
          </section>

          <section
            id="standards-activity"
            className="scroll-mt-24 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            tabIndex={-1}
          >
            <h2 className="text-sm font-semibold text-slate-900">Recent activity</h2>
            <p className="mt-1 text-xs text-slate-500">Latest standards register updates (SSOT)</p>
            <div className="mt-4">
              <ListPanel
                items={report.recentActivity}
                accent="check"
                searchPlaceholder="Search ref, title, or user…"
                filterItem={(row, q) =>
                  row.projectRef.toLowerCase().includes(q) ||
                  (row.title?.toLowerCase().includes(q) ?? false) ||
                  row.enteredByName.toLowerCase().includes(q)
                }
                getItemKey={(row) => row.id}
                renderItem={(row) => (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs text-slate-800">{row.projectRef}</span>
                      <span className="text-xs text-slate-500">{fmtDate(row.updatedAt)}</span>
                    </div>
                    <p className="font-medium text-slate-900">{row.title ?? "—"}</p>
                    <p className="text-xs text-slate-600">
                      {row.documentType} · Stage {STAGE_SHORT[row.proceduralStage]} · TC{" "}
                      {row.technicalCommitteeCode ?? "—"} · {row.enteredByName}
                    </p>
                  </div>
                )}
                emptyMessage="No recent updates."
              />
            </div>
          </section>
        </>
      ) : null}

      {fiscalYearId && !loading && !report && !error ? (
        <p className="text-sm text-slate-500">No pipeline data for the selected fiscal year.</p>
      ) : null}
    </div>
  );
}
