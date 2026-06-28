"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActPerformanceDecisionsPanel, type ActPerformanceDecisionItem } from "@/components/ActPerformanceDecisionsPanel";
import { QuadrantTotalsReportPanel } from "@/components/QuadrantTotalsReportPanel";
import { apiJson } from "@/lib/api";
import { canViewQuadrantTotalsReport } from "@/lib/quadrant-totals";
import { CascadeHelpCallout } from "@/components/CascadeHelpCallout";
import { FinancialCanonicalPanel } from "@/components/FinancialCanonicalPanel";
import { StandardsProcessPanel } from "@/components/StandardsProcessPanel";
import { WorkspaceQuickLinkCard, WorkspaceTabNav } from "@/components/WorkspaceTabNav";
import { SectionJumpNav } from "@/components/SectionJumpNav";
import { tabPanelProps } from "@/lib/accessibleTabs";

type Me = { id: string; email: string; name: string; role: string };
type ExecDash = {
  totalScorecards: number;
  moderatedScorecards: number;
  moderatedCoverage: number;
  averageModeratedWeightedScore: number;
  riskCounts: { Green: number; Yellow: number; Red: number };
};
type Fy = { id: string; year: number; isActive?: boolean };

const EXECUTIVE_WORKSPACE_TABS = [
  { key: "dashboard", label: "Dashboard" },
  { key: "midyear-decisions", label: "Half-year decisions", hint: "M1–6" },
  { key: "yearend-decisions", label: "Year-end decisions" }
] as const;

type ExecutiveWorkspaceTab = (typeof EXECUTIVE_WORKSPACE_TABS)[number]["key"];

export default function ExecutivePortalPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [dash, setDash] = useState<ExecDash | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [fiscalYears, setFiscalYears] = useState<Fy[]>([]);
  const [fiscalYearId, setFiscalYearId] = useState(searchParams.get("fiscalYearId") ?? "");

  const initialStatusFilter = (() => {
    const status = searchParams.get("status");
    const allowed: ActPerformanceDecisionItem["status"][] = [
      "PendingManager",
      "ManagerSubmitted",
      "ReturnedForAmendments",
      "CeoApproved"
    ];
    return allowed.includes(status as ActPerformanceDecisionItem["status"])
      ? (status as ActPerformanceDecisionItem["status"])
      : undefined;
  })();

  const activeTab = useMemo((): ExecutiveWorkspaceTab => {
    const tab = searchParams.get("tab");
    if (tab && EXECUTIVE_WORKSPACE_TABS.some((entry) => entry.key === tab)) {
      return tab as ExecutiveWorkspaceTab;
    }
    if (initialStatusFilter) return "midyear-decisions";
    return "dashboard";
  }, [initialStatusFilter, searchParams]);

  const setActiveTab = useCallback(
    (tab: string) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set("tab", tab);
      router.replace(`/executive?${params.toString()}`, { scroll: false });
    },
    [router, searchParams]
  );

  useEffect(() => {
    apiJson<Me>("/api/auth/me")
      .then(setMe)
      .catch(() => setMe(null));
  }, []);

  useEffect(() => {
    apiJson<Fy[]>("/api/ref/fiscal-years?all=1")
      .then((rows) => {
        setFiscalYears(rows);
        setFiscalYearId((current) => {
          if (current && rows.some((row) => row.id === current)) return current;
          const active = rows.find((row) => row.isActive) ?? rows[0];
          return active?.id ?? "";
        });
      })
      .catch(() => setFiscalYears([]));
  }, []);

  useEffect(() => {
    if (!canViewQuadrantTotalsReport(me?.role)) return;
    apiJson<ExecDash>("/api/reports/executive-dashboard")
      .then((d) => {
        setErr(null);
        setDash(d);
      })
      .catch((e: Error) => setErr(e.message));
  }, [me?.role]);

  const activeFy = fiscalYears.find((fy) => fy.id === fiscalYearId);

  const jumpSections = useMemo(() => {
    if (activeTab === "dashboard") {
      return [
        { id: "exec-dashboard-stats", label: "Overview" },
        { id: "exec-quick-links", label: "Decisions" },
        { id: "exec-panels", label: "Financial & standards" }
      ];
    }
    if (activeTab === "midyear-decisions") {
      return [
        { id: "exec-midyear-decisions", label: "Decisions" },
        { id: "exec-midyear-quadrants", label: "Quadrants" }
      ];
    }
    return [
      { id: "exec-yearend-quadrants", label: "Quadrants" },
      { id: "exec-yearend-decisions", label: "Decisions" }
    ];
  }, [activeTab]);

  if (!me) {
    return <p className="text-slate-600">Loading executive view…</p>;
  }

  if (!canViewQuadrantTotalsReport(me.role)) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
        <p className="font-medium">Access restricted</p>
        <p className="text-sm">
          The Act phase — quadrant totals and performance decisions — is available to Manager and CEO roles only.{" "}
          <Link className="underline" href="/dashboard">
            Back to dashboard
          </Link>
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-emerald-900">
          Act · Manager &amp; CEO
        </div>
        <h1 className="text-2xl font-semibold text-slate-900">Executive workspace</h1>
        <p className="mt-1 max-w-3xl text-slate-600">
          {activeTab === "dashboard" ? (
            <>Organisation-wide moderated performance overview and quick access to Act-phase decisions.</>
          ) : activeTab === "midyear-decisions" ? (
            <>
              Review moderated half-year performance by quadrant, then route Reward, IDP, or PIP decisions through
              manager feedback and CEO adoption.
            </>
          ) : (
            <>
              Review cumulative year-end moderated performance and route final Reward, IDP, or PIP decisions. Adopted
              decisions are emailed to employees from the CEO.
            </>
          )}
        </p>
      </div>

      <WorkspaceTabNav
        tabs={[...EXECUTIVE_WORKSPACE_TABS]}
        active={activeTab}
        onChange={setActiveTab}
        className="mt-0"
        ariaLabel="Executive workspace sections"
        idPrefix="executive-workspace"
        showPanel={false}
      />

      <SectionJumpNav sections={jumpSections} />

      <div
        id="exec-scope-filters"
        className="scroll-mt-24 flex flex-wrap items-end gap-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
        tabIndex={-1}
      >
        <label className="block text-sm">
          <span className="font-medium text-slate-700">Fiscal year</span>
          <select
            className="mt-1 block min-w-[8rem] rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            value={fiscalYearId}
            onChange={(e) => setFiscalYearId(e.target.value)}
          >
            {fiscalYears.map((fy) => (
              <option key={fy.id} value={fy.id}>
                FY {fy.year}
                {fy.isActive ? " (active)" : ""}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div {...tabPanelProps("executive-workspace", activeTab)} className="space-y-6">
      {err ? (
        <p className="text-rose-700">
          {err}{" "}
          <Link className="underline" href="/login">
            Sign in
          </Link>
        </p>
      ) : null}

      {activeTab === "dashboard" ? (
        <>
          <CascadeHelpCallout variant="act" className="mt-0" />

          {dash ? (
            <div id="exec-dashboard-stats" className="scroll-mt-24 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" tabIndex={-1}>
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <p className="text-xs font-medium text-slate-500">Total scorecards</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">{dash.totalScorecards}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <p className="text-xs font-medium text-slate-500">Moderated</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">{dash.moderatedScorecards}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <p className="text-xs font-medium text-slate-500">Coverage %</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">{dash.moderatedCoverage.toFixed(1)}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <p className="text-xs font-medium text-slate-500">Avg moderated weighted</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums">
                  {dash.averageModeratedWeightedScore.toFixed(2)}
                </p>
              </div>
            </div>
          ) : null}

          {dash ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 shadow-sm">
                <p className="text-xs font-medium text-emerald-800">Green KRI</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-950">
                  {dash.riskCounts.Green}
                </p>
              </div>
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 shadow-sm">
                <p className="text-xs font-medium text-amber-800">Yellow KRI</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-amber-950">
                  {dash.riskCounts.Yellow}
                </p>
              </div>
              <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 shadow-sm">
                <p className="text-xs font-medium text-rose-800">Red KRI</p>
                <p className="mt-1 text-2xl font-semibold tabular-nums text-rose-950">{dash.riskCounts.Red}</p>
              </div>
            </div>
          ) : null}

          <div id="exec-quick-links" className="scroll-mt-24 grid gap-3 sm:grid-cols-2" tabIndex={-1}>
            <WorkspaceQuickLinkCard
              title="Half-year performance decisions"
              description="Manager proposes Reward, IDP, or PIP based on half-year moderated scores; CEO adopts or returns for amendments."
              onClick={() => setActiveTab("midyear-decisions")}
            />
            <WorkspaceQuickLinkCard
              title="Year-end performance decisions"
              description="Manager proposes Reward, IDP, or PIP based on cumulative moderated scores; CEO adopts or returns for amendments."
              onClick={() => setActiveTab("yearend-decisions")}
            />
          </div>

          <div id="exec-panels" className="scroll-mt-24 grid gap-4 lg:grid-cols-2" tabIndex={-1}>
            <FinancialCanonicalPanel fiscalYearId={fiscalYearId || undefined} />
            <StandardsProcessPanel fiscalYearId={fiscalYearId || undefined} />
          </div>

          {activeFy ? (
            <p className="text-sm text-slate-500">
              Showing FY {activeFy.year}
              {activeFy.isActive ? " (active fiscal year)" : ""}.
            </p>
          ) : null}
        </>
      ) : null}

      {activeTab === "midyear-decisions" ? (
        <>
          <section
            id="exec-midyear-decisions"
            className="scroll-mt-24 rounded-xl border border-sky-200 bg-white p-5 shadow-sm"
            tabIndex={-1}
          >
            <div className="mb-4">
              <h2 className="text-lg font-semibold text-slate-900">Half-year performance decisions (M1–6)</h2>
              <p className="mt-1 text-sm text-slate-600">
                Manager proposes Reward, IDP, or PIP based on half-year moderated scores; CEO adopts or returns for
                amendments.
              </p>
            </div>
            <ActPerformanceDecisionsPanel
              fiscalYearId={fiscalYearId || undefined}
              reviewPhase="MidYear"
              onFiscalYearChange={setFiscalYearId}
              initialStatusFilter={initialStatusFilter}
            />
          </section>

          <section
            id="exec-midyear-quadrants"
            className="scroll-mt-24 rounded-xl border border-violet-200 bg-white p-5 shadow-sm"
            tabIndex={-1}
          >
            <div className="mb-4">
              <h2 className="text-lg font-semibold text-slate-900">Quadrant totals — half-year (M1–6)</h2>
              <p className="mt-1 text-sm text-slate-600">
                Moderated weighted scores for the first six months by balanced-scorecard quadrant.
              </p>
            </div>
            <QuadrantTotalsReportPanel
              variant="page"
              fiscalYearId={fiscalYearId || undefined}
              initialActiveView="halfYear"
              onFiscalYearResolved={setFiscalYearId}
            />
          </section>
        </>
      ) : null}

      {activeTab === "yearend-decisions" ? (
        <>
          <section
            id="exec-yearend-quadrants"
            className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            tabIndex={-1}
          >
            <div className="mb-4">
              <h2 className="text-lg font-semibold text-slate-900">Quadrant totals — year-end (full year)</h2>
              <p className="mt-1 text-sm text-slate-600">
                Cumulative moderated weighted scores for the full fiscal year.
              </p>
            </div>
            <QuadrantTotalsReportPanel
              variant="page"
              fiscalYearId={fiscalYearId || undefined}
              initialActiveView="cumulative"
              onFiscalYearResolved={setFiscalYearId}
            />
          </section>

          <section
            id="exec-yearend-decisions"
            className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
            tabIndex={-1}
          >
            <div className="mb-4">
              <h2 className="text-lg font-semibold text-slate-900">Year-end performance decisions</h2>
              <p className="mt-1 text-sm text-slate-600">
                Manager proposes Reward, IDP, or PIP based on cumulative moderated scores; CEO adopts or returns for
                amendments. Adopted decisions are emailed to employees from the CEO.
              </p>
            </div>
            <ActPerformanceDecisionsPanel
              fiscalYearId={fiscalYearId || undefined}
              reviewPhase="YearEnd"
              onFiscalYearChange={setFiscalYearId}
              initialStatusFilter={initialStatusFilter}
            />
          </section>
        </>
      ) : null}
      </div>
    </div>
  );
}
