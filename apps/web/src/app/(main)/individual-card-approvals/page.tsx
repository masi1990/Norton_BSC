"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { apiJson } from "@/lib/api";
import { normalizeAppRole, roleHasAtLeast } from "@/lib/app-roles";
import {
  formatSignatureDate,
  type IndividualCardSignatureRecord,
  SignatureImage,
  signatureStatusLabel,
  signatureStatusTone
} from "@/components/DigitalSignaturePad";
import { ApprovalWorkflowSteps } from "@/components/IndividualCardSignatureSection";
import { CascadeHelpCallout } from "@/components/CascadeHelpCallout";

type Me = { id: string; name: string; role: string };
type Fy = { id: string; year: number; isActive?: boolean };

type ReviewResponse = {
  fiscalYearId: string;
  count: number;
  items: Array<
    IndividualCardSignatureRecord & {
      user?: { id: string; name: string; email: string; department: string | null };
      fiscalYear?: { id: string; year: number };
      canManagerApprove?: boolean;
      canCeoApprove?: boolean;
    }
  >;
};

type StatusFilterOption = "all" | "EmployeeSigned" | "ManagerApproved" | "CeoApproved";

export default function IndividualCardApprovalsPage() {
  const searchParams = useSearchParams();
  const [me, setMe] = useState<Me | null>(null);
  const [fys, setFys] = useState<Fy[]>([]);
  const [fyId, setFyId] = useState("");
  const [items, setItems] = useState<ReviewResponse["items"]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilterOption>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [returningId, setReturningId] = useState<string | null>(null);
  const [closingId, setClosingId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [returnTargetId, setReturnTargetId] = useState<string | null>(null);
  const [returnComments, setReturnComments] = useState("");
  const [reviewPhaseFilter, setReviewPhaseFilter] = useState<"all" | "MidYear" | "YearEnd">("all");

  const load = useCallback(async (yearId: string, reviewPhase?: "MidYear" | "YearEnd") => {
    if (!yearId) {
      setItems([]);
      return;
    }
    setError(null);
    try {
      const params = new URLSearchParams({ fiscalYearId: yearId });
      if (reviewPhase) params.set("reviewPhase", reviewPhase);
      const data = await apiJson<ReviewResponse>(
        `/api/individual-card-signatures/review?${params.toString()}`
      );
      setItems(data.items);
    } catch (e) {
      setItems([]);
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
          setLoading(false);
          return;
        }
        const fyRows = await apiJson<Fy[]>("/api/ref/fiscal-years?all=1");
        setMe(user);
        setFys(fyRows);
        const urlFyId = searchParams.get("fyId");
        const activeId =
          urlFyId && fyRows.some((row) => row.id === urlFyId)
            ? urlFyId
            : fyRows.find((row) => row.isActive)?.id ?? fyRows[0]?.id ?? "";
        setFyId(activeId);
        const role = normalizeAppRole(user.role);
        if (role === "CEO") {
          setStatusFilter("ManagerApproved");
        } else if (role === "Manager") {
          setStatusFilter("EmployeeSigned");
        }
      } catch (e) {
        setError((e as Error).message);
      } finally {
        setLoading(false);
      }
    })();
  }, [searchParams]);

  useEffect(() => {
    if (!fyId) return;
    void load(fyId, reviewPhaseFilter === "all" ? undefined : reviewPhaseFilter);
  }, [fyId, load, reviewPhaseFilter]);

  const counts = useMemo(
    () => ({
      awaitingManager: items.filter((item) => item.status === "EmployeeSigned").length,
      awaitingCeo: items.filter((item) => item.status === "ManagerApproved").length,
      fullyApproved: items.filter((item) => item.status === "CeoApproved").length,
      myActions: items.filter(
        (item) => item.canManagerApprove || item.canCeoApprove || item.canCloseAndApprove
      ).length
    }),
    [items]
  );

  const filteredItems = useMemo(() => {
    if (statusFilter === "all") return items;
    return items.filter((item) => item.status === statusFilter);
  }, [items, statusFilter]);

  const handleApprove = async (id: string) => {
    setApprovingId(id);
    setError(null);
    try {
      const updated = await apiJson<ReviewResponse["items"][number]>(
        `/api/individual-card-signatures/${id}/approve`,
        { method: "POST" }
      );
      setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...updated } : item)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setApprovingId(null);
    }
  };

  const handleCloseAndApprove = async (id: string) => {
    setClosingId(id);
    setError(null);
    try {
      const updated = await apiJson<ReviewResponse["items"][number]>(
        `/api/individual-card-signatures/${id}/close-and-approve`,
        { method: "POST" }
      );
      setItems((prev) => prev.map((item) => (item.id === id ? { ...item, ...updated } : item)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setClosingId(null);
    }
  };

  const handleReturnForAmendments = async () => {
    if (!returnTargetId || !returnComments.trim()) return;
    setReturningId(returnTargetId);
    setError(null);
    try {
      await apiJson<ReviewResponse["items"][number]>(
        `/api/individual-card-signatures/${returnTargetId}/return-for-amendments`,
        {
          method: "POST",
          body: JSON.stringify({ comments: returnComments.trim() })
        }
      );
      setItems((prev) => prev.filter((item) => item.id !== returnTargetId));
      setReturnTargetId(null);
      setReturnComments("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setReturningId(null);
    }
  };

  if (loading) {
    return <p className="text-sm text-slate-600">Loading card approvals…</p>;
  }

  if (!me || !roleHasAtLeast(me.role, "Manager")) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
        <p className="font-medium">Access restricted</p>
        <p className="text-sm">Only Manager and CEO roles can review signed individual cards.</p>
      </div>
    );
  }

  const role = normalizeAppRole(me.role);

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h1 className="text-2xl font-semibold text-slate-900">Individual card approvals</h1>
        <p className="mt-2 text-sm text-slate-600">
          Review signed individual BSC cards — plan (targets) and moderated half-year / year-end performance.
          Employee signs first; manager and CEO approve in sequence.
        </p>
        <p className="mt-2 text-sm">
          <Link href="/corporate-card-approvals" className="font-medium text-cyan-800 underline hover:text-cyan-900">
            Corporate card approvals →
          </Link>
        </p>
        <CascadeHelpCallout variant="plan" className="mt-3" />
        <div className="mt-4">
          <ApprovalWorkflowSteps status={counts.myActions > 0 ? (role === "CEO" ? "ManagerApproved" : "EmployeeSigned") : "CeoApproved"} />
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">Awaiting manager</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-amber-950">{counts.awaitingManager}</p>
        </div>
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-800">Awaiting CEO</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-indigo-950">{counts.awaitingCeo}</p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">Fully approved</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-950">{counts.fullyApproved}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Your action needed</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{counts.myActions}</p>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm">
            <span className="mb-1 block text-slate-700">Fiscal year</span>
            <select
              className="w-full rounded-md border border-slate-300 px-3 py-2"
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
          <label className="text-sm">
            <span className="mb-1 block text-slate-700">Review period</span>
            <select
              className="w-full rounded-md border border-slate-300 px-3 py-2"
              value={reviewPhaseFilter}
              onChange={(e) => setReviewPhaseFilter(e.target.value as typeof reviewPhaseFilter)}
            >
              <option value="all">All (plan + moderated)</option>
              <option value="MidYear">Half-year moderated (M1–6)</option>
              <option value="YearEnd">Year-end moderated</option>
            </select>
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-slate-700">Status</span>
            <select
              className="w-full rounded-md border border-slate-300 px-3 py-2"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilterOption)}
            >
              <option value="all">All signed cards</option>
              <option value="EmployeeSigned">Awaiting manager approval ({counts.awaitingManager})</option>
              <option value="ManagerApproved">Awaiting CEO approval ({counts.awaitingCeo})</option>
              <option value="CeoApproved">Fully approved ({counts.fullyApproved})</option>
            </select>
          </label>
        </div>
      </section>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">{error}</div>
      ) : null}

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">
          Signed cards ({filteredItems.length})
        </h2>
        {filteredItems.length === 0 ? (
          <p className="mt-3 text-sm text-slate-600">No signed individual cards match this filter.</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {filteredItems.map((item) => {
              const expanded = expandedId === item.id;
              const canApprove =
                (role === "Manager" || role === "SystemAdmin") && item.canManagerApprove
                  ? true
                  : (role === "CEO" || role === "SystemAdmin") && item.canCeoApprove;
              const canCloseAndApprove =
                (role === "Manager" || role === "SystemAdmin") && item.canCloseAndApprove
                  ? true
                  : (role === "CEO" || role === "SystemAdmin") && item.canCloseAndApprove;
              const canReturn =
                (role === "Manager" || role === "SystemAdmin") && item.canReturnForAmendments
                  ? true
                  : (role === "CEO" || role === "SystemAdmin") && item.canReturnForAmendments;
              const needsAction = canApprove || canCloseAndApprove || canReturn;
              const amendmentsAddressed = !!item.amendmentAddressedAt;
              return (
                <li
                  key={item.id}
                  className={`rounded-lg border bg-slate-50 ${
                    needsAction ? "border-indigo-300 ring-1 ring-indigo-100" : "border-slate-200"
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 p-4">
                    <div>
                      <p className="font-semibold text-slate-900">{item.user?.name ?? item.employeeSignedName}</p>
                      <p className="text-sm text-slate-600">
                        {item.signatureScopeLabel ?? "Plan"} · {item.departmentName ?? item.user?.department ?? "—"} · FY{" "}
                        {item.fiscalYear?.year ?? "—"}
                      </p>
                      <p className="mt-1 text-xs text-slate-600">
                        Employee signed: {formatSignatureDate(item.employeeSignedAt)}
                        {amendmentsAddressed ? " · amendments addressed" : ""}
                      </p>
                      {item.amendmentComments ? (
                        <p className="mt-2 rounded-md border border-rose-200 bg-rose-50 px-2 py-1.5 text-xs text-rose-900">
                          <span className="font-semibold">Amendment feedback:</span> {item.amendmentComments}
                        </p>
                      ) : null}
                      <div className="mt-2">
                        <ApprovalWorkflowSteps status={item.status} />
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full border px-3 py-1 text-xs font-semibold ${signatureStatusTone[item.status]}`}
                      >
                        {signatureStatusLabel[item.status]}
                      </span>
                      <button
                        type="button"
                        onClick={() => setExpandedId(expanded ? null : item.id)}
                        className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100"
                      >
                        {expanded ? "Hide details" : "View details"}
                      </button>
                      {canReturn ? (
                        <button
                          type="button"
                          onClick={() => {
                            setReturnTargetId(item.id);
                            setReturnComments("");
                          }}
                          className="rounded-md border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-950 hover:bg-amber-100"
                        >
                          Send back for amendments
                        </button>
                      ) : null}
                      {canCloseAndApprove ? (
                        <button
                          type="button"
                          onClick={() => void handleCloseAndApprove(item.id)}
                          disabled={closingId === item.id}
                          className="rounded-md bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
                        >
                          {closingId === item.id ? "Closing…" : "Close and approve"}
                        </button>
                      ) : null}
                      {canApprove ? (
                        <button
                          type="button"
                          onClick={() => void handleApprove(item.id)}
                          disabled={approvingId === item.id}
                          className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                        >
                          {approvingId === item.id
                            ? "Approving…"
                            : item.status === "EmployeeSigned"
                              ? "Approve as manager"
                              : "Approve as CEO"}
                        </button>
                      ) : null}
                      <Link
                        href={`/individual-scorecard?userId=${item.userId}&fyId=${fyId}&from=approvals`}
                        className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100"
                      >
                        Open card
                      </Link>
                    </div>
                  </div>
                  {expanded ? (
                    <div className="border-t border-slate-200 bg-white p-4">
                      <div className="grid gap-4 md:grid-cols-3">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Employee signature</p>
                          <p className="mt-1 text-sm font-medium text-slate-900">{item.employeeSignedName}</p>
                          <p className="text-sm text-slate-600">{item.departmentName}</p>
                          <p className="mt-1 text-xs text-slate-600">{formatSignatureDate(item.employeeSignedAt)}</p>
                          <div className="mt-2">
                            <SignatureImage
                              dataUrl={item.signatureData}
                              signedName={item.employeeSignedName}
                              className="h-16 max-w-full object-contain"
                            />
                          </div>
                        </div>
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Manager</p>
                          {item.managerApprovedAt ? (
                            <>
                              <p className="mt-1 text-sm font-medium text-slate-900">
                                {item.managerApprovedBy?.name}
                              </p>
                              <p className="text-xs text-slate-600">{formatSignatureDate(item.managerApprovedAt)}</p>
                            </>
                          ) : (
                            <p className="mt-1 text-sm text-amber-700">Awaiting approval</p>
                          )}
                        </div>
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">CEO</p>
                          {item.ceoApprovedAt ? (
                            <>
                              <p className="mt-1 text-sm font-medium text-slate-900">{item.ceoApprovedBy?.name}</p>
                              <p className="text-xs text-slate-600">{formatSignatureDate(item.ceoApprovedAt)}</p>
                            </>
                          ) : item.status === "ManagerApproved" ? (
                            <p className="mt-1 text-sm text-amber-700">Awaiting approval</p>
                          ) : (
                            <p className="mt-1 text-sm text-slate-500">After manager approval</p>
                          )}
                        </div>
                      </div>
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {returnTargetId ? (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="return-amendments-title"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <h3 id="return-amendments-title" className="text-lg font-semibold text-slate-900">
              Send back for amendments
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              The employee will be able to edit their card and must sign again before you can close and approve.
            </p>
            <label className="mt-4 block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Comments for the employee</span>
              <textarea
                className="min-h-28 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                value={returnComments}
                onChange={(e) => setReturnComments(e.target.value)}
                placeholder="Describe what needs to be changed on this individual card…"
              />
            </label>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setReturnTargetId(null);
                  setReturnComments("");
                }}
                className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleReturnForAmendments()}
                disabled={returningId === returnTargetId || !returnComments.trim()}
                className="rounded-md bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {returningId === returnTargetId ? "Sending back…" : "Send back"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
