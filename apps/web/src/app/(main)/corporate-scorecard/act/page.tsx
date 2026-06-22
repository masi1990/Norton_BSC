"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { apiJson } from "@/lib/api";
import { CorporateModeratedCard, type CorporateModeratedResponse } from "@/components/CorporateModeratedCard";
import {
  CorporateCardApprovalDetails,
  CorporateCardApprovalWorkflow,
  type CorporateModeratedCardApprovalRecord
} from "@/components/CorporateCardApprovalSection";

type Fy = { id: string; year: number; isActive?: boolean };

type AdoptedResponse = {
  adopted: boolean;
  fiscalYearId: string;
  approval: CorporateModeratedCardApprovalRecord | null;
  snapshot: {
    fiscalYearId: string;
    fiscalYear: number;
    rows: unknown[];
    perspectiveTargets: Record<string, number>;
    variances: unknown[];
    varianceView: string;
    capturedAt: string;
  } | null;
};

export default function CorporateAdoptedScorecardActPage() {
  const [fys, setFys] = useState<Fy[]>([]);
  const [fyId, setFyId] = useState("");
  const [adopted, setAdopted] = useState<AdoptedResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAdopted = useCallback(async (yearId: string) => {
    if (!yearId) {
      setAdopted(null);
      return;
    }
    setError(null);
    try {
      const data = await apiJson<AdoptedResponse>(
        `/api/corporate-moderated-card/adopted?fiscalYearId=${encodeURIComponent(yearId)}`
      );
      setAdopted(data);
    } catch (e) {
      setAdopted(null);
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      try {
        const fyRows = await apiJson<Fy[]>("/api/ref/fiscal-years?all=1");
        setFys(fyRows);
        const activeId = fyRows.find((row) => row.isActive)?.id ?? fyRows[0]?.id ?? "";
        setFyId(activeId);
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    if (!fyId) return;
    void loadAdopted(fyId);
  }, [fyId, loadAdopted]);

  if (loading) {
    return <p className="text-sm text-slate-600">Loading corporate adopted scorecard…</p>;
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-white p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">PDCA · Act</p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">Corporate adopted scorecard</h1>
        <p className="mt-2 text-sm text-slate-600">
          View-only record of the CEO-adopted moderated corporate scorecard. This is the official organisation-level
          performance summary after manager and CEO approval.
        </p>
        <label className="mt-4 block text-sm">
          <span className="font-medium text-slate-700">Fiscal year</span>
          <select
            className="mt-1 block min-w-[10rem] rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
            value={fyId}
            onChange={(e) => setFyId(e.target.value)}
          >
            {fys.map((fy) => (
              <option key={fy.id} value={fy.id}>
                FY {fy.year}
                {fy.isActive ? " (active)" : ""}
              </option>
            ))}
          </select>
        </label>
      </section>

      {error ? <p className="text-sm text-rose-700">{error}</p> : null}

      {!adopted?.adopted ? (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900">Adoption pending</h2>
          <p className="mt-2 text-sm text-slate-600">
            The moderated corporate card has not been fully adopted yet for this fiscal year. Managers and the CEO
            complete approval on{" "}
            <Link href="/corporate-card-approvals" className="font-medium text-violet-800 underline">
              Corporate card approvals
            </Link>
            . Live moderated data is on{" "}
            <Link href="/moderation" className="font-medium text-violet-800 underline">
              Corporate moderated card
            </Link>
            .
          </p>
        </section>
      ) : (
        <>
          <section className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
            <h2 className="text-sm font-semibold text-emerald-950">Official adopted record</h2>
            <div className="mt-2">
              <CorporateCardApprovalWorkflow status="CeoApproved" />
            </div>
            <CorporateCardApprovalDetails approval={adopted.approval} />
            {adopted.snapshot?.capturedAt ? (
              <p className="mt-2 text-xs text-emerald-900">
                Snapshot captured {new Date(adopted.snapshot.capturedAt).toLocaleString()}
              </p>
            ) : null}
          </section>
          <CorporateModeratedCard
            fiscalYearId={fyId}
            performanceView="cumulative"
            quadrant="all"
            approval={adopted.approval}
            fixedSnapshot={
              adopted.snapshot
                ? ({
                    fiscalYearId: adopted.snapshot.fiscalYearId,
                    fiscalYear: adopted.snapshot.fiscalYear,
                    rows: adopted.snapshot.rows,
                    perspectiveTargets: adopted.snapshot.perspectiveTargets,
                    variances: [],
                    varianceView: "cumulative"
                  } as CorporateModeratedResponse)
                : null
            }
            adoptedMode
            enablePdfExport
            pdfTitle="CEO-adopted corporate scorecard"
          />
        </>
      )}
    </div>
  );
}
