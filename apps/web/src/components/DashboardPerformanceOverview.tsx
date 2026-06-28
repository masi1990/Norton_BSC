"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { apiJson } from "@/lib/api";
import { achievementPercentClass, kriBandClass, kriStatusClass } from "@/lib/kri";
import { StatusBadge } from "@/components/StatusBadge";
import { ListPanel } from "@/components/ListPanel";

type Perspective = "Financial" | "Customer" | "InternalProcess" | "LearningAndGrowth";

type PerformanceDashboardResponse = {
  filters: { fiscalYearId: string; departmentId?: string };
  fiscalYear: { id: string; year: number; isActive: boolean };
  filterOptions: {
    fiscalYears: Array<{ id: string; year: number; isActive?: boolean }>;
    departments: Array<{ id: string; name: string }>;
  };
  summary: {
    totalScorecards: number;
    submittedPlus: number;
    submissionRate: number;
    moderatedScorecards: number;
    moderatedCoverage: number;
    approvedPlus: number;
    averageWeighted: number;
    averageAchieve: number;
    kriCounts: { OK: number; ADDRESS: number };
    riskCounts: { Green: number; Yellow: number; Red: number };
    managerQueueCount: number;
    moderationQueueCount: number;
  };
  pdca: {
    index: number;
    phases: {
      plan: { score: number; corporateKpis: number; departmentCascades: number; individualAssignments: number };
      do: { score: number; withMonthlyActivity: number; withEvidence: number; total: number };
      check: { score: number; submittedPlus: number; moderated: number; approvedPlus: number; total: number };
      act: { score: number; addressLines: number; withCorrectiveAction: number };
    };
  };
  perspectiveBreakdown: Array<{
    perspective: Perspective;
    lines: number;
    totalWeight: number;
    cumulativeWeighted: number;
    averageAchieve: number;
    averageModeratedWeighted: number;
    okCount: number;
    addressCount: number;
  }>;
  quarterTrend: Array<{
    quarter: string;
    averageAchieve: number;
    averageWeighted: number;
    okCount: number;
    addressCount: number;
  }>;
  statusFunnel: Record<string, number>;
  departments: Array<{
    department: string;
    scorecards: number;
    moderated: number;
    moderatedCoverage: number;
    averageWeighted: number;
    averageAchieve: number;
    okCount: number;
  }>;
  atRisk: Array<{
    scorecardId: string;
    userName: string;
    department: string;
    kpiTitle: string;
    perspective: Perspective;
    cumulativeAchieve: number;
    cumulativeWeighted: number;
    status: string;
    hasCorrectiveAction: boolean;
  }>;
  varianceHighlights: Array<{
    scorecardId: string;
    userName: string;
    department: string;
    targetOutput: number;
    actualCumulative: number;
    variancePercent: number;
    cumulativeAchieve: number;
  }>;
  queues: {
    manager: {
      count: number;
      items: Array<{
        scorecardId: string;
        userName: string;
        department: string;
        kpiTitle: string;
        cumulativeAchieve: number;
        status: string;
      }>;
    };
    moderation: {
      count: number;
      items: Array<{
        scorecardId: string;
        userName: string;
        kpiTitle: string;
        cumulativeAchieve: number;
        status: string;
        kriBand: string;
      }>;
    };
  };
  multiYearTrend: Array<{
    fiscalYearId: string;
    year: number;
    scorecards: number;
    moderatedScorecards: number;
    moderatedCoverage: number;
    averageWeighted: number;
    averageAchieve: number;
    okCount: number;
  }>;
};

type Me = { id: string; email: string; name: string; role: string };

const PERSPECTIVE_ORDER: readonly Perspective[] = [
  "Financial",
  "Customer",
  "InternalProcess",
  "LearningAndGrowth"
];

const PERSP_LABEL: Record<Perspective, string> = {
  Financial: "Financial",
  Customer: "Customer",
  InternalProcess: "Internal process",
  LearningAndGrowth: "Learning & growth"
};

const PERSPECTIVE_STYLES: Record<
  Perspective,
  { surface: string; header: string; border: string; pillText: string; swatch: string }
> = {
  Financial: {
    surface: "bg-sky-50",
    header: "bg-sky-100",
    border: "border-sky-200",
    pillText: "text-sky-900",
    swatch: "bg-sky-400"
  },
  Customer: {
    surface: "bg-emerald-50",
    header: "bg-emerald-100",
    border: "border-emerald-200",
    pillText: "text-emerald-900",
    swatch: "bg-emerald-400"
  },
  InternalProcess: {
    surface: "bg-amber-50",
    header: "bg-amber-100",
    border: "border-amber-200",
    pillText: "text-amber-900",
    swatch: "bg-amber-400"
  },
  LearningAndGrowth: {
    surface: "bg-violet-50",
    header: "bg-violet-100",
    border: "border-violet-200",
    pillText: "text-violet-900",
    swatch: "bg-violet-400"
  }
};

const PDCA_PHASES = [
  {
    key: "plan" as const,
    label: "Plan",
    tone: "border-indigo-200 bg-indigo-50 text-indigo-950",
    bar: "bg-indigo-500",
    hint: "KPI cascade from corporate to individuals"
  },
  {
    key: "do" as const,
    label: "Do",
    tone: "border-cyan-200 bg-cyan-50 text-cyan-950",
    bar: "bg-cyan-500",
    hint: "Monthly updates and evidence capture"
  },
  {
    key: "check" as const,
    label: "Check",
    tone: "border-amber-200 bg-amber-50 text-amber-950",
    bar: "bg-amber-500",
    hint: "Submission, moderation, and approval"
  },
  {
    key: "act" as const,
    label: "Act",
    tone: "border-emerald-200 bg-emerald-50 text-emerald-950",
    bar: "bg-emerald-500",
    hint: "Corrective actions on at-risk lines"
  }
];

const STATUS_ORDER = ["Draft", "Submitted", "Moderated", "Approved"] as const;

const fmt = (value: number, digits = 1) => (Number.isFinite(value) ? value.toFixed(digits) : "—");

export function DashboardPerformanceOverview() {
  const [data, setData] = useState<PerformanceDashboardResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [selectedFiscalYearId, setSelectedFiscalYearId] = useState("");
  const [selectedDepartmentId, setSelectedDepartmentId] = useState("");

  useEffect(() => {
    apiJson<Me>("/api/auth/me").then(setMe).catch(() => setMe(null));
  }, []);

  useEffect(() => {
    const params = new URLSearchParams();
    if (selectedFiscalYearId) params.set("fiscalYearId", selectedFiscalYearId);
    if (selectedDepartmentId) params.set("departmentId", selectedDepartmentId);
    const suffix = params.toString();

    apiJson<PerformanceDashboardResponse>(`/api/reports/performance-dashboard${suffix ? `?${suffix}` : ""}`)
      .then((response) => {
        setData(response);
        setErr(null);
        if (!selectedFiscalYearId && response.fiscalYear.id) {
          setSelectedFiscalYearId(response.fiscalYear.id);
        }
      })
      .catch((e: Error) => setErr(e.message));
  }, [selectedFiscalYearId, selectedDepartmentId]);

  const maxQuarterAchieve = useMemo(
    () => Math.max(...(data?.quarterTrend.map((q) => q.averageAchieve) ?? [100]), 100),
    [data?.quarterTrend]
  );

  const maxDeptWeighted = useMemo(
    () => Math.max(...(data?.departments.map((d) => d.averageWeighted) ?? [1]), 1),
    [data?.departments]
  );

  const exportCsv = () => {
    if (!data) return;
    const lines: string[] = [];
    const push = (row: Array<string | number>) => {
      lines.push(row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(","));
    };

    const fyLabel =
      data.filterOptions.fiscalYears.find((fy) => fy.id === selectedFiscalYearId)?.year?.toString() ??
      String(data.fiscalYear.year);
    const deptLabel =
      data.filterOptions.departments.find((d) => d.id === selectedDepartmentId)?.name ?? "All";

    push(["Metadata", "Exported by", me ? `${me.name} <${me.email}>` : "Unknown"]);
    push(["Metadata", "Fiscal year", fyLabel]);
    push(["Metadata", "Department", deptLabel]);
    push(["Metadata", "Exported at", new Date().toISOString()]);
    push(["", ""]);

    push(["Summary", "Total scorecard lines", data.summary.totalScorecards]);
    push(["Summary", "Submission rate (%)", data.summary.submissionRate.toFixed(2)]);
    push(["Summary", "Moderation coverage (%)", data.summary.moderatedCoverage.toFixed(2)]);
    push(["Summary", "Avg cumulative weighted", data.summary.averageWeighted.toFixed(2)]);
    push(["Summary", "Avg cumulative achieve (%)", data.summary.averageAchieve.toFixed(2)]);
    push(["Summary", "KRI OK", data.summary.kriCounts.OK]);
    push(["Summary", "KRI ADDRESS", data.summary.kriCounts.ADDRESS]);
    push(["PDCA", "Completion index (%)", data.pdca.index.toFixed(2)]);

    push(["", ""]);
    push(["Perspective", "Lines", "Avg achieve", "Cumulative weighted", "OK", "ADDRESS"]);
    data.perspectiveBreakdown.forEach((row) => {
      push([
        PERSP_LABEL[row.perspective],
        row.lines,
        row.averageAchieve.toFixed(2),
        row.cumulativeWeighted.toFixed(2),
        row.okCount,
        row.addressCount
      ]);
    });

    push(["", ""]);
    push(["Department", "Lines", "Avg weighted", "Avg achieve", "Moderation %"]);
    data.departments.forEach((row) => {
      push([
        row.department,
        row.scorecards,
        row.averageWeighted.toFixed(2),
        row.averageAchieve.toFixed(2),
        row.moderatedCoverage.toFixed(2)
      ]);
    });

    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", `performance-dashboard-fy${fyLabel}-${new Date().toISOString().replace(/[:.]/g, "-")}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  if (err) {
    return (
      <p className="text-rose-700">
        {err}{" "}
        <Link className="underline" href="/login">
          Sign in
        </Link>{" "}
        (Manager+).
      </p>
    );
  }

  if (!data) {
    return <p className="text-slate-600">Loading performance dashboard…</p>;
  }

  const totalStatus = STATUS_ORDER.reduce((sum, status) => sum + (data.statusFunnel[status] ?? 0), 0);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-amber-900">
            PDCA · Check
          </div>
          <h2 className="text-xl font-semibold text-slate-900">Performance dashboard</h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Live portfolio view for FY {data.fiscalYear.year} — achievement, moderation health, PDCA completion, and
            operational queues after the full Plan–Do–Check–Act cycle.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href="/manager"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          >
            Manager workspace
          </Link>
          <Link
            href="/moderation"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          >
            Moderation
          </Link>
          <Link
            href="/executive"
            className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          >
            Executive decisions
          </Link>
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-end gap-3">
          <div className="min-w-[180px] flex-1">
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
              Fiscal year
            </label>
            <select
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              value={selectedFiscalYearId}
              onChange={(e) => setSelectedFiscalYearId(e.target.value)}
            >
              {data.filterOptions.fiscalYears.map((fy) => (
                <option key={fy.id} value={fy.id}>
                  FY {fy.year}
                  {fy.isActive ? " (active)" : ""}
                </option>
              ))}
            </select>
          </div>
          <div className="min-w-[220px] flex-1">
            <label className="mb-1 block text-xs font-medium uppercase tracking-wide text-slate-500">
              Department
            </label>
            <select
              className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
              value={selectedDepartmentId}
              onChange={(e) => setSelectedDepartmentId(e.target.value)}
            >
              <option value="">All departments</option>
              {data.filterOptions.departments.map((dept) => (
                <option key={dept.id} value={dept.id}>
                  {dept.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            onClick={() => setSelectedDepartmentId("")}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
          >
            Clear department
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
          >
            Export CSV
          </button>
        </div>
      </section>

      <section>
        <h3 className="mb-3 text-lg font-semibold text-slate-900">Balanced scorecard perspectives</h3>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {PERSPECTIVE_ORDER.map((perspective) => {
            const row =
              data.perspectiveBreakdown.find((item) => item.perspective === perspective) ?? {
                perspective,
                lines: 0,
                totalWeight: 0,
                cumulativeWeighted: 0,
                averageAchieve: 0,
                averageModeratedWeighted: 0,
                okCount: 0,
                addressCount: 0
              };
            const styles = PERSPECTIVE_STYLES[perspective];
            return (
              <article
                key={perspective}
                className={`rounded-xl border p-4 shadow-sm ${styles.surface} ${styles.border}`}
              >
                <div className="flex items-center gap-2">
                  <span className={`h-2.5 w-2.5 rounded-full ${styles.swatch}`} />
                  <h4 className={`font-semibold ${styles.pillText}`}>{PERSP_LABEL[perspective]}</h4>
                </div>
                <p className="mt-3 text-2xl font-bold tabular-nums">{fmt(row.cumulativeWeighted, 2)}</p>
                <p className="text-xs text-slate-600">Cumulative weighted score</p>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <dt className="text-slate-500">Lines</dt>
                    <dd className="font-medium tabular-nums">{row.lines}</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Weight</dt>
                    <dd className="font-medium tabular-nums">{fmt(row.totalWeight, 1)}%</dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">Avg achieve</dt>
                    <dd className={`font-medium tabular-nums ${achievementPercentClass(row.averageAchieve)}`}>
                      {fmt(row.averageAchieve)}%
                    </dd>
                  </div>
                  <div>
                    <dt className="text-slate-500">KRI</dt>
                    <dd className="font-medium tabular-nums">
                      {row.okCount} OK / {row.addressCount} ADDR
                    </dd>
                  </div>
                </dl>
              </article>
            );
          })}
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="text-lg font-semibold text-slate-900">Status funnel</h3>
        <p className="mt-1 text-sm text-slate-600">Scorecard lifecycle distribution for the selected filters.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {STATUS_ORDER.map((status) => {
            const count = data.statusFunnel[status] ?? 0;
            const pct = totalStatus === 0 ? 0 : (count / totalStatus) * 100;
            return (
              <div key={status} className="rounded-lg border border-slate-100 bg-slate-50/80 p-3">
                <div className="mb-2 flex items-center justify-between text-sm">
                  <StatusBadge status={status} />
                  <span className="tabular-nums text-slate-600">
                    {count} ({fmt(pct, 0)}%)
                  </span>
                </div>
                <div className="h-2 rounded-full bg-slate-200">
                  <div className="h-2 rounded-full bg-slate-700" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold text-slate-900">PDCA completion index</h3>
            <p className="mt-1 text-sm text-slate-600">
              Composite health across Plan, Do, Check, and Act for the selected period.
            </p>
          </div>
          <div className="text-right">
            <p className="text-4xl font-bold tabular-nums text-slate-900">{fmt(data.pdca.index, 0)}%</p>
            <p className="text-xs text-slate-500">Overall cycle completion</p>
          </div>
        </div>
        <div className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {PDCA_PHASES.map((phase) => {
            const { plan, do: doPhase, check, act } = data.pdca.phases;
            const score =
              phase.key === "plan"
                ? plan.score
                : phase.key === "do"
                  ? doPhase.score
                  : phase.key === "check"
                    ? check.score
                    : act.score;
            return (
              <article key={phase.key} className={`rounded-xl border p-4 ${phase.tone}`}>
                <div className="flex items-center justify-between">
                  <h4 className="font-semibold">{phase.label}</h4>
                  <span className="text-2xl font-bold tabular-nums">{fmt(score, 0)}%</span>
                </div>
                <p className="mt-1 text-xs opacity-80">{phase.hint}</p>
                <div className="mt-3 h-2 rounded-full bg-white/60">
                  <div
                    className={`h-2 rounded-full ${phase.bar}`}
                    style={{ width: `${Math.min(100, score)}%` }}
                  />
                </div>
                <dl className="mt-3 space-y-1 text-xs">
                  {phase.key === "plan" ? (
                    <>
                      <div className="flex justify-between">
                        <dt>Corporate KPIs</dt>
                        <dd className="font-medium tabular-nums">{plan.corporateKpis}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt>Individual assignments</dt>
                        <dd className="font-medium tabular-nums">{plan.individualAssignments}</dd>
                      </div>
                    </>
                  ) : null}
                  {phase.key === "do" ? (
                    <>
                      <div className="flex justify-between">
                        <dt>With monthly activity</dt>
                        <dd className="font-medium tabular-nums">
                          {doPhase.withMonthlyActivity}/{doPhase.total}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt>With evidence</dt>
                        <dd className="font-medium tabular-nums">
                          {doPhase.withEvidence}/{doPhase.total}
                        </dd>
                      </div>
                    </>
                  ) : null}
                  {phase.key === "check" ? (
                    <>
                      <div className="flex justify-between">
                        <dt>Submitted+</dt>
                        <dd className="font-medium tabular-nums">
                          {check.submittedPlus}/{check.total}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt>Moderated / approved</dt>
                        <dd className="font-medium tabular-nums">
                          {check.moderated} / {check.approvedPlus}
                        </dd>
                      </div>
                    </>
                  ) : null}
                  {phase.key === "act" ? (
                    <>
                      <div className="flex justify-between">
                        <dt>At-risk lines</dt>
                        <dd className="font-medium tabular-nums">{act.addressLines}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt>With corrective action</dt>
                        <dd className="font-medium tabular-nums">{act.withCorrectiveAction}</dd>
                      </div>
                    </>
                  ) : null}
                </dl>
              </article>
            );
          })}
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Scorecard lines</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums">{data.summary.totalScorecards}</p>
          <p className="mt-1 text-xs text-slate-500">Active individual KPI lines</p>
        </article>
        <article className="rounded-xl border border-cyan-200 bg-cyan-50 p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Submission rate</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums">{fmt(data.summary.submissionRate)}%</p>
          <p className="mt-1 text-xs text-slate-500">
            {data.summary.submittedPlus} submitted or beyond
          </p>
        </article>
        <article className="rounded-xl border border-amber-200 bg-amber-50 p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Moderation coverage</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums">{fmt(data.summary.moderatedCoverage)}%</p>
          <p className="mt-1 text-xs text-slate-500">
            {data.summary.moderatedScorecards} moderated / approved
          </p>
        </article>
        <article className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Avg cumulative weighted</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums">{fmt(data.summary.averageWeighted, 2)}</p>
          <p className="mt-1 text-xs text-slate-500">
            Avg achieve {fmt(data.summary.averageAchieve)}% (official moderated roll-up)
          </p>
        </article>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">KRI status</p>
          <div className="mt-3 flex gap-4">
            <div>
              <p className="text-2xl font-semibold tabular-nums text-emerald-700">{data.summary.kriCounts.OK}</p>
              <span className={`mt-1 inline-block rounded px-2 py-0.5 text-xs font-medium ${kriStatusClass("OK")}`}>
                OK
              </span>
            </div>
            <div>
              <p className="text-2xl font-semibold tabular-nums text-rose-700">{data.summary.kriCounts.ADDRESS}</p>
              <span
                className={`mt-1 inline-block rounded px-2 py-0.5 text-xs font-medium ${kriStatusClass("ADDRESS")}`}
              >
                ADDRESS
              </span>
            </div>
          </div>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Manager queue</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums">{data.summary.managerQueueCount}</p>
          <Link href="/manager" className="mt-1 inline-block text-xs font-medium text-sky-700 hover:underline">
            Review submitted scorecards →
          </Link>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Moderation queue</p>
          <p className="mt-2 text-3xl font-semibold tabular-nums">{data.summary.moderationQueueCount}</p>
          <Link href="/moderation" className="mt-1 inline-block text-xs font-medium text-sky-700 hover:underline">
            Calibrate and approve →
          </Link>
        </article>
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Risk bands (moderated)</p>
          <div className="mt-2 flex flex-wrap gap-2 text-sm">
            <span className={`rounded px-2 py-1 font-medium ${kriBandClass("Green")}`}>
              Green {data.summary.riskCounts.Green}
            </span>
            <span className={`rounded px-2 py-1 font-medium ${kriBandClass("Red")}`}>
              Red {data.summary.riskCounts.Red}
            </span>
          </div>
        </article>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <h3 className="text-lg font-semibold text-slate-900">Quarterly achievement trend</h3>
        <p className="mt-1 text-sm text-slate-600">
          Average cumulative achievement % by quarter for FY {data.fiscalYear.year}.
        </p>
        <div className="mt-4 flex h-48 items-end gap-3 rounded-lg border border-slate-100 bg-slate-50 p-4">
          {data.quarterTrend.map((quarter) => (
            <div key={quarter.quarter} className="flex flex-1 flex-col items-center gap-2">
              <div className="flex w-full flex-1 items-end">
                <div
                  className="w-full rounded-t bg-slate-800"
                  style={{ height: `${(quarter.averageAchieve / maxQuarterAchieve) * 100}%`, minHeight: "4px" }}
                  title={`${quarter.quarter}: ${fmt(quarter.averageAchieve)}%`}
                />
              </div>
              <span className="text-xs font-medium text-slate-700">{quarter.quarter}</span>
              <span className={`text-xs tabular-nums ${achievementPercentClass(quarter.averageAchieve)}`}>
                {fmt(quarter.averageAchieve)}%
              </span>
            </div>
          ))}
        </div>
        <table className="mt-4 w-full text-left text-sm">
          <thead className="text-slate-500">
            <tr>
              <th className="pb-2 font-medium">Quarter</th>
              <th className="pb-2 font-medium">Avg achieve</th>
              <th className="pb-2 font-medium">Avg weighted</th>
              <th className="pb-2 font-medium">OK / ADDRESS</th>
            </tr>
          </thead>
          <tbody>
            {data.quarterTrend.map((quarter) => (
              <tr key={quarter.quarter} className="border-t border-slate-100">
                <td className="py-2 font-medium">{quarter.quarter}</td>
                <td className={`py-2 tabular-nums ${achievementPercentClass(quarter.averageAchieve)}`}>
                  {fmt(quarter.averageAchieve)}%
                </td>
                <td className="py-2 tabular-nums">{fmt(quarter.averageWeighted, 2)}</td>
                <td className="py-2 tabular-nums">
                  {quarter.okCount} / {quarter.addressCount}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-lg font-semibold text-slate-900">Department performance</h3>
          <p className="mt-1 text-sm text-slate-600">Ranked by average cumulative weighted score.</p>
          <div className="mt-4">
            <ListPanel
              items={data.departments}
              accent="check"
              searchPlaceholder="Search department…"
              filterItem={(dept, q) => dept.department.toLowerCase().includes(q)}
              getItemKey={(dept) => dept.department}
              emptyMessage="No department data for selected filters."
              renderItem={(dept) => (
                <div>
                  <div className="mb-1 flex items-center justify-between text-sm">
                    <span className="font-medium text-slate-800">{dept.department}</span>
                    <span className="tabular-nums text-slate-600">
                      {fmt(dept.averageWeighted, 2)} wt · {fmt(dept.averageAchieve)}% ach
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100">
                    <div
                      className="h-2 rounded-full bg-indigo-500"
                      style={{ width: `${(dept.averageWeighted / maxDeptWeighted) * 100}%` }}
                    />
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {dept.scorecards} lines · {dept.okCount} OK · {fmt(dept.moderatedCoverage, 0)}% moderated
                  </p>
                </div>
              )}
            />
          </div>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-lg font-semibold text-slate-900">Multi-year trend</h3>
          <p className="mt-1 text-sm text-slate-600">Moderation coverage and achievement across fiscal years.</p>
          <div className="mt-3">
            <ListPanel
              items={data.multiYearTrend}
              accent="check"
              searchPlaceholder="Search fiscal year…"
              filterItem={(row, q) => String(row.year).includes(q)}
              getItemKey={(row) => row.fiscalYearId}
              emptyMessage="No multi-year trend data."
              renderItem={(row) => (
                <div
                  className={`grid gap-2 rounded-lg border px-3 py-2 text-sm sm:grid-cols-5 sm:items-center ${
                    row.fiscalYearId === data.fiscalYear.id
                      ? "border-amber-200 bg-amber-50/60"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <span className="font-medium text-slate-900">
                    {row.year}
                    {row.fiscalYearId === data.fiscalYear.id ? (
                      <span className="ml-2 text-xs text-amber-700">selected</span>
                    ) : null}
                  </span>
                  <span className="tabular-nums text-slate-700">{row.scorecards} lines</span>
                  <span className="tabular-nums text-slate-700">{fmt(row.moderatedCoverage)}% coverage</span>
                  <span className="tabular-nums text-slate-700">{fmt(row.averageWeighted, 2)} avg wt</span>
                  <span className="tabular-nums text-slate-700">{row.okCount} OK</span>
                </div>
              )}
            />
          </div>
        </article>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-lg font-semibold text-slate-900">Manager queue</h3>
            <Link href="/manager" className="text-sm font-medium text-sky-700 hover:underline">
              Open workspace
            </Link>
          </div>
          <div className="mt-3">
            <ListPanel
              items={data.queues.manager.items}
              accent="check"
              searchPlaceholder="Search employee, KPI, or department…"
              filterItem={(item, q) =>
                item.userName.toLowerCase().includes(q) ||
                item.kpiTitle.toLowerCase().includes(q) ||
                item.department.toLowerCase().includes(q)
              }
              getItemKey={(item) => item.scorecardId}
              emptyMessage="No submitted scorecards awaiting manager review."
              renderItem={(item) => (
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 py-3 text-sm last:border-0">
                  <div>
                    <p className="font-medium text-slate-900">{item.userName}</p>
                    <p className="text-slate-600">{item.kpiTitle}</p>
                    <p className="text-xs text-slate-500">{item.department}</p>
                  </div>
                  <span className={`shrink-0 tabular-nums ${achievementPercentClass(item.cumulativeAchieve)}`}>
                    {fmt(item.cumulativeAchieve)}%
                  </span>
                </div>
              )}
            />
          </div>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-lg font-semibold text-slate-900">Moderation queue</h3>
            <Link href="/moderation" className="text-sm font-medium text-sky-700 hover:underline">
              Open moderation
            </Link>
          </div>
          <div className="mt-3">
            <ListPanel
              items={data.queues.moderation.items}
              accent="check"
              searchPlaceholder="Search employee or KPI…"
              filterItem={(item, q) =>
                item.userName.toLowerCase().includes(q) || item.kpiTitle.toLowerCase().includes(q)
              }
              getItemKey={(item) => item.scorecardId}
              emptyMessage="No items awaiting moderation calibration."
              renderItem={(item) => (
                <div className="flex items-start justify-between gap-3 border-b border-slate-100 py-3 text-sm last:border-0">
                  <div>
                    <p className="font-medium text-slate-900">{item.userName}</p>
                    <p className="text-slate-600">{item.kpiTitle}</p>
                    <StatusBadge status={item.status} />
                  </div>
                  <div className="shrink-0 text-right">
                    <span className={`tabular-nums ${achievementPercentClass(item.cumulativeAchieve)}`}>
                      {fmt(item.cumulativeAchieve)}%
                    </span>
                    <p className="mt-1">
                      <span
                        className={`rounded px-1.5 py-0.5 text-xs font-medium ${kriBandClass(item.kriBand as "Green" | "Yellow" | "Red")}`}
                      >
                        {item.kriBand}
                      </span>
                    </p>
                  </div>
                </div>
              )}
            />
          </div>
        </article>
      </section>

      <section className="grid gap-4 xl:grid-cols-2">
        <article className="rounded-xl border border-rose-200 bg-rose-50/40 p-4 shadow-sm">
          <h3 className="text-lg font-semibold text-slate-900">At-risk KPI lines</h3>
          <p className="mt-1 text-sm text-slate-600">
            Lines below 90% cumulative achievement — Act phase follow-up required.
          </p>
          <div className="mt-3">
            <ListPanel
              items={data.atRisk}
              accent="check"
              searchPlaceholder="Search employee, department, or KPI…"
              filterItem={(row, q) =>
                row.userName.toLowerCase().includes(q) ||
                row.department.toLowerCase().includes(q) ||
                row.kpiTitle.toLowerCase().includes(q)
              }
              getItemKey={(row) => row.scorecardId}
              emptyMessage="All lines are at or above the 90% KRI threshold."
              renderItem={(row) => (
                <div className="grid gap-2 rounded-lg border border-rose-100 bg-white px-3 py-2 text-sm sm:grid-cols-[1fr_1fr_auto_auto] sm:items-center">
                  <div>
                    <p className="font-medium text-slate-900">{row.userName}</p>
                    <p className="text-xs text-slate-500">{row.department}</p>
                  </div>
                  <p className="text-slate-700">{row.kpiTitle}</p>
                  <span className={`tabular-nums ${achievementPercentClass(row.cumulativeAchieve)}`}>
                    {fmt(row.cumulativeAchieve)}%
                  </span>
                  <span>
                    {row.hasCorrectiveAction ? (
                      <span className="rounded bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
                        Corrective action
                      </span>
                    ) : (
                      <span className="rounded bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-800">
                        Missing action
                      </span>
                    )}
                  </span>
                </div>
              )}
            />
          </div>
        </article>

        <article className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-lg font-semibold text-slate-900">Variance highlights</h3>
          <p className="mt-1 text-sm text-slate-600">Largest target vs actual gaps (&gt;10% below target).</p>
          <div className="mt-3">
            <ListPanel
              items={data.varianceHighlights}
              accent="check"
              searchPlaceholder="Search employee or department…"
              filterItem={(row, q) =>
                row.userName.toLowerCase().includes(q) || row.department.toLowerCase().includes(q)
              }
              getItemKey={(row) => row.scorecardId}
              emptyMessage="No significant variances for the selected period."
              renderItem={(row) => (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
                  <div>
                    <p className="font-medium text-slate-900">{row.userName}</p>
                    <p className="text-xs text-slate-500">{row.department}</p>
                  </div>
                  <div className="flex items-center gap-4 tabular-nums">
                    <span className="text-rose-700">{fmt(row.variancePercent)}% variance</span>
                    <span className={achievementPercentClass(row.cumulativeAchieve)}>
                      {fmt(row.cumulativeAchieve)}% achieve
                    </span>
                  </div>
                </div>
              )}
            />
          </div>
        </article>
      </section>
    </div>
  );
}
