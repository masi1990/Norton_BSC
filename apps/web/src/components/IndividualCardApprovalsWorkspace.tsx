"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { apiJson } from "@/lib/api";
import { normalizeAppRole, roleHasAtLeast } from "@/lib/app-roles";
import { refreshNavBadges } from "@/lib/refreshNavBadges";
import { tabPanelProps } from "@/lib/accessibleTabs";
import {
  formatSignatureDate,
  type IndividualCardSignatureRecord,
  SignatureImage,
  signatureStatusLabel,
  signatureStatusTone
} from "@/components/DigitalSignaturePad";
import { ApprovalWorkflowSteps } from "@/components/IndividualCardSignatureSection";
import { CascadeHelpCallout } from "@/components/CascadeHelpCallout";
import { SectionJumpNav } from "@/components/SectionJumpNav";
import { WorkspaceTabNav } from "@/components/WorkspaceTabNav";
import {
  NotificationsList,
  useNotificationSummary
} from "@/components/NotificationsPanel";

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
type ActionNotice = { kind: "success"; message: string } | null;
type CardApprovalsTab = "notifications" | "approvals";
type ModeratedPhaseFilter = "all" | "MidYear" | "YearEnd";
type PortalAccent = "plan" | "check";

export type IndividualCardApprovalsMode = "plan" | "moderated";

const MODE_CONFIG = {
  plan: {
    basePath: "/individual-card-approvals",
    idPrefix: "individual-card-approvals",
    title: "Individual card approvals (Plan)",
    description:
      "Review signed individual plan cards — KPI weights and targets from the Individual Card page. Employee signs first; manager and CEO approve in sequence.",
    accent: "plan" as PortalAccent,
    cascadeVariant: "plan" as const,
    approvalsTabLabel: "Plan card approvals",
    queueHeading: "Signed plan cards",
    emptyMessage: "No signed individual plan cards match this filter.",
    loadingMessage: "Loading plan card approvals…",
    cardNoun: "plan card",
    showNotificationsTab: true,
    showReviewPeriodFilter: false
  },
  moderated: {
    basePath: "/staff/check/approvals",
    idPrefix: "moderated-scorecard-approvals",
    title: "Moderated scorecard approvals",
    description:
      "Review employee acceptance of moderated performance on the Individual moderated scorecard — half-year (M1–6) and year-end. Separate from plan card sign-off.",
    accent: "check" as PortalAccent,
    cascadeVariant: "check" as const,
    approvalsTabLabel: "Moderated approvals",
    queueHeading: "Signed moderated scorecards",
    emptyMessage: "No signed moderated scorecards match this filter.",
    loadingMessage: "Loading moderated scorecard approvals…",
    cardNoun: "moderated scorecard",
    showNotificationsTab: false,
    showReviewPeriodFilter: true
  }
} as const;

function cardHref(
  mode: IndividualCardApprovalsMode,
  item: ReviewResponse["items"][number],
  fyId: string
): string {
  if (mode === "plan") {
    return `/individual-scorecard?userId=${item.userId}&fyId=${fyId}&from=approvals`;
  }
  const reviewPhase = item.reviewPhase === "MidYear" ? "MidYear" : "YearEnd";
  return `/staff/check?userId=${item.userId}&fiscalYearId=${fyId}&reviewPhase=${reviewPhase}&from=approvals`;
}

function buildReviewParams(
  mode: IndividualCardApprovalsMode,
  yearId: string,
  moderatedPhase: ModeratedPhaseFilter
): URLSearchParams {
  const params = new URLSearchParams({ fiscalYearId: yearId });
  if (mode === "plan") {
    params.set("signatureScope", "Plan");
    return params;
  }
  if (moderatedPhase === "MidYear" || moderatedPhase === "YearEnd") {
    params.set("reviewPhase", moderatedPhase);
  }
  return params;
}

function filterItemsForMode(
  mode: IndividualCardApprovalsMode,
  items: ReviewResponse["items"],
  moderatedPhase: ModeratedPhaseFilter
): ReviewResponse["items"] {
  if (mode === "plan") {
    return items.filter((item) => !item.reviewPhase);
  }
  const moderated = items.filter((item) => item.reviewPhase != null);
  if (moderatedPhase === "all") return moderated;
  return moderated.filter((item) => item.reviewPhase === moderatedPhase);
}

export function IndividualCardApprovalsWorkspace({ mode }: { mode: IndividualCardApprovalsMode }) {
  const config = MODE_CONFIG[mode];
  const searchParams = useSearchParams();
  const router = useRouter();
  const [me, setMe] = useState<Me | null>(null);
  const [fys, setFys] = useState<Fy[]>([]);
  const [fyId, setFyId] = useState("");
  const [rawItems, setRawItems] = useState<ReviewResponse["items"]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilterOption>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [approvingId, setApprovingId] = useState<string | null>(null);
  const [returningId, setReturningId] = useState<string | null>(null);
  const [closingId, setClosingId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [returnTargetId, setReturnTargetId] = useState<string | null>(null);
  const [returnComments, setReturnComments] = useState("");
  const [moderatedPhaseFilter, setModeratedPhaseFilter] = useState<ModeratedPhaseFilter>("all");
  const [actionNotice, setActionNotice] = useState<ActionNotice>(null);
  const [notificationsRefreshKey, setNotificationsRefreshKey] = useState(0);

  const { summary: notificationSummary, reload: reloadNotificationSummary } = useNotificationSummary(
    fyId || undefined
  );

  const items = useMemo(
    () => filterItemsForMode(mode, rawItems, moderatedPhaseFilter),
    [mode, rawItems, moderatedPhaseFilter]
  );

  const activeTab = useMemo((): CardApprovalsTab => {
    if (!config.showNotificationsTab) return "approvals";
    return searchParams.get("tab") === "notifications" ? "notifications" : "approvals";
  }, [config.showNotificationsTab, searchParams]);

  const setActiveTab = useCallback(
    (tab: CardApprovalsTab) => {
      const params = new URLSearchParams(searchParams.toString());
      if (tab === "approvals") params.delete("tab");
      else params.set("tab", "notifications");
      const qs = params.toString();
      router.replace(qs ? `${config.basePath}?${qs}` : config.basePath, { scroll: false });
    },
    [config.basePath, router, searchParams]
  );

  const load = useCallback(
    async (yearId: string, phase: ModeratedPhaseFilter) => {
      if (!yearId) {
        setRawItems([]);
        return;
      }
      setError(null);
      try {
        const params = buildReviewParams(mode, yearId, phase);
        const data = await apiJson<ReviewResponse>(
          `/api/individual-card-signatures/review?${params.toString()}`
        );
        setRawItems(data.items);
      } catch (e) {
        setRawItems([]);
        setError((e as Error).message);
      }
    },
    [mode]
  );

  const loadSilently = useCallback(
    async (yearId: string, phase: ModeratedPhaseFilter) => {
      if (!yearId) return;
      try {
        const params = buildReviewParams(mode, yearId, phase);
        const data = await apiJson<ReviewResponse>(
          `/api/individual-card-signatures/review?${params.toString()}`
        );
        setRawItems(data.items);
      } catch {
        // Keep the current list visible during background refresh.
      }
    },
    [mode]
  );

  const refreshAfterAction = useCallback(async () => {
    await loadSilently(fyId, moderatedPhaseFilter);
    await reloadNotificationSummary();
    setNotificationsRefreshKey((key) => key + 1);
    refreshNavBadges();
  }, [fyId, loadSilently, moderatedPhaseFilter, reloadNotificationSummary]);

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
        const urlFyId = searchParams.get("fyId") ?? searchParams.get("fiscalYearId");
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
    void load(fyId, moderatedPhaseFilter);
  }, [fyId, load, moderatedPhaseFilter]);

  useEffect(() => {
    if (!actionNotice) return;
    const timer = window.setTimeout(() => setActionNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [actionNotice]);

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

  const tabsWithHints = useMemo(
    () =>
      [
        { key: "approvals" as const, label: config.approvalsTabLabel },
        ...(config.showNotificationsTab
          ? [{ key: "notifications" as const, label: "Notifications" }]
          : [])
      ].map((tab) => ({
        ...tab,
        hint:
          tab.key === "notifications"
            ? notificationSummary?.unreadTotal
              ? String(notificationSummary.unreadTotal)
              : undefined
            : counts.myActions > 0
              ? String(counts.myActions)
              : undefined
      })),
    [config.approvalsTabLabel, config.showNotificationsTab, counts.myActions, notificationSummary?.unreadTotal]
  );

  const approvalJumpSections = useMemo(
    () => [
      { id: "card-approval-stats", label: "Summary" },
      { id: "card-approval-filters", label: "Filters" },
      { id: "card-approval-queue", label: config.queueHeading, badge: String(filteredItems.length) }
    ],
    [config.queueHeading, filteredItems.length]
  );

  const handleApprove = async (item: ReviewResponse["items"][number]) => {
    setApprovingId(item.id);
    setError(null);
    try {
      const updated = await apiJson<ReviewResponse["items"][number]>(
        `/api/individual-card-signatures/${item.id}/approve`,
        { method: "POST" }
      );
      const employeeName = item.user?.name ?? item.employeeSignedName;
      setActionNotice({
        kind: "success",
        message:
          updated.status === "ManagerApproved"
            ? `Approved ${employeeName}'s ${config.cardNoun} — it now awaits CEO approval.`
            : `Approved ${employeeName}'s ${config.cardNoun} — fully approved.`
      });
      await refreshAfterAction();
      setActiveTab("approvals");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setApprovingId(null);
    }
  };

  const handleCloseAndApprove = async (item: ReviewResponse["items"][number]) => {
    setClosingId(item.id);
    setError(null);
    try {
      await apiJson<ReviewResponse["items"][number]>(
        `/api/individual-card-signatures/${item.id}/close-and-approve`,
        { method: "POST" }
      );
      const employeeName = item.user?.name ?? item.employeeSignedName;
      setActionNotice({
        kind: "success",
        message: `Closed and approved ${employeeName}'s ${config.cardNoun} after amendments.`
      });
      await refreshAfterAction();
      setActiveTab("approvals");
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
      setReturnTargetId(null);
      setReturnComments("");
      setActionNotice({
        kind: "success",
        message: `${mode === "plan" ? "Plan card" : "Moderated scorecard"} sent back to the employee for amendments.`
      });
      await refreshAfterAction();
      setActiveTab("approvals");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setReturningId(null);
    }
  };

  if (loading) {
    return <p className="text-sm text-slate-600">{config.loadingMessage}</p>;
  }

  if (!me || !roleHasAtLeast(me.role, "Manager")) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
        <p className="font-medium">Access restricted</p>
        <p className="text-sm">
          Only Manager and CEO roles can review signed{" "}
          {mode === "plan" ? "individual plan cards" : "moderated scorecards"}.
        </p>
      </div>
    );
  }

  const role = normalizeAppRole(me.role);

  return (
    <div className="space-y-6">
      {actionNotice ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <p className="font-medium">{actionNotice.message}</p>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              aria-label="Dismiss notification"
              className="rounded text-emerald-700 transition hover:text-emerald-950"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      ) : null}

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        {mode === "moderated" ? (
          <Link
            href={`/staff/check${fyId ? `?fiscalYearId=${encodeURIComponent(fyId)}` : ""}`}
            className="mb-2 inline-flex items-center gap-1 text-sm font-medium text-amber-800 hover:text-amber-950 hover:underline"
          >
            ← Individual moderated scorecard
          </Link>
        ) : null}
        <h1 className="text-2xl font-semibold text-slate-900">{config.title}</h1>
        <p className="mt-2 text-sm text-slate-600">{config.description}</p>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {mode === "plan" ? (
            <>
              <Link
                href={`/staff/check/approvals${fyId ? `?fyId=${encodeURIComponent(fyId)}` : ""}`}
                className="font-medium text-amber-800 underline hover:text-amber-900"
              >
                Moderated scorecard approvals →
              </Link>
              <Link
                href="/corporate-card-approvals"
                className="font-medium text-cyan-800 underline hover:text-cyan-900"
              >
                Corporate card approvals →
              </Link>
            </>
          ) : (
            <>
              <Link
                href={`/individual-card-approvals${fyId ? `?fyId=${encodeURIComponent(fyId)}` : ""}`}
                className="font-medium text-indigo-800 underline hover:text-indigo-900"
              >
                Individual card approvals (Plan) →
              </Link>
              <Link
                href="/corporate-card-approvals"
                className="font-medium text-cyan-800 underline hover:text-cyan-900"
              >
                Corporate card approvals →
              </Link>
            </>
          )}
        </div>
        <CascadeHelpCallout variant={config.cascadeVariant} className="mt-3" />
      </section>

      {config.showNotificationsTab ? (
        <WorkspaceTabNav
          tabs={tabsWithHints}
          active={activeTab}
          onChange={(key) => setActiveTab(key as CardApprovalsTab)}
          ariaLabel={config.title}
          idPrefix={config.idPrefix}
          showPanel={false}
          accent={config.accent}
        />
      ) : null}

      <div {...tabPanelProps(config.idPrefix, activeTab)} className="space-y-6">
        {activeTab === "notifications" ? (
          <>
            <section className="rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-white p-5 shadow-sm">
              <p className="text-xs font-semibold uppercase tracking-wide text-indigo-800">Activity · Plan</p>
              <h2 className="mt-1 text-lg font-semibold text-slate-900">Notifications</h2>
              <p className="mt-2 text-sm text-slate-600">
                Plan card signings, approvals, and returns. For moderated scorecard activity, open{" "}
                <Link href="/notifications" className="font-medium text-indigo-800 underline">
                  notifications
                </Link>{" "}
                or{" "}
                <Link href="/staff/check/approvals" className="font-medium text-amber-800 underline">
                  moderated scorecard approvals
                </Link>
                .
              </p>
              <p className="mt-3 text-sm">
                <Link href="/notifications" className="font-medium text-indigo-800 underline hover:text-indigo-900">
                  Open full notifications inbox →
                </Link>
              </p>
              <CascadeHelpCallout variant="plan" className="mt-4" />
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
              <NotificationsList
                refreshToken={notificationsRefreshKey}
                onChanged={() => {
                  void reloadNotificationSummary();
                  refreshNavBadges();
                }}
              />
            </section>
          </>
        ) : (
          <>
            <SectionJumpNav sections={approvalJumpSections} accent={config.accent} />

            <section
              id="card-approval-stats"
              className="scroll-mt-24 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
              tabIndex={-1}
            >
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

            <section
              id="card-approval-filters"
              className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              tabIndex={-1}
            >
              <div className="mb-4">
                <ApprovalWorkflowSteps
                  status={
                    counts.myActions > 0 ? (role === "CEO" ? "ManagerApproved" : "EmployeeSigned") : "CeoApproved"
                  }
                />
              </div>
              <div
                className={`grid gap-3 ${config.showReviewPeriodFilter ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}
              >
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
                {config.showReviewPeriodFilter ? (
                  <label className="text-sm">
                    <span className="mb-1 block text-slate-700">Review period</span>
                    <select
                      className="w-full rounded-md border border-slate-300 px-3 py-2"
                      value={moderatedPhaseFilter}
                      onChange={(e) => setModeratedPhaseFilter(e.target.value as ModeratedPhaseFilter)}
                    >
                      <option value="all">All moderated periods</option>
                      <option value="MidYear">Half-year moderated (M1–6)</option>
                      <option value="YearEnd">Year-end moderated</option>
                    </select>
                  </label>
                ) : null}
                <label className="text-sm">
                  <span className="mb-1 block text-slate-700">Status</span>
                  <select
                    className="w-full rounded-md border border-slate-300 px-3 py-2"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value as StatusFilterOption)}
                  >
                    <option value="all">All signed</option>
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

            <section
              id="card-approval-queue"
              className="scroll-mt-24 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
              tabIndex={-1}
            >
              <h2 className="text-lg font-semibold text-slate-900">
                {config.queueHeading} ({filteredItems.length})
              </h2>
              {filteredItems.length === 0 ? (
                <p className="mt-3 text-sm text-slate-600">{config.emptyMessage}</p>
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
                              {item.signatureScopeLabel ?? (mode === "plan" ? "Individual Card (Plan)" : "Moderated")} ·{" "}
                              {item.departmentName ?? item.user?.department ?? "—"} · FY{" "}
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
                                onClick={() => void handleCloseAndApprove(item)}
                                disabled={closingId === item.id || approvingId === item.id}
                                className="rounded-md bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-900 disabled:opacity-50"
                              >
                                {closingId === item.id ? "Closing…" : "Close and approve"}
                              </button>
                            ) : null}
                            {canApprove ? (
                              <button
                                type="button"
                                onClick={() => void handleApprove(item)}
                                disabled={approvingId === item.id || closingId === item.id}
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
                              href={cardHref(mode, item, fyId)}
                              className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100"
                            >
                              {mode === "plan" ? "Open plan card" : "Open moderated scorecard"}
                            </Link>
                          </div>
                        </div>
                        {expanded ? (
                          <div className="border-t border-slate-200 bg-white p-4">
                            <div className="grid gap-4 md:grid-cols-3">
                              <div>
                                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                                  Employee signature
                                </p>
                                <p className="mt-1 text-sm font-medium text-slate-900">{item.employeeSignedName}</p>
                                <p className="text-sm text-slate-600">{item.departmentName}</p>
                                <p className="mt-1 text-xs text-slate-600">
                                  {formatSignatureDate(item.employeeSignedAt)}
                                </p>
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
                                    <p className="text-xs text-slate-600">
                                      {formatSignatureDate(item.managerApprovedAt)}
                                    </p>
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
          </>
        )}
      </div>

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
              The employee will be able to edit and must sign again before you can close and approve.
            </p>
            <label className="mt-4 block text-sm">
              <span className="mb-1 block font-medium text-slate-700">Comments for the employee</span>
              <textarea
                className="min-h-28 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                value={returnComments}
                onChange={(e) => setReturnComments(e.target.value)}
                placeholder={
                  mode === "plan"
                    ? "Describe what needs to change on this individual plan card…"
                    : "Describe what needs to change on this moderated scorecard acceptance…"
                }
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