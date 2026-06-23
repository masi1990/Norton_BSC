"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ActPerformanceDecisionsPanel, type ActPerformanceDecisionItem } from "@/components/ActPerformanceDecisionsPanel";
import { QuadrantTotalsReportPanel } from "@/components/QuadrantTotalsReportPanel";
import { apiJson } from "@/lib/api";
import { canViewQuadrantTotalsReport } from "@/lib/quadrant-totals";
import { CascadeHelpCallout } from "@/components/CascadeHelpCallout";
import { FinancialCanonicalPanel } from "@/components/FinancialCanonicalPanel";
import { StandardsProcessPanel } from "@/components/StandardsProcessPanel";

type Me = { id: string; email: string; name: string; role: string };
type ExecDash = {
  totalScorecards: number;
  moderatedScorecards: number;
  moderatedCoverage: number;
  averageModeratedWeightedScore: number;
  riskCounts: { Green: number; Yellow: number; Red: number };
};

export default function ExecutivePortalPage() {
  const searchParams = useSearchParams();
  const [me, setMe] = useState<Me | null>(null);
  const [dash, setDash] = useState<ExecDash | null>(null);
  const [err, setErr] = useState<string | null>(null);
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

  useEffect(() => {
    apiJson<Me>("/api/auth/me")
      .then(setMe)
      .catch(() => setMe(null));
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
    <div className="space-y-8">
      <div>
        <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-emerald-900">
          Act · Manager &amp; CEO
        </div>
        <h1 className="text-2xl font-semibold text-slate-900">Executive decisions</h1>
        <p className="mt-1 max-w-3xl text-slate-600">
          Review moderated performance by quadrant, then route PIP or IDP decisions through manager feedback and CEO
          adoption. Adopted decisions are emailed to employees from the CEO.
        </p>
        <CascadeHelpCallout variant="act" className="mt-3" />
      </div>

      {err ? (
        <p className="text-rose-700">
          {err}{" "}
          <Link className="underline" href="/login">
            Sign in
          </Link>
        </p>
      ) : null}

      {dash ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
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

      <div className="grid gap-4 lg:grid-cols-2">
        <FinancialCanonicalPanel fiscalYearId={fiscalYearId || undefined} />
        <StandardsProcessPanel fiscalYearId={fiscalYearId || undefined} />
      </div>

      <section className="rounded-xl border border-amber-200 bg-white p-5 shadow-sm">
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-slate-900">Quadrant totals report</h2>
          <p className="mt-1 text-sm text-slate-600">
            Moderated weighted scores by balanced-scorecard quadrant. Self-evaluated totals are shown for comparison.
          </p>
        </div>
        <QuadrantTotalsReportPanel
          variant="page"
          fiscalYearId={fiscalYearId || undefined}
          onFiscalYearResolved={setFiscalYearId}
        />
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4">
          <h2 className="text-lg font-semibold text-slate-900">Performance decisions</h2>
          <p className="mt-1 text-sm text-slate-600">
            Manager proposes PIP or IDP with feedback; CEO adopts moderated results or returns for amendments.
          </p>
        </div>
        <ActPerformanceDecisionsPanel
          fiscalYearId={fiscalYearId || undefined}
          onFiscalYearChange={setFiscalYearId}
          initialStatusFilter={initialStatusFilter}
        />
      </section>
    </div>
  );
}
