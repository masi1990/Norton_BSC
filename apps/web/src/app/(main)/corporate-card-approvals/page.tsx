"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiJson } from "@/lib/api";
import { normalizeAppRole, roleHasAtLeast } from "@/lib/app-roles";
import {
  CorporateCardApprovalDetails,
  CorporateCardApprovalWorkflow,
  corporateApprovalStatusLabel,
  type CorporateModeratedCardApprovalRecord
} from "@/components/CorporateCardApprovalSection";
import { CorporateModeratedCard } from "@/components/CorporateModeratedCard";

type Me = { id: string; name: string; role: string };
type Fy = { id: string; year: number; isActive?: boolean };

type ReviewResponse = {
  fiscalYearId: string;
  count: number;
  items: CorporateModeratedCardApprovalRecord[];
};

export default function CorporateCardApprovalsPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [fys, setFys] = useState<Fy[]>([]);
  const [fyId, setFyId] = useState("");
  const [approval, setApproval] = useState<CorporateModeratedCardApprovalRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);

  const load = useCallback(async (yearId: string) => {
    if (!yearId) {
      setApproval(null);
      return;
    }
    setError(null);
    try {
      const data = await apiJson<ReviewResponse>(
        `/api/corporate-moderated-card/approval/review?fiscalYearId=${encodeURIComponent(yearId)}`
      );
      setApproval(data.items[0] ?? null);
    } catch (e) {
      setApproval(null);
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      try {
        const user = await apiJson<Me>("/api/auth/me");
        if (!roleHasAtLeast(user.role, "Manager")) {
          setMe(user);
          return;
        }
        const fyRows = await apiJson<Fy[]>("/api/ref/fiscal-years?all=1");
        setMe(user);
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
    void load(fyId);
  }, [fyId, load]);

  const handleApprove = async () => {
    if (!approval) return;
    setApproving(true);
    setError(null);
    try {
      const updated = await apiJson<CorporateModeratedCardApprovalRecord>(
        `/api/corporate-moderated-card/approval/${approval.id}/approve`,
        { method: "POST" }
      );
      setApproval(updated);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setApproving(false);
    }
  };

  const role = normalizeAppRole(me?.role ?? "");
  const canAct = approval?.canManagerApprove || approval?.canCeoApprove;

  const statusTone = useMemo(() => {
    switch (approval?.status) {
      case "CeoApproved":
        return "border-emerald-200 bg-emerald-50 text-emerald-950";
      case "ManagerApproved":
        return "border-violet-200 bg-violet-50 text-violet-950";
      default:
        return "border-amber-200 bg-amber-50 text-amber-950";
    }
  }, [approval?.status]);

  if (loading) {
    return <p className="text-sm text-slate-600">Loading corporate card approvals…</p>;
  }

  if (!me || !roleHasAtLeast(me.role, "Manager")) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
        <p className="font-medium">Access restricted</p>
        <p className="text-sm">Only Manager and CEO roles can approve the moderated corporate card.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h1 className="text-2xl font-semibold text-slate-900">Corporate moderated card approvals</h1>
        <p className="mt-2 text-sm text-slate-600">
          Manager approves the moderated corporate roll-up, then the CEO adopts the final record for the Act phase.
          Employees can view the CEO-adopted card on{" "}
          <Link href="/corporate-scorecard/act" className="font-medium text-emerald-800 underline">
            Corporate adopted card (Act)
          </Link>
          .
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

      {approval ? (
        <section className={`rounded-xl border p-4 shadow-sm ${statusTone}`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">
                FY {approval.fiscalYear.year} moderated corporate card
              </h2>
              <p className="mt-1 text-sm">{corporateApprovalStatusLabel(approval.status)}</p>
              <div className="mt-3">
                <CorporateCardApprovalWorkflow status={approval.status} />
              </div>
              <CorporateCardApprovalDetails approval={approval} />
            </div>
            {canAct ? (
              <button
                type="button"
                disabled={approving}
                onClick={() => void handleApprove()}
                className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {approving
                  ? "Approving…"
                  : approval.canCeoApprove
                    ? "CEO adopt corporate card"
                    : "Manager approve corporate card"}
              </button>
            ) : null}
          </div>
        </section>
      ) : null}

      {fyId ? (
        <CorporateModeratedCard
          fiscalYearId={fyId}
          performanceView="cumulative"
          quadrant="all"
          approval={approval}
          showApprovalBanner
          enablePdfExport
          pdfTitle="Moderated corporate scorecard"
        />
      ) : null}
    </div>
  );
}
