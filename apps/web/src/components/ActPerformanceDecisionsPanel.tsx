"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { apiJson } from "@/lib/api";
import { normalizeAppRole, roleHasAtLeast } from "@/lib/app-roles";
import { fmtScore } from "@/lib/quadrant-totals";
import {
  DECISION_BANDS,
  DECISION_LABEL,
  REVIEW_PHASE_LABEL,
  type PerformanceDecisionType,
  type PerformanceReviewPhase
} from "@/lib/performanceReviewBands";

type Fy = { id: string; year: number; isActive?: boolean };
type Dept = { id: string; name: string };

export type ActPerformanceDecisionItem = {
  id: string | null;
  userId: string;
  userName: string;
  department: string;
  fiscalYearId: string;
  reviewPhase: PerformanceReviewPhase;
  scoreViewLabel: string;
  selfCumulativeScore: number;
  moderatedCumulativeScore: number;
  suggestedDecision: PerformanceDecisionType;
  managerDecision: PerformanceDecisionType | null;
  managerFeedback: string | null;
  managerSubmittedAt: string | null;
  managerSubmittedBy: { id: string; name: string } | null;
  status: "PendingManager" | "ManagerSubmitted" | "CeoApproved" | "ReturnedForAmendments";
  ceoComments: string | null;
  ceoApprovedAt: string | null;
  ceoApprovedBy: { id: string; name: string } | null;
  amendmentRequestedAt: string | null;
  amendmentRequestedBy: { id: string; name: string } | null;
  canManagerSubmit: boolean;
  canCeoAdopt: boolean;
  canCeoReturn: boolean;
  employeeIsActive: boolean;
  processingFrozen: boolean;
  midYearDecision?: {
    managerDecision: PerformanceDecisionType | null;
    status: ActPerformanceDecisionItem["status"];
    ceoApprovedAt: string | null;
  } | null;
};

type ListResponse = {
  fiscalYearId: string;
  reviewPhase: PerformanceReviewPhase;
  reviewPhaseLabel: string;
  scoreViewLabel: string;
  count: number;
  items: ActPerformanceDecisionItem[];
};

const STATUS_LABEL: Record<ActPerformanceDecisionItem["status"], string> = {
  PendingManager: "Awaiting manager",
  ManagerSubmitted: "Awaiting CEO",
  CeoApproved: "CEO adopted",
  ReturnedForAmendments: "Returned for amendments"
};

const STATUS_TONE: Record<ActPerformanceDecisionItem["status"], string> = {
  PendingManager: "bg-slate-100 text-slate-800",
  ManagerSubmitted: "bg-amber-100 text-amber-900",
  CeoApproved: "bg-emerald-100 text-emerald-900",
  ReturnedForAmendments: "bg-orange-100 text-orange-900"
};

const DECISION_TONE: Record<PerformanceDecisionType, string> = {
  REWARD: "bg-emerald-100 text-emerald-900",
  IDP: "bg-sky-100 text-sky-900",
  PIP: "bg-rose-100 text-rose-900"
};

type Props = {
  fiscalYearId?: string;
  reviewPhase?: PerformanceReviewPhase;
  onFiscalYearChange?: (id: string) => void;
  initialStatusFilter?: ActPerformanceDecisionItem["status"];
  showWorkflowHelp?: boolean;
};

export function ActPerformanceDecisionsPanel({
  fiscalYearId: fiscalYearIdProp,
  reviewPhase = "YearEnd",
  onFiscalYearChange,
  initialStatusFilter,
  showWorkflowHelp = true
}: Props) {
  const [me, setMe] = useState<{ id: string; role: string } | null>(null);
  const [fys, setFys] = useState<Fy[]>([]);
  const [departments, setDepartments] = useState<Dept[]>([]);
  const [fyId, setFyId] = useState(fiscalYearIdProp ?? "");
  const [departmentId, setDepartmentId] = useState("");
  const [data, setData] = useState<ListResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<"all" | ActPerformanceDecisionItem["status"]>(
    initialStatusFilter ?? "all"
  );
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [drafts, setDrafts] = useState<
    Record<string, { decision: PerformanceDecisionType; feedback: string }>
  >({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [batchWorking, setBatchWorking] = useState(false);
  const [batchComments, setBatchComments] = useState("");
  const [returnMode, setReturnMode] = useState(false);
  const [perEmployeeComments, setPerEmployeeComments] = useState<Record<string, string>>({});

  const role = normalizeAppRole(me?.role);
  const isManager = role === "Manager" || role === "SystemAdmin";
  const isCeo = role === "CEO" || role === "SystemAdmin";

  useEffect(() => {
    if (fiscalYearIdProp) setFyId(fiscalYearIdProp);
  }, [fiscalYearIdProp]);

  useEffect(() => {
    if (initialStatusFilter) setStatusFilter(initialStatusFilter);
  }, [initialStatusFilter]);

  useEffect(() => {
    void (async () => {
      try {
        const user = await apiJson<{ id: string; role: string }>("/api/auth/me");
        setMe(user);
        if (!roleHasAtLeast(user.role, "Manager")) return;
        const [fyRows, deptRows] = await Promise.all([
          apiJson<Fy[]>("/api/ref/fiscal-years?all=1"),
          apiJson<Dept[]>("/api/ref/departments")
        ]);
        setFys(fyRows);
        setDepartments(deptRows);
        if (!fyId) {
          const active = fyRows.find((row) => row.isActive)?.id ?? fyRows[0]?.id ?? "";
          setFyId(active);
        }
        if (normalizeAppRole(user.role) === "CEO") {
          setStatusFilter(initialStatusFilter ?? "all");
        } else if (normalizeAppRole(user.role) === "Manager") {
          setStatusFilter(initialStatusFilter ?? "all");
        }
      } catch (e) {
        setError((e as Error).message);
      }
    })();
  }, [fyId, initialStatusFilter]);

  const load = useCallback(async () => {
    if (!fyId) {
      setData(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ fiscalYearId: fyId, reviewPhase });
      if (departmentId) params.set("departmentId", departmentId);
      const response = await apiJson<ListResponse>(`/api/act/performance-decisions?${params.toString()}`);
      setData(response);
      setSelected(new Set());
      setDrafts((prev) => {
        const next = { ...prev };
        for (const item of response.items) {
          if (item.canManagerSubmit || item.status === "ReturnedForAmendments") {
            next[item.userId] = {
              decision: item.managerDecision ?? item.suggestedDecision,
              feedback: item.managerFeedback ?? ""
            };
          }
        }
        return next;
      });
    } catch (e) {
      setError((e as Error).message);
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [fyId, departmentId, reviewPhase]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleFyChange = (id: string) => {
    setFyId(id);
    onFiscalYearChange?.(id);
  };

  const counts = useMemo(() => {
    const items = data?.items ?? [];
    return {
      awaitingManager: items.filter((item) => item.status === "PendingManager").length,
      returnedForAmendments: items.filter((item) => item.status === "ReturnedForAmendments").length,
      awaitingCeo: items.filter((item) => item.status === "ManagerSubmitted").length,
      adopted: items.filter((item) => item.status === "CeoApproved").length,
      frozen: items.filter((item) => item.processingFrozen).length,
      myManagerActions: items.filter((item) => item.canManagerSubmit).length,
      myCeoActions: items.filter((item) => item.canCeoAdopt).length
    };
  }, [data?.items]);

  const returnedItems = useMemo(
    () => (data?.items ?? []).filter((item) => item.status === "ReturnedForAmendments"),
    [data?.items]
  );

  const filteredItems = useMemo(() => {
    const items = data?.items ?? [];
    if (statusFilter === "all") return items;
    return items.filter((item) => item.status === statusFilter);
  }, [data?.items, statusFilter]);

  const selectableCeoItems = useMemo(
    () => filteredItems.filter((item) => item.canCeoAdopt),
    [filteredItems]
  );

  const allSelected =
    selectableCeoItems.length > 0 && selectableCeoItems.every((item) => selected.has(item.userId));

  const toggleAll = () => {
    if (allSelected) {
      setSelected(new Set());
    } else {
      setSelected(new Set(selectableCeoItems.map((item) => item.userId)));
    }
  };

  const toggleOne = (userId: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  };

  const handleManagerSubmit = async (userId: string) => {
    const draft = drafts[userId];
    if (!draft?.feedback.trim() || !fyId) return;
    const wasReturned =
      data?.items.find((item) => item.userId === userId)?.status === "ReturnedForAmendments";
    setSubmittingId(userId);
    setError(null);
    try {
      await apiJson(`/api/act/performance-decisions/${userId}/submit`, {
        method: "POST",
        body: JSON.stringify({
          fiscalYearId: fyId,
          reviewPhase,
          decision: draft.decision,
          feedback: draft.feedback.trim()
        })
      });
      await load();
      if (wasReturned) setStatusFilter("ManagerSubmitted");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubmittingId(null);
    }
  };

  const handleCeoAdopt = async (userIds: string[]) => {
    if (!fyId || userIds.length === 0) return;
    setBatchWorking(true);
    setError(null);
    try {
      await apiJson("/api/act/performance-decisions/batch/adopt", {
        method: "POST",
        body: JSON.stringify({
          fiscalYearId: fyId,
          reviewPhase,
          userIds,
          comments: batchComments.trim() || undefined
        })
      });
      setBatchComments("");
      setReturnMode(false);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBatchWorking(false);
    }
  };

  const handleCeoReturn = async (e: FormEvent) => {
    e.preventDefault();
    if (!fyId || selected.size === 0) return;
    const entries = [...selected].map((userId) => ({
      userId,
      comments: (perEmployeeComments[userId] ?? batchComments).trim()
    }));
    if (entries.some((entry) => !entry.comments)) {
      setError("Comments are required for each employee when returning for amendments.");
      return;
    }
    setBatchWorking(true);
    setError(null);
    try {
      await apiJson("/api/act/performance-decisions/batch/return", {
        method: "POST",
        body: JSON.stringify({ fiscalYearId: fyId, reviewPhase, entries })
      });
      setBatchComments("");
      setPerEmployeeComments({});
      setReturnMode(false);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBatchWorking(false);
    }
  };

  if (!me || !roleHasAtLeast(me.role, "Manager")) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
        <p className="font-medium">Access restricted</p>
        <p className="text-sm">Only Manager and CEO roles can manage Act performance decisions.</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {showWorkflowHelp ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <h3 className="font-semibold text-emerald-950">
            {REVIEW_PHASE_LABEL[reviewPhase]} workflow
          </h3>
          <ol className="mt-2 grid gap-2 text-sm text-emerald-900 sm:grid-cols-2 lg:grid-cols-4">
            <li className="rounded-lg border border-emerald-200 bg-white/70 px-3 py-2">
              <span className="font-semibold">1 · Manager</span> — Review {data?.scoreViewLabel ?? "moderated"} scores,
              choose Reward, IDP, or PIP, and provide feedback. The CEO performs this step for managers.
            </li>
            <li className="rounded-lg border border-emerald-200 bg-white/70 px-3 py-2">
              <span className="font-semibold">2 · CEO</span> — Adopt results or return for amendments with comments.
            </li>
            <li className="rounded-lg border border-orange-200 bg-orange-50/80 px-3 py-2">
              <span className="font-semibold">3 · Manager (returned)</span> — Review CEO comments, revise decision/feedback,
              and resubmit.
            </li>
            <li className="rounded-lg border border-emerald-200 bg-white/70 px-3 py-2">
              <span className="font-semibold">4 · Employee</span> — Receives the adopted decision by email from the CEO.
            </li>
          </ol>
          <div className="mt-3 flex flex-wrap gap-2 text-xs">
            {DECISION_BANDS.map((band) => (
              <span
                key={band.decision}
                className={`rounded-full px-2.5 py-1 font-semibold ${DECISION_TONE[band.decision]}`}
              >
                {band.label}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">Fiscal year</span>
          <select
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            value={fyId}
            onChange={(e) => handleFyChange(e.target.value)}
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
          <span className="mb-1 block font-medium text-slate-700">Department</span>
          <select
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            value={departmentId}
            onChange={(e) => setDepartmentId(e.target.value)}
          >
            <option value="">All departments</option>
            {departments.map((dept) => (
              <option key={dept.id} value={dept.id}>
                {dept.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">Status</span>
          <select
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
          >
            <option value="all">All statuses</option>
            <option value="PendingManager">Awaiting manager</option>
            <option value="ManagerSubmitted">Awaiting CEO</option>
            <option value="ReturnedForAmendments">Returned for amendments</option>
            <option value="CeoApproved">CEO adopted</option>
          </select>
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
          <p className="text-slate-500">Awaiting manager</p>
          <p className="text-xl font-semibold tabular-nums">{counts.awaitingManager}</p>
        </div>
        <div className="rounded-lg border border-orange-200 bg-orange-50 p-3 text-sm">
          <p className="text-orange-800">Returned for amendments</p>
          <p className="text-xl font-semibold tabular-nums text-orange-950">{counts.returnedForAmendments}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
          <p className="text-slate-500">Awaiting CEO</p>
          <p className="text-xl font-semibold tabular-nums">{counts.awaitingCeo}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
          <p className="text-slate-500">CEO adopted</p>
          <p className="text-xl font-semibold tabular-nums">{counts.adopted}</p>
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-3 text-sm">
          <p className="text-slate-500">{isCeo ? "Your pending actions" : "Your manager actions"}</p>
          <p className="text-xl font-semibold tabular-nums">
            {isCeo ? counts.myCeoActions + counts.myManagerActions : counts.myManagerActions}
          </p>
        </div>
      </div>

      {isManager && returnedItems.length > 0 ? (
        <section className="rounded-xl border border-orange-300 bg-orange-50 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h4 className="font-semibold text-orange-950">
                {returnedItems.length} decision{returnedItems.length === 1 ? "" : "s"} returned for amendments
              </h4>
              <p className="mt-1 text-sm text-orange-900">
                Review the CEO&apos;s comments below, update the Reward/IDP/PIP decision and manager feedback if needed, then
                resubmit to the CEO.
              </p>
            </div>
            <button
              type="button"
              className="rounded-lg border border-orange-400 bg-white px-3 py-2 text-sm font-semibold text-orange-900 hover:bg-orange-100"
              onClick={() => setStatusFilter("ReturnedForAmendments")}
            >
              Show returned only
            </button>
          </div>
          <ul className="mt-3 space-y-2">
            {returnedItems.map((item) => (
              <li
                key={item.userId}
                className="rounded-lg border border-orange-200 bg-white/90 px-3 py-2 text-sm text-orange-950"
              >
                <p className="font-medium">{item.userName}</p>
                {item.ceoComments ? (
                  <p className="mt-1 text-orange-900">
                    <span className="font-semibold">CEO comments:</span> {item.ceoComments}
                  </p>
                ) : null}
                {item.amendmentRequestedBy ? (
                  <p className="mt-1 text-xs text-orange-700">
                    Returned by {item.amendmentRequestedBy.name}
                    {item.amendmentRequestedAt
                      ? ` · ${new Date(item.amendmentRequestedAt).toLocaleDateString()}`
                      : ""}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {error ? <p className="text-sm text-rose-700">{error}</p> : null}

      {isCeo && selectableCeoItems.length > 0 ? (
        <div className="rounded-xl border border-violet-200 bg-violet-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="font-semibold text-violet-950">CEO batch actions</h4>
              <p className="text-sm text-violet-800">
                Select employees awaiting adoption. Adopt confirms moderated results; return sends back to the manager.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="rounded-lg border border-violet-300 bg-white px-3 py-2 text-sm font-medium text-violet-900 hover:bg-violet-100 disabled:opacity-50"
                disabled={batchWorking || selected.size === 0 || returnMode}
                onClick={() => void handleCeoAdopt([...selected])}
              >
                {batchWorking ? "Working…" : `Adopt selected (${selected.size})`}
              </button>
              <button
                type="button"
                className="rounded-lg border border-orange-300 bg-white px-3 py-2 text-sm font-medium text-orange-900 hover:bg-orange-100 disabled:opacity-50"
                disabled={batchWorking || selected.size === 0}
                onClick={() => setReturnMode((value) => !value)}
              >
                {returnMode ? "Cancel return" : `Return for amendments (${selected.size})`}
              </button>
            </div>
          </div>
          {returnMode ? (
            <form className="mt-4 space-y-3" onSubmit={handleCeoReturn}>
              <label className="block text-sm">
                <span className="font-medium text-violet-900">Batch comments (applied when per-employee comment is empty)</span>
                <textarea
                  className="mt-1 w-full rounded-lg border border-violet-200 px-3 py-2 text-sm"
                  rows={2}
                  value={batchComments}
                  onChange={(e) => setBatchComments(e.target.value)}
                  placeholder="Optional shared comments for all selected employees"
                />
              </label>
              {[...selected].map((userId) => {
                const item = data?.items.find((row) => row.userId === userId);
                if (!item) return null;
                return (
                  <label key={userId} className="block text-sm">
                    <span className="font-medium text-violet-900">Comments for {item.userName}</span>
                    <textarea
                      className="mt-1 w-full rounded-lg border border-violet-200 px-3 py-2 text-sm"
                      rows={2}
                      value={perEmployeeComments[userId] ?? ""}
                      onChange={(e) =>
                        setPerEmployeeComments((prev) => ({ ...prev, [userId]: e.target.value }))
                      }
                      placeholder={batchComments.trim() || "Required if no batch comment"}
                      required={!batchComments.trim()}
                    />
                  </label>
                );
              })}
              <button
                type="submit"
                className="rounded-lg bg-orange-600 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
                disabled={batchWorking || selected.size === 0}
              >
                {batchWorking ? "Returning…" : "Return selected for amendments"}
              </button>
            </form>
          ) : (
            <label className="mt-3 block text-sm">
              <span className="font-medium text-violet-900">Optional message included in adoption email</span>
              <textarea
                className="mt-1 w-full rounded-lg border border-violet-200 px-3 py-2 text-sm"
                rows={2}
                value={batchComments}
                onChange={(e) => setBatchComments(e.target.value)}
                placeholder="Optional note from the CEO to employees"
              />
            </label>
          )}
        </div>
      ) : null}

      {loading ? (
        <p className="text-sm text-slate-600">Loading performance decisions…</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
          <table className="w-full min-w-[1100px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                {isCeo ? (
                  <th className="px-3 py-2">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={toggleAll}
                      aria-label="Select all awaiting CEO"
                      disabled={selectableCeoItems.length === 0}
                    />
                  </th>
                ) : null}
                <th className="px-3 py-2">Employee</th>
                <th className="px-3 py-2">Department</th>
                <th className="px-3 py-2 text-right">Self ({data?.scoreViewLabel ?? "score"})</th>
                <th className="px-3 py-2 text-right">Moderated</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2">Decision</th>
                <th className="px-3 py-2">Manager feedback</th>
                <th className="px-3 py-2">CEO / actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={isCeo ? 9 : 8} className="px-4 py-8 text-center text-slate-500">
                    No employees match the current filters.
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const draft = drafts[item.userId] ?? {
                    decision: item.suggestedDecision,
                    feedback: item.managerFeedback ?? ""
                  };
                  const scoreTone =
                    item.suggestedDecision === "PIP"
                      ? "text-rose-700 font-semibold"
                      : item.suggestedDecision === "IDP"
                        ? "text-sky-800 font-semibold"
                        : "text-emerald-800 font-semibold";

                  return (
                    <tr
                      key={item.userId}
                      className={`border-b align-top ${
                        item.processingFrozen
                          ? "border-amber-200 bg-amber-50/50"
                          : item.status === "ReturnedForAmendments"
                            ? "border-orange-200 bg-orange-50/40"
                            : "border-slate-100"
                      }`}
                    >
                      {isCeo ? (
                        <td className="px-3 py-3">
                          {item.canCeoAdopt ? (
                            <input
                              type="checkbox"
                              checked={selected.has(item.userId)}
                              onChange={() => toggleOne(item.userId)}
                              aria-label={`Select ${item.userName}`}
                            />
                          ) : null}
                        </td>
                      ) : null}
                      <td className="px-3 py-3 font-medium text-slate-900">
                        {item.userName}
                        {item.processingFrozen ? (
                          <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
                            Inactive · frozen
                          </span>
                        ) : null}
                        {reviewPhase === "YearEnd" && item.midYearDecision?.managerDecision ? (
                          <span
                            className={`ml-2 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                              item.midYearDecision.status === "CeoApproved"
                                ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                                : "border-amber-300 bg-amber-50 text-amber-900"
                            }`}
                          >
                            Half-year: {DECISION_LABEL[item.midYearDecision.managerDecision]}
                            {item.midYearDecision.status === "CeoApproved" ? " · CEO adopted" : ""}
                          </span>
                        ) : null}
                        {reviewPhase === "YearEnd" && !item.midYearDecision?.managerDecision ? (
                          <span className="ml-2 rounded-full border border-rose-300 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-900">
                            No half-year decision
                          </span>
                        ) : null}
                        {item.suggestedDecision ? (
                          <span
                            className={`ml-2 rounded-full px-2 py-0.5 text-[10px] font-semibold ${DECISION_TONE[item.suggestedDecision]}`}
                          >
                            Suggests {DECISION_LABEL[item.suggestedDecision]}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-3 py-3 text-slate-600">{item.department}</td>
                      <td className="px-3 py-3 text-right tabular-nums">{fmtScore(item.selfCumulativeScore)}</td>
                      <td className={`px-3 py-3 text-right tabular-nums ${scoreTone}`}>
                        {fmtScore(item.moderatedCumulativeScore)}
                      </td>
                      <td className="px-3 py-3">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS_TONE[item.status]}`}>
                          {STATUS_LABEL[item.status]}
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        {reviewPhase === "YearEnd" && item.midYearDecision?.status !== "CeoApproved" ? (
                          <p className="mb-2 rounded-lg border-2 border-amber-400 bg-amber-50 px-2 py-1.5 text-xs text-amber-950">
                            Half-year decision must be CEO-adopted before year-end can be submitted or adopted.
                          </p>
                        ) : null}
                        {item.canManagerSubmit ? (
                          <div className="space-y-2">
                            <select
                              className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                              value={draft.decision}
                              onChange={(e) =>
                                setDrafts((prev) => ({
                                  ...prev,
                                  [item.userId]: {
                                    ...draft,
                                    decision: e.target.value as PerformanceDecisionType
                                  }
                                }))
                              }
                            >
                              <option value="REWARD">{DECISION_LABEL.REWARD}</option>
                              <option value="IDP">{DECISION_LABEL.IDP}</option>
                              <option value="PIP">{DECISION_LABEL.PIP}</option>
                            </select>
                          </div>
                        ) : item.managerDecision ? (
                          <span className="text-slate-800">{DECISION_LABEL[item.managerDecision]}</span>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 max-w-xs">
                        {item.status === "ReturnedForAmendments" && item.ceoComments ? (
                          <div className="mb-3 rounded-lg border border-orange-300 bg-orange-50 px-3 py-2 text-xs text-orange-950">
                            <p className="font-semibold uppercase tracking-wide">CEO return comments</p>
                            <p className="mt-1 whitespace-pre-wrap">{item.ceoComments}</p>
                            {item.amendmentRequestedBy ? (
                              <p className="mt-2 text-orange-700">
                                — {item.amendmentRequestedBy.name}
                                {item.amendmentRequestedAt
                                  ? ` · ${new Date(item.amendmentRequestedAt).toLocaleDateString()}`
                                  : ""}
                              </p>
                            ) : null}
                          </div>
                        ) : null}
                        {item.canManagerSubmit ? (
                          <>
                            <p className="mb-1 text-xs font-medium text-slate-600">
                              {item.status === "ReturnedForAmendments"
                                ? "Revise feedback and resubmit"
                                : isCeo
                                  ? "CEO feedback (manager step for this manager)"
                                  : "Manager feedback"}
                            </p>
                            <textarea
                              className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                              rows={3}
                              value={draft.feedback}
                              onChange={(e) =>
                                setDrafts((prev) => ({
                                  ...prev,
                                  [item.userId]: { ...draft, feedback: e.target.value }
                                }))
                              }
                              placeholder={
                                item.status === "ReturnedForAmendments"
                                  ? "Address CEO comments in your updated feedback"
                                  : "Required manager feedback for the employee"
                              }
                            />
                          </>
                        ) : (
                          <p className="whitespace-pre-wrap text-slate-700">{item.managerFeedback ?? "—"}</p>
                        )}
                      </td>
                      <td className="px-3 py-3">
                        {item.canManagerSubmit ? (
                          <button
                            type="button"
                            className={
                              item.status === "ReturnedForAmendments"
                                ? "rounded-lg bg-orange-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-700 disabled:opacity-50"
                                : "rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                            }
                            disabled={submittingId === item.userId || !draft.feedback.trim()}
                            onClick={() => void handleManagerSubmit(item.userId)}
                          >
                            {submittingId === item.userId
                              ? "Submitting…"
                              : item.status === "ReturnedForAmendments"
                                ? "Resubmit to CEO"
                                : isCeo
                                  ? "Submit for adoption"
                                  : "Submit to CEO"}
                          </button>
                        ) : null}
                        {item.canCeoAdopt && isCeo ? (
                          <button
                            type="button"
                            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                            disabled={batchWorking}
                            onClick={() => void handleCeoAdopt([item.userId])}
                          >
                            Adopt
                          </button>
                        ) : null}
                        {item.status === "CeoApproved" && item.ceoApprovedBy ? (
                          <div className="space-y-1">
                            <p className="text-xs text-slate-500">
                              Adopted by {item.ceoApprovedBy.name}
                              {item.ceoApprovedAt
                                ? ` · ${new Date(item.ceoApprovedAt).toLocaleDateString()}`
                                : ""}
                            </p>
                            <Link
                              href={`/staff/act?fiscalYearId=${encodeURIComponent(fyId)}&userId=${encodeURIComponent(item.userId)}&reviewPhase=${reviewPhase}`}
                              className="text-xs font-semibold text-emerald-700 hover:underline"
                            >
                              View adopted scorecard
                            </Link>
                          </div>
                        ) : null}
                        {item.managerSubmittedBy && item.status !== "PendingManager" ? (
                          <p className="mt-1 text-xs text-slate-500">
                            Manager: {item.managerSubmittedBy.name}
                          </p>
                        ) : null}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
