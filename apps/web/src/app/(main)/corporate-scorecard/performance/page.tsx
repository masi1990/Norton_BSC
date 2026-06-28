"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiJson } from "@/lib/api";
import { roleHasAtLeast } from "@/lib/app-roles";
import { CascadeHelpCallout } from "@/components/CascadeHelpCallout";
import {
  CorporateCardSignatureSection,
  type CorporateCardSignatureRecord
} from "@/components/CorporateCardSignatureSection";
import { SectionJumpNav } from "@/components/SectionJumpNav";
import { ScorecardWorkspaceNav } from "@/components/ScorecardWorkspaceNav";
import { ScorecardPerformanceGrid } from "@/components/ScorecardPerformanceGrid";
import { IndividualPerformancePeriodTabs } from "@/components/IndividualPerformancePeriodTabs";
import { REVIEW_PHASE_LABEL, type PerformanceReviewPhase } from "@/lib/performanceReviewBands";
import { SIGNATURE_SCOPE_LABEL } from "@/lib/signatureScope";
import { tabPanelProps } from "@/lib/accessibleTabs";

type Me = { id: string; name: string; role: string };
type FiscalYear = { id: string; year: number; isActive?: boolean };

type CorpPerfPhase = "MidYear" | "YearEnd";

const PHASE_TABS = [
  {
    key: "halfYear" as const,
    label: "Half-year (M1–6)",
    hint: "Mid-year",
    description:
      "Moderated corporate roll-up for months 1–6. Preparer signature, then manager and CEO approval for half-year acceptance."
  },
  {
    key: "cumulative" as const,
    label: "Year-end (full year)",
    hint: "Year-end",
    description:
      "Moderated corporate roll-up for the full fiscal year. Separate signature and approval workflow from half-year."
  }
];

function CorporateReviewSection({
  fiscalYearId,
  fiscalYearLabel,
  me,
  elevated,
  reviewPhase,
  defaultPerformanceTab
}: {
  fiscalYearId: string;
  fiscalYearLabel: string;
  me: Me;
  elevated: boolean;
  reviewPhase: PerformanceReviewPhase;
  defaultPerformanceTab: "halfYear" | "cumulative";
}) {
  const [cardSignature, setCardSignature] = useState<CorporateCardSignatureRecord | null>(null);
  const scopeLabel = SIGNATURE_SCOPE_LABEL[reviewPhase === "MidYear" ? "MidYearModerated" : "YearEndModerated"];
  const bannerTone =
    reviewPhase === "MidYear"
      ? "border-2 border-amber-400 bg-amber-50 text-amber-950"
      : "border-2 border-emerald-500 bg-emerald-50 text-emerald-950";

  const loadSignature = useCallback(async () => {
    if (!fiscalYearId || !elevated) {
      setCardSignature(null);
      return;
    }
    try {
      const sig = await apiJson<CorporateCardSignatureRecord | null>(
        `/api/corporate-card-signatures?fiscalYearId=${encodeURIComponent(fiscalYearId)}&reviewPhase=${reviewPhase}`
      );
      setCardSignature(sig);
    } catch {
      setCardSignature(null);
    }
  }, [elevated, fiscalYearId, reviewPhase]);

  useEffect(() => {
    void loadSignature();
  }, [loadSignature]);

  const canSign =
    elevated &&
    (!cardSignature ||
      cardSignature.status === "PendingEmployee" ||
      cardSignature.status === "ReturnedForAmendments") &&
    (cardSignature?.canSign !== false);

  return (
    <section
      id={reviewPhase === "MidYear" ? "corp-perf-kpi-lines" : "corp-perf-year-end-content"}
      className={`scroll-mt-24 space-y-5 rounded-xl border-2 bg-white p-5 shadow-sm ${
        reviewPhase === "MidYear" ? "border-amber-200" : "border-emerald-200"
      }`}
      tabIndex={-1}
    >
      <div>
        <h2 className="text-lg font-semibold text-slate-900">{REVIEW_PHASE_LABEL[reviewPhase]}</h2>
        <p className="mt-1 text-sm text-slate-600">
          Moderated corporate roll-up for{" "}
          {reviewPhase === "MidYear" ? "months 1–6" : "the full fiscal year"}. Preparer signs, then manager and CEO
          approve — same workflow as individual moderated cards and Act performance decisions.
        </p>
        {cardSignature?.status === "CeoApproved" ? (
          <div className={`mt-3 rounded-lg px-4 py-3 text-sm ${bannerTone}`}>
            CEO has given final approval to the {scopeLabel.toLowerCase()} corporate scorecard for {fiscalYearLabel}.
          </div>
        ) : cardSignature?.status === "ManagerApproved" ? (
          <div className={`mt-3 rounded-lg px-4 py-3 text-sm ${bannerTone}`}>
            Manager approved — awaiting CEO final approval for {scopeLabel.toLowerCase()}.
          </div>
        ) : null}
      </div>

      <ScorecardPerformanceGrid
        level="corporate"
        fiscalYearId={fiscalYearId}
        fiscalYearLabel={fiscalYearLabel}
        defaultPerformanceTab={defaultPerformanceTab}
      />

      {elevated ? (
        <div id="corp-perf-signatures">
          <CorporateCardSignatureSection
            fiscalYearId={fiscalYearId}
            fiscalYearLabel={fiscalYearLabel}
            userName={me.name}
            reviewPhase={reviewPhase}
            scopeLabel={scopeLabel}
            canSign={canSign}
            canResubmit={cardSignature?.canResubmit ?? false}
            signature={cardSignature}
            onSigned={setCardSignature}
            onResubmitted={setCardSignature}
            onApproved={setCardSignature}
          />
        </div>
      ) : null}
    </section>
  );
}

export default function CorporateCardPerformancePage() {
  const [me, setMe] = useState<Me | null>(null);
  const [fiscalYears, setFiscalYears] = useState<FiscalYear[]>([]);
  const [fiscalYearId, setFiscalYearId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activePhase, setActivePhase] = useState<CorpPerfPhase>("MidYear");

  const elevated = me ? roleHasAtLeast(me.role, "Manager") : false;
  const fiscalYearLabel = fiscalYears.find((fy) => fy.id === fiscalYearId)
    ? `FY ${fiscalYears.find((fy) => fy.id === fiscalYearId)!.year}`
    : "";

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const user = await apiJson<Me>("/api/auth/me");
      setMe(user);
      const isElevated = roleHasAtLeast(user.role, "Manager");
      const fyRows = await apiJson<FiscalYear[]>(`/api/ref/fiscal-years${isElevated ? "?all=1" : ""}`);
      setFiscalYears(fyRows);
      const activeId = fyRows.find((row) => row.isActive)?.id ?? fyRows[0]?.id ?? "";
      setFiscalYearId((prev) => (prev && fyRows.some((row) => row.id === prev) ? prev : activeId));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadInitial());
  }, [loadInitial]);

  const periodTabKey = activePhase === "MidYear" ? "halfYear" : "cumulative";

  const jumpSections = useMemo(
    () => [
      { id: "corp-perf-filters", label: "Filters" },
      { id: "corp-perf-phase-tabs", label: "Period" },
      { id: "rollup-quadrant-totals", label: "Quadrants" },
      {
        id: activePhase === "MidYear" ? "corp-perf-kpi-lines" : "corp-perf-year-end-content",
        label: "KPI lines"
      },
      ...(elevated ? [{ id: "corp-perf-signatures", label: "Signatures" }] : [])
    ],
    [activePhase, elevated]
  );

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h1 className="text-2xl font-semibold text-slate-900">Corporate Scorecard</h1>
        <p className="mt-2 text-sm text-slate-600">
          Check-phase moderated performance: half-year (M1–6) and year-end (full year), each with preparer signature
          and manager + CEO approval. Plan targets live on the{" "}
          <Link href="/corporate-scorecard/kpis" className="font-medium text-cyan-800 underline hover:text-cyan-900">
            Corporate Card (Plan)
          </Link>
          .
        </p>
        <ScorecardWorkspaceNav level="corporate" mode="performance" className="mt-5" />
        <CascadeHelpCallout />

        <div
          id="corp-perf-filters"
          className="scroll-mt-24 mt-4 flex flex-wrap items-end gap-4"
          tabIndex={-1}
        >
          <label className="block text-sm">
            <span className="font-medium text-slate-700">Fiscal year</span>
            <select
              className="mt-1 block min-w-[8rem] rounded-md border-2 border-slate-300 bg-white px-3 py-2 text-sm"
              value={fiscalYearId}
              onChange={(e) => setFiscalYearId(e.target.value)}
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
          {elevated ? (
            <p className="text-sm text-slate-600">
              <Link
                href={`/corporate-card-approvals?fyId=${encodeURIComponent(fiscalYearId)}`}
                className="font-medium text-cyan-800 underline hover:text-cyan-900"
              >
                Corporate card approvals →
              </Link>
            </p>
          ) : null}
        </div>

        {error ? <p className="mt-3 text-sm text-rose-700">{error}</p> : null}
      </section>

      <SectionJumpNav sections={jumpSections} accent="check" />

      {fiscalYearId && me ? (
        <div id="corp-perf-phase-tabs" className="scroll-mt-24" tabIndex={-1}>
          <IndividualPerformancePeriodTabs
            tabs={PHASE_TABS}
            active={periodTabKey}
            onChange={(key) => setActivePhase(key === "halfYear" ? "MidYear" : "YearEnd")}
            accent="amber"
            idPrefix="corp-perf-phase"
            showPanel={false}
          />
          <div {...tabPanelProps("corp-perf-phase", periodTabKey, "corp-perf-phase-panel")} className="mt-4">
            {activePhase === "MidYear" ? (
              <CorporateReviewSection
                fiscalYearId={fiscalYearId}
                fiscalYearLabel={fiscalYearLabel}
                me={me}
                elevated={elevated}
                reviewPhase="MidYear"
                defaultPerformanceTab="halfYear"
              />
            ) : (
              <CorporateReviewSection
                fiscalYearId={fiscalYearId}
                fiscalYearLabel={fiscalYearLabel}
                me={me}
                elevated={elevated}
                reviewPhase="YearEnd"
                defaultPerformanceTab="cumulative"
              />
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
