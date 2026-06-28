"use client";

import Link from "next/link";
import { DECISION_LABEL, type PerformanceDecisionType } from "@/lib/performanceReviewBands";
import { fmtScore } from "@/lib/quadrant-totals";

export type AdoptedActDecision = {
  id: string;
  managerDecision: PerformanceDecisionType;
  managerFeedback: string;
  managerSubmittedAt: string | null;
  managerSubmittedBy: { id: string; name: string } | null;
  ceoComments: string | null;
  ceoApprovedAt: string;
  ceoApprovedBy: { id: string; name: string } | null;
  selfCumulativeScore: number;
  moderatedCumulativeScore: number;
  scoreViewLabel?: string;
};

type Props = {
  decision: AdoptedActDecision;
  employeeName: string;
  fiscalYearLabel: string;
  reviewPhaseLabel?: string;
  variant?: "banner" | "full";
  actView?: boolean;
};

export function AdoptedActScorecardBanner({
  decision,
  employeeName,
  fiscalYearLabel,
  reviewPhaseLabel,
  variant = "full",
  actView = false
}: Props) {
  const approvedDate = new Date(decision.ceoApprovedAt).toLocaleDateString(undefined, {
    dateStyle: "medium"
  });
  const scoreLabel = decision.scoreViewLabel ?? "Moderated cumulative";

  if (variant === "banner") {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
              CEO adopted · {reviewPhaseLabel ? `${reviewPhaseLabel} · ` : ""}
              {fiscalYearLabel}
            </p>
            <p className="mt-1 font-semibold text-emerald-950">
              {DECISION_LABEL[decision.managerDecision]}
              {actView ? null : (
                <>
                  {" "}
                  —{" "}
                  <Link href="/staff/act" className="underline">
                    View on Act scorecard
                  </Link>
                </>
              )}
            </p>
          </div>
          <div className="text-right text-sm text-emerald-900">
            <p>
              {scoreLabel}:{" "}
              <span className="font-semibold tabular-nums">{fmtScore(decision.moderatedCumulativeScore)}</span>
            </p>
            <p className="text-xs text-emerald-700">
              Adopted by {decision.ceoApprovedBy?.name ?? "CEO"} · {approvedDate}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <section className="rounded-xl border border-emerald-300 bg-gradient-to-br from-emerald-50 to-white p-5 shadow-sm">
      <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
        CEO adopted performance results · {reviewPhaseLabel ? `${reviewPhaseLabel} · ` : ""}
        {fiscalYearLabel}
      </p>
      <h2 className="mt-1 text-xl font-semibold text-emerald-950">
        {employeeName}&apos;s official moderated scorecard
      </h2>
      <p className="mt-2 text-sm text-emerald-900">
        The CEO has adopted the moderated results below as the official performance record. Decision:{" "}
        <span className="font-semibold">{DECISION_LABEL[decision.managerDecision]}</span>.
      </p>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-lg border border-emerald-200 bg-white/80 p-3 text-sm">
          <p className="text-emerald-700">Self-evaluated</p>
          <p className="text-xl font-semibold tabular-nums text-slate-900">
            {fmtScore(decision.selfCumulativeScore)}
          </p>
        </div>
        <div className="rounded-lg border border-violet-200 bg-violet-50/80 p-3 text-sm">
          <p className="text-violet-800">{scoreLabel} (adopted)</p>
          <p className="text-xl font-semibold tabular-nums text-violet-950">
            {fmtScore(decision.moderatedCumulativeScore)}
          </p>
        </div>
        <div className="rounded-lg border border-emerald-200 bg-white/80 p-3 text-sm sm:col-span-2">
          <p className="text-emerald-700">Adopted by</p>
          <p className="font-semibold text-slate-900">
            {decision.ceoApprovedBy?.name ?? "CEO"} · {approvedDate}
          </p>
        </div>
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-white/90 p-3 text-sm">
          <p className="font-semibold text-slate-800">Manager feedback</p>
          <p className="mt-1 whitespace-pre-wrap text-slate-700">{decision.managerFeedback}</p>
          {decision.managerSubmittedBy ? (
            <p className="mt-2 text-xs text-slate-500">— {decision.managerSubmittedBy.name}</p>
          ) : null}
        </div>
        {decision.ceoComments ? (
          <div className="rounded-lg border border-slate-200 bg-white/90 p-3 text-sm">
            <p className="font-semibold text-slate-800">Message from the CEO</p>
            <p className="mt-1 whitespace-pre-wrap text-slate-700">{decision.ceoComments}</p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
