"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiJson } from "@/lib/api";
import { roleHasAtLeast } from "@/lib/app-roles";
import {
  BSC_PERSPECTIVE_LABELS,
  BSC_PERSPECTIVE_ORDER,
  BSC_PERSPECTIVE_SHORT_LABELS,
  type BscPerspective
} from "@/lib/bscPerspectives";
import {
  periodMetricsFromPerformance,
  type IndividualPerformancePeriod,
  type PeriodTabDef,
  type ScorecardPerfSlice
} from "@/lib/individualPerformanceMetrics";
import { IndividualPerformancePeriodTabs } from "@/components/IndividualPerformancePeriodTabs";
import { ApprovalWorkflowSteps } from "@/components/IndividualCardSignatureSection";
import { signatureStatusLabel, signatureStatusTone } from "@/components/DigitalSignaturePad";
import type { CorporateCardSignatureRecord } from "@/components/CorporateCardSignatureSection";

type Me = { id: string; name: string; role: string };
type FiscalYear = { id: string; year: number; isActive?: boolean };

type ScorecardPerformance = ScorecardPerfSlice & {
  status?: string | null;
  pendingProcessOwner?: boolean;
  rollupSource?: string;
};

type ScorecardGridRow = {
  rowKey: string;
  rowType: "parent" | "child";
  no: number;
  kpiTitle: string;
  initiativeTitle: string | null;
  measure: string;
  targetOutput: number;
  weight: number;
  perspective: BscPerspective;
  performance: ScorecardPerformance | null;
};

type ScorecardGridResponse = {
  level: "corporate" | "department";
  fiscalYearId: string;
  performanceSignal?: "self" | "moderated";
  rows: ScorecardGridRow[];
};

type PerspectiveSummary = {
  weight: number;
  total: number;
  achieve: number;
  weighted: number;
};

const OVERALL_PERIOD_TABS: PeriodTabDef[] = [
  { key: "Q1", label: "Q1", hint: "M1-3", description: "Quarter 1 corporate performance." },
  { key: "Q2", label: "Q2", hint: "M4-6", description: "Quarter 2 corporate performance." },
  { key: "halfYear", label: "Half-year", hint: "M1-6", description: "Half-year corporate performance." },
  { key: "Q3", label: "Q3", hint: "M7-9", description: "Quarter 3 corporate performance." },
  { key: "Q4", label: "Q4", hint: "M10-12", description: "Quarter 4 corporate performance." },
  {
    key: "cumulative",
    label: "Year-end avg",
    hint: "Q1-Q4",
    description: "Simple average of Q1, Q2, Q3, and Q4 performance."
  },
  {
    key: "all",
    label: "Cumulative M1-M12",
    hint: "12 months",
    description: "Full cumulative corporate performance across M1 through M12."
  }
];

const PERSPECTIVE_TONES: Record<BscPerspective, string> = {
  Financial: "border-sky-200 bg-sky-50 text-sky-950",
  Customer: "border-emerald-200 bg-emerald-50 text-emerald-950",
  InternalProcess: "border-amber-200 bg-amber-50 text-amber-950",
  LearningAndGrowth: "border-violet-200 bg-violet-50 text-violet-950"
};

const emptySummary = (): PerspectiveSummary => ({ weight: 0, total: 0, achieve: 0, weighted: 0 });

const fmt = (value: number, digits = 2) => (Number.isFinite(value) ? value.toFixed(digits) : "-");

function parentRows(grid: ScorecardGridResponse | null): ScorecardGridRow[] {
  return (grid?.rows ?? []).filter((row) => row.rowType === "parent");
}

function summarizeRows(rows: ScorecardGridRow[], period: IndividualPerformancePeriod): Record<BscPerspective, PerspectiveSummary> {
  const summary: Record<BscPerspective, PerspectiveSummary> = {
    Financial: emptySummary(),
    Customer: emptySummary(),
    InternalProcess: emptySummary(),
    LearningAndGrowth: emptySummary()
  };
  for (const row of rows) {
    const bucket = summary[row.perspective];
    bucket.weight += Number(row.weight) || 0;
    if (!row.performance) continue;
    const metrics = periodMetricsFromPerformance(row.performance, period, row.weight, {
      measure: row.measure,
      annualTarget: row.targetOutput
    });
    bucket.total += Number(metrics.total) || 0;
    bucket.achieve += Number(metrics.achieve) || 0;
    bucket.weighted += Number(metrics.weighted) || 0;
  }
  return summary;
}

function overall(summary: Record<BscPerspective, PerspectiveSummary>): PerspectiveSummary {
  return BSC_PERSPECTIVE_ORDER.reduce<PerspectiveSummary>((total, perspective) => {
    const row = summary[perspective];
    total.weight += row.weight;
    total.total += row.total;
    total.achieve += row.achieve;
    total.weighted += row.weighted;
    return total;
  }, emptySummary());
}

function topVariances(
  selfRows: ScorecardGridRow[],
  moderatedRows: ScorecardGridRow[],
  period: IndividualPerformancePeriod
) {
  const moderatedByKey = new Map(moderatedRows.map((row) => [row.rowKey, row]));
  return selfRows
    .map((self) => {
      const moderated = moderatedByKey.get(self.rowKey);
      const selfMetrics = self.performance
        ? periodMetricsFromPerformance(self.performance, period, self.weight, {
            measure: self.measure,
            annualTarget: self.targetOutput
          })
        : null;
      const moderatedMetrics = moderated?.performance
        ? periodMetricsFromPerformance(moderated.performance, period, moderated.weight, {
            measure: moderated.measure,
            annualTarget: moderated.targetOutput
          })
        : null;
      const selfWeighted = selfMetrics?.weighted ?? 0;
      const moderatedWeighted = moderatedMetrics?.weighted ?? 0;
      return {
        key: self.rowKey,
        no: self.no,
        title: self.kpiTitle,
        perspective: self.perspective,
        selfWeighted,
        moderatedWeighted,
        delta: moderatedWeighted - selfWeighted
      };
    })
    .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta))
    .slice(0, 8);
}

function ScoreCard({
  title,
  value,
  caption,
  tone
}: {
  title: string;
  value: string;
  caption: string;
  tone: string;
}) {
  return (
    <div className={`rounded-xl border p-4 shadow-sm ${tone}`}>
      <p className="text-xs font-semibold uppercase tracking-wide opacity-80">{title}</p>
      <p className="mt-2 text-3xl font-semibold tabular-nums">{value}</p>
      <p className="mt-1 text-sm opacity-80">{caption}</p>
    </div>
  );
}

export default function OverallCorporatePerformancePage() {
  const [me, setMe] = useState<Me | null>(null);
  const [fiscalYears, setFiscalYears] = useState<FiscalYear[]>([]);
  const [fiscalYearId, setFiscalYearId] = useState("");
  const [period, setPeriod] = useState<IndividualPerformancePeriod>("halfYear");
  const [selfGrid, setSelfGrid] = useState<ScorecardGridResponse | null>(null);
  const [moderatedGrid, setModeratedGrid] = useState<ScorecardGridResponse | null>(null);
  const [signature, setSignature] = useState<CorporateCardSignatureRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fiscalYearLabel = fiscalYears.find((fy) => fy.id === fiscalYearId)
    ? `FY ${fiscalYears.find((fy) => fy.id === fiscalYearId)!.year}`
    : "";
  const elevated = me ? roleHasAtLeast(me.role, "Manager") : false;
  const periodLabel = OVERALL_PERIOD_TABS.find((tab) => tab.key === period)?.label ?? period;

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const user = await apiJson<Me>("/api/auth/me");
      setMe(user);
      const fyRows = await apiJson<FiscalYear[]>(
        `/api/ref/fiscal-years${roleHasAtLeast(user.role, "Manager") ? "?all=1" : ""}`
      );
      setFiscalYears(fyRows);
      setFiscalYearId((prev) => prev || fyRows.find((row) => row.isActive)?.id || fyRows[0]?.id || "");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load page");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadPerformance = useCallback(async () => {
    if (!fiscalYearId) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ level: "corporate", fiscalYearId });
      const selfParams = new URLSearchParams(params);
      selfParams.set("performanceSignal", "self");
      const moderatedParams = new URLSearchParams(params);
      moderatedParams.set("performanceSignal", "moderated");
      const [self, moderated] = await Promise.all([
        apiJson<ScorecardGridResponse>(`/api/scorecards/grid?${selfParams.toString()}`),
        apiJson<ScorecardGridResponse>(`/api/scorecards/grid?${moderatedParams.toString()}`)
      ]);
      setSelfGrid(self);
      setModeratedGrid(moderated);
      if (elevated) {
        const sig = await apiJson<CorporateCardSignatureRecord | null>(
          `/api/corporate-card-signatures?fiscalYearId=${encodeURIComponent(fiscalYearId)}&reviewPhase=YearEnd`
        );
        setSignature(sig);
      } else {
        setSignature(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load corporate performance");
      setSelfGrid(null);
      setModeratedGrid(null);
      setSignature(null);
    } finally {
      setLoading(false);
    }
  }, [elevated, fiscalYearId]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  useEffect(() => {
    void loadPerformance();
  }, [loadPerformance]);

  const selfRows = useMemo(() => parentRows(selfGrid), [selfGrid]);
  const moderatedRows = useMemo(() => parentRows(moderatedGrid), [moderatedGrid]);
  const selfSummary = useMemo(() => summarizeRows(selfRows, period), [period, selfRows]);
  const moderatedSummary = useMemo(() => summarizeRows(moderatedRows, period), [moderatedRows, period]);
  const selfOverall = useMemo(() => overall(selfSummary), [selfSummary]);
  const moderatedOverall = useMemo(() => overall(moderatedSummary), [moderatedSummary]);
  const varianceRows = useMemo(() => topVariances(selfRows, moderatedRows, period), [moderatedRows, period, selfRows]);
  const signatureStatus = signature?.status ?? "PendingEmployee";

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-cyan-800">Check phase</p>
            <h1 className="mt-1 text-2xl font-semibold text-slate-900">Overall Corporate Performance</h1>
            <p className="mt-2 max-w-3xl text-sm text-slate-600">
              Compare corporate self-assessment and moderated performance across Q1, Q2, half-year, Q3, Q4,
              year-end average, and full M1-M12 cumulative results.
            </p>
          </div>
          <Link
            href="/corporate-scorecard/performance"
            className="rounded-lg border border-cyan-300 bg-cyan-50 px-3 py-2 text-sm font-medium text-cyan-900 hover:bg-cyan-100"
          >
            Open detailed corporate scorecard
          </Link>
        </div>
        <div className="mt-4 flex flex-wrap items-end gap-4">
          <label className="block text-sm">
            <span className="font-medium text-slate-700">Fiscal year</span>
            <select
              className="mt-1 block min-w-[8rem] rounded-md border-2 border-slate-300 bg-white px-3 py-2 text-sm"
              value={fiscalYearId}
              onChange={(event) => setFiscalYearId(event.target.value)}
              disabled={loading}
            >
              {fiscalYears.map((fy) => (
                <option key={fy.id} value={fy.id}>
                  FY {fy.year}
                  {fy.isActive ? " (active)" : ""}
                </option>
              ))}
            </select>
          </label>
          <p className="text-sm text-slate-600">
            {period === "cumulative"
              ? "Year-end is a simple average of Q1-Q4 performance and does not calculate a new KRI."
              : period === "all"
                ? "Cumulative M1-M12 shows the full twelve-month roll-up."
                : "Quarter and half-year views use the existing pro-rata performance rules."}
          </p>
        </div>
        {error ? <p className="mt-3 text-sm text-rose-700">{error}</p> : null}
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <IndividualPerformancePeriodTabs
          tabs={OVERALL_PERIOD_TABS}
          active={period}
          onChange={setPeriod}
          accent="cyan"
          idPrefix="overall-corporate-period"
        />
      </section>

      <section className="rounded-xl border border-amber-200 bg-amber-50/40 p-4 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold text-slate-900">Moderated approval status</p>
            <p className="mt-1 text-xs text-slate-600">
              Year-end moderated corporate scorecard approval for {fiscalYearLabel || "the selected fiscal year"}.
            </p>
          </div>
          <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${signatureStatusTone[signatureStatus]}`}>
            {signatureStatusLabel[signatureStatus]}
          </span>
        </div>
        <div className="mt-3">
          <ApprovalWorkflowSteps status={signatureStatus} />
        </div>
      </section>

      {loading ? <p className="text-sm text-slate-600">Loading overall performance...</p> : null}

      {!loading && selfGrid && moderatedGrid ? (
        <>
          <section className="grid gap-4 md:grid-cols-3">
            <ScoreCard
              title="Self assessment"
              value={fmt(selfOverall.weighted)}
              caption={`${periodLabel} weighted score`}
              tone="border-slate-200 bg-white text-slate-900"
            />
            <ScoreCard
              title="Moderated"
              value={fmt(moderatedOverall.weighted)}
              caption={`${periodLabel} official moderated score`}
              tone="border-amber-200 bg-amber-50 text-amber-950"
            />
            <ScoreCard
              title="Moderated - self"
              value={fmt(moderatedOverall.weighted - selfOverall.weighted)}
              caption="Positive means moderation increased the score"
              tone={
                moderatedOverall.weighted - selfOverall.weighted >= 0
                  ? "border-emerald-200 bg-emerald-50 text-emerald-950"
                  : "border-rose-200 bg-rose-50 text-rose-950"
              }
            />
          </section>

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
              <h2 className="text-lg font-semibold text-slate-900">Quadrant comparison</h2>
              <p className="mt-1 text-sm text-slate-600">
                Self-assessment and moderated weighted scores by balanced-scorecard quadrant for {periodLabel}.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-[840px] w-full text-left text-sm">
                <thead className="bg-white text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Quadrant</th>
                    <th className="px-4 py-3 text-right">Weight</th>
                    <th className="px-4 py-3 text-right">Self</th>
                    <th className="px-4 py-3 text-right">Moderated</th>
                    <th className="px-4 py-3 text-right">Difference</th>
                  </tr>
                </thead>
                <tbody>
                  {BSC_PERSPECTIVE_ORDER.map((perspective) => {
                    const self = selfSummary[perspective];
                    const moderated = moderatedSummary[perspective];
                    const diff = moderated.weighted - self.weighted;
                    return (
                      <tr key={perspective} className="border-t border-slate-100">
                        <td className="px-4 py-3">
                          <span className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${PERSPECTIVE_TONES[perspective]}`}>
                            {BSC_PERSPECTIVE_LABELS[perspective]}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">{fmt(moderated.weight || self.weight, 1)}%</td>
                        <td className="px-4 py-3 text-right tabular-nums">{fmt(self.weighted)}</td>
                        <td className="px-4 py-3 text-right tabular-nums font-semibold text-slate-900">{fmt(moderated.weighted)}</td>
                        <td className={`px-4 py-3 text-right tabular-nums ${diff >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
                          {fmt(diff)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
              <h2 className="text-lg font-semibold text-slate-900">Largest moderation movements</h2>
              <p className="mt-1 text-sm text-slate-600">
                KPI lines with the largest absolute difference between moderated and self-assessment weighted scores.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="min-w-[920px] w-full text-left text-sm">
                <thead className="bg-white text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-4 py-3">No.</th>
                    <th className="px-4 py-3">KPI line</th>
                    <th className="px-4 py-3">Quadrant</th>
                    <th className="px-4 py-3 text-right">Self</th>
                    <th className="px-4 py-3 text-right">Moderated</th>
                    <th className="px-4 py-3 text-right">Difference</th>
                  </tr>
                </thead>
                <tbody>
                  {varianceRows.map((row) => (
                    <tr key={row.key} className="border-t border-slate-100">
                      <td className="px-4 py-3 tabular-nums">{row.no}</td>
                      <td className="px-4 py-3 font-medium text-slate-900">{row.title}</td>
                      <td className="px-4 py-3 text-xs text-slate-600">{BSC_PERSPECTIVE_SHORT_LABELS[row.perspective]}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{fmt(row.selfWeighted)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{fmt(row.moderatedWeighted)}</td>
                      <td className={`px-4 py-3 text-right tabular-nums ${row.delta >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
                        {fmt(row.delta)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </>
      ) : null}
    </div>
  );
}
