"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { apiJson } from "@/lib/api";
import { SectionJumpNav } from "@/components/SectionJumpNav";
import { ListPanel } from "@/components/ListPanel";
import { portalChipClass } from "@/lib/portalButtonStyles";

import { isModeratedSignatureScope, type SignatureScope } from "@/lib/signatureScope";

export type AppNotificationType =
  | "ReviewSubmitted"
  | "ReviewClosed"
  | "ReviewReopened"
  | "ReviewComment"
  | "ReviewUpdated"
  | "IndividualCardSigned"
  | "IndividualCardReturnedForAmendments"
  | "IndividualCardManagerApproved"
  | "IndividualCardCeoApproved"
  | "IndividualCardAmendmentsAddressed"
  | "ScorecardSubmitted"
  | "ScorecardModerated"
  | "ScorecardApproved"
  | "ActPerformanceManagerSubmitted"
  | "ActPerformanceCeoApproved"
  | "ActPerformanceReturnedForAmendments"
  | "StandardsProgressUpdated";

export type AppNotification = {
  id: string;
  type: AppNotificationType;
  title: string;
  message: string;
  reviewId: string | null;
  scorecardId: string | null;
  departmentKpiId: string | null;
  individualCardSignatureId: string | null;
  individualCardSignatureScope: SignatureScope | null;
  actPerformanceDecisionId: string | null;
  actorId: string | null;
  actorName: string | null;
  readAt: string | null;
  createdAt: string;
  kpiTitle: string | null;
  scorecardOwnerName: string | null;
  fiscalYearLabel: string | null;
  stage: NotificationStage;
};

export type NotificationStage = "plan" | "do" | "check" | "act";

const TYPE_LABEL: Record<AppNotificationType, string> = {
  ReviewSubmitted: "Review opened",
  ReviewClosed: "Review closed",
  ReviewReopened: "Review reopened",
  ReviewComment: "Comment",
  ReviewUpdated: "Review updated",
  IndividualCardSigned: "Card signed",
  IndividualCardReturnedForAmendments: "Amendments requested",
  IndividualCardManagerApproved: "Manager approved",
  IndividualCardCeoApproved: "CEO approved",
  IndividualCardAmendmentsAddressed: "Amendments addressed",
  ScorecardSubmitted: "KPI submitted",
  ScorecardModerated: "KPI moderated",
  ScorecardApproved: "KPI approved",
  ActPerformanceManagerSubmitted: "Decision awaiting CEO",
  ActPerformanceCeoApproved: "Performance adopted",
  ActPerformanceReturnedForAmendments: "Decision returned",
  StandardsProgressUpdated: "Standards synced"
};

const STAGE_LABEL: Record<NotificationStage, string> = {
  plan: "Plan",
  do: "Do",
  check: "Check",
  act: "Act"
};

const STAGE_STYLE: Record<NotificationStage, string> = {
  plan: "bg-violet-100 text-violet-900",
  do: "bg-blue-100 text-blue-900",
  check: "bg-purple-100 text-purple-900",
  act: "bg-emerald-100 text-emerald-900"
};

const TYPE_STYLE: Record<AppNotificationType, string> = {
  ReviewSubmitted: "bg-amber-100 text-amber-900",
  ReviewClosed: "bg-slate-200 text-slate-700",
  ReviewReopened: "bg-sky-100 text-sky-900",
  ReviewComment: "bg-indigo-100 text-indigo-900",
  ReviewUpdated: "bg-violet-100 text-violet-900",
  IndividualCardSigned: "bg-emerald-100 text-emerald-900",
  IndividualCardReturnedForAmendments: "bg-orange-100 text-orange-900",
  IndividualCardManagerApproved: "bg-teal-100 text-teal-900",
  IndividualCardCeoApproved: "bg-cyan-100 text-cyan-900",
  IndividualCardAmendmentsAddressed: "bg-lime-100 text-lime-900",
  ScorecardSubmitted: "bg-blue-100 text-blue-900",
  ScorecardModerated: "bg-purple-100 text-purple-900",
  ScorecardApproved: "bg-green-100 text-green-900",
  ActPerformanceManagerSubmitted: "bg-amber-100 text-amber-900",
  ActPerformanceCeoApproved: "bg-emerald-100 text-emerald-900",
  ActPerformanceReturnedForAmendments: "bg-orange-100 text-orange-900",
  StandardsProgressUpdated: "bg-sky-100 text-sky-900"
};

const CARD_SIGNATURE_TYPES = new Set<AppNotificationType>([
  "IndividualCardSigned",
  "IndividualCardReturnedForAmendments",
  "IndividualCardManagerApproved",
  "IndividualCardCeoApproved",
  "IndividualCardAmendmentsAddressed"
]);

const ACT_PERFORMANCE_TYPES = new Set<AppNotificationType>([
  "ActPerformanceManagerSubmitted",
  "ActPerformanceCeoApproved",
  "ActPerformanceReturnedForAmendments"
]);

const EMPLOYEE_CARD_LINK_TYPES = new Set<AppNotificationType>([
  "IndividualCardReturnedForAmendments",
  "IndividualCardManagerApproved",
  "IndividualCardCeoApproved"
]);

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

function notificationActionLink(item: AppNotification): { href: string; label: string } | null {
    if (item.actPerformanceDecisionId && ACT_PERFORMANCE_TYPES.has(item.type)) {
      if (item.type === "ActPerformanceCeoApproved") {
        return { href: "/staff/act", label: "View adopted scorecard" };
      }
      if (item.type === "ActPerformanceReturnedForAmendments") {
        return { href: "/executive?status=ReturnedForAmendments", label: "Review and resubmit" };
      }
      return { href: "/executive", label: "Open executive decisions" };
    }
  if (item.individualCardSignatureId && CARD_SIGNATURE_TYPES.has(item.type)) {
    const moderated = isModeratedSignatureScope(item.individualCardSignatureScope);
    if (EMPLOYEE_CARD_LINK_TYPES.has(item.type)) {
      return moderated
        ? { href: "/staff/check", label: "View moderated scorecard" }
        : { href: "/individual-scorecard", label: "View your plan card" };
    }
    return moderated
      ? { href: "/staff/check/approvals", label: "Moderated scorecard approvals" }
      : { href: "/individual-card-approvals", label: "Individual card approvals (Plan)" };
  }
  if (item.scorecardId) {
    if (item.type === "ScorecardModerated" || item.type === "ScorecardApproved") {
      return { href: "/staff/check", label: "View moderated scorecard" };
    }
    return { href: "/staff", label: "View scorecard" };
  }
  if (item.departmentKpiId && item.type === "StandardsProgressUpdated") {
    return { href: "/staff", label: "View synced scorecard" };
  }
  if (item.reviewId || item.scorecardId) {
    return { href: "/staff", label: "View scorecard" };
  }
  return null;
}

export function NotificationStagePill({ stage }: { stage: NotificationStage }) {
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${STAGE_STYLE[stage]}`}>
      {STAGE_LABEL[stage]}
    </span>
  );
}

export function NotificationTypePill({ type }: { type: AppNotificationType }) {
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${TYPE_STYLE[type]}`}>
      {TYPE_LABEL[type]}
    </span>
  );
}

export function KpiNotificationBadge({
  count,
  onClick
}: {
  count: number;
  onClick?: () => void;
}) {
  if (count <= 0) return null;
  const inner = (
    <span
      className="inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-white"
      title={`${count} unread notification${count === 1 ? "" : "s"}`}
    >
      {count > 99 ? "99+" : count}
    </span>
  );
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className="shrink-0">
        {inner}
      </button>
    );
  }
  return inner;
}

export function useNotificationSummary(fiscalYearId?: string) {
  const [summary, setSummary] = useState<{
    unreadTotal: number;
    byScorecard: Record<string, number>;
    byDepartmentKpi: Record<string, number>;
  } | null>(null);

  const reload = useCallback(async () => {
    try {
      const params = fiscalYearId ? `?fiscalYearId=${encodeURIComponent(fiscalYearId)}` : "";
      const data = await apiJson<{
        unreadTotal: number;
        byScorecard: Record<string, number>;
        byDepartmentKpi: Record<string, number>;
      }>(`/api/notifications/summary${params}`);
      setSummary(data);
    } catch {
      setSummary({ unreadTotal: 0, byScorecard: {}, byDepartmentKpi: {} });
    }
  }, [fiscalYearId]);

  useEffect(() => {
    queueMicrotask(() => {
      void reload();
    });
  }, [reload]);

  return { summary, reload };
}

export function NotificationsList({
  compact = false,
  limit,
  onChanged,
  refreshToken
}: {
  compact?: boolean;
  limit?: number;
  onChanged?: () => void;
  refreshToken?: number;
}) {
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [stageFilter, setStageFilter] = useState<"all" | NotificationStage>("all");
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const params = new URLSearchParams();
      if (filter === "unread") params.set("unreadOnly", "true");
      if (limit) params.set("limit", String(limit));
      const data = await apiJson<{ items: AppNotification[] }>(
        `/api/notifications?${params.toString()}`
      );
      setItems(data.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load notifications");
      setItems([]);
    }
  }, [filter, limit]);

  useEffect(() => {
    queueMicrotask(() => {
      void load();
    });
  }, [load, refreshToken]);

  const markRead = async (id: string) => {
    setBusy(true);
    try {
      await apiJson(`/api/notifications/${id}/read`, { method: "PATCH" });
      await load();
      onChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to mark as read");
    } finally {
      setBusy(false);
    }
  };

  const markAllRead = async () => {
    setBusy(true);
    try {
      await apiJson("/api/notifications/read-all", { method: "PATCH" });
      await load();
      onChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to mark all as read");
    } finally {
      setBusy(false);
    }
  };

  const unreadCount = items?.filter((item) => !item.readAt).length ?? 0;
  const stageFiltered =
    items?.filter((item) => (stageFilter === "all" ? true : item.stage === stageFilter)) ?? null;
  const visibleItems = useMemo(() => {
    if (!stageFiltered) return null;
    const q = search.trim().toLowerCase();
    if (!q) return stageFiltered;
    return stageFiltered.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.message.toLowerCase().includes(q) ||
        (item.actorName?.toLowerCase().includes(q) ?? false) ||
        (item.kpiTitle?.toLowerCase().includes(q) ?? false)
    );
  }, [stageFiltered, search]);

  const applySearch = (e: FormEvent) => {
    e.preventDefault();
    setSearch(searchDraft);
  };

  return (
    <div className={compact ? "space-y-3" : "space-y-4"}>
      {!compact ? (
        <SectionJumpNav
          accent="check"
          sections={[
            { id: "notifications-filters", label: "Filters" },
            { id: "notifications-inbox", label: "Inbox", badge: String(visibleItems?.length ?? 0) }
          ]}
        />
      ) : null}
      <div id="notifications-filters" className={compact ? "" : "scroll-mt-24"} tabIndex={compact ? undefined : -1}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={portalChipClass("check", filter === "all")}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => setFilter("unread")}
            className={portalChipClass("check", filter === "unread")}
          >
            Unread
          </button>
          {(["all", "plan", "do", "check", "act"] as const).map((stage) => (
            <button
              key={stage}
              type="button"
              onClick={() => setStageFilter(stage)}
              className={portalChipClass(
                stage === "plan"
                  ? "plan"
                  : stage === "do"
                    ? "do"
                    : stage === "check"
                      ? "check"
                      : stage === "act"
                        ? "act"
                        : "neutral",
                stageFilter === stage
              )}
            >
              {stage === "all" ? "All stages" : STAGE_LABEL[stage]}
            </button>
          ))}
        </div>
        {unreadCount > 0 ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void markAllRead()}
            className="text-xs font-medium text-indigo-700 hover:underline disabled:opacity-50"
          >
            Mark all read
          </button>
        ) : null}
      </div>
      {!compact ? (
        <form onSubmit={applySearch} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="block min-w-[12rem] flex-1 text-sm">
            <span className="font-medium text-slate-700">Search</span>
            <input
              type="search"
              className="mt-1 w-full rounded-md border-2 border-slate-300 px-3 py-2 text-sm"
              placeholder="Title, message, actor, or KPI…"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
            />
          </label>
          <button type="submit" className="rounded-md border-2 border-amber-700 bg-amber-700 px-3 py-2 text-sm font-medium text-white">
            Search
          </button>
        </form>
      ) : null}
      </div>

      <div id={compact ? undefined : "notifications-inbox"} className={compact ? "" : "scroll-mt-24"} tabIndex={compact ? undefined : -1}>
      {error ? <p className="text-xs text-rose-600">{error}</p> : null}
      {!visibleItems ? <p className="text-sm text-slate-500">Loading notifications…</p> : null}
      {visibleItems && visibleItems.length === 0 ? (
        <p className="text-sm text-slate-500">No notifications match your filters.</p>
      ) : null}
      {visibleItems && visibleItems.length > 0 && compact ? (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
          {visibleItems.map((item) => {
            const actionLink = notificationActionLink(item);
            return (
              <li
                key={item.id}
                className={`px-4 py-3 ${item.readAt ? "bg-white" : "bg-indigo-50/40"}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <NotificationStagePill stage={item.stage} />
                      <NotificationTypePill type={item.type} />
                      {!item.readAt ? (
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-indigo-700">
                          New
                        </span>
                      ) : null}
                    </div>
                    <p className="text-sm font-medium text-slate-900">{item.title}</p>
                    <p className="text-sm text-slate-700">{item.message}</p>
                  </div>
                  <span className="shrink-0 text-xs tabular-nums text-slate-400">
                    {fmtDateTime(item.createdAt)}
                  </span>
                </div>
                {actionLink ? (
                  <Link href={actionLink.href} className="mt-2 text-xs font-medium text-indigo-700 hover:underline">
                    {actionLink.label}
                  </Link>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {visibleItems && visibleItems.length > 0 && !compact ? (
        <ListPanel
          items={visibleItems}
          accent="check"
          getItemKey={(item) => item.id}
          renderItem={(item) => {
            const actionLink = notificationActionLink(item);
            return (
              <div
                className={`rounded-lg border px-4 py-3 ${
                  item.readAt ? "border-slate-200 bg-white" : "border-indigo-200 bg-indigo-50/40"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <NotificationStagePill stage={item.stage} />
                      <NotificationTypePill type={item.type} />
                      {!item.readAt ? (
                        <span className="text-[10px] font-semibold uppercase tracking-wide text-indigo-700">
                          New
                        </span>
                      ) : null}
                    </div>
                    <p className="text-sm font-medium text-slate-900">{item.title}</p>
                    <p className="text-sm text-slate-700">{item.message}</p>
                    {item.kpiTitle ? (
                      <p className="text-xs text-slate-500">
                        KPI: <span className="font-medium text-slate-700">{item.kpiTitle}</span>
                        {item.scorecardOwnerName ? ` · ${item.scorecardOwnerName}` : ""}
                      </p>
                    ) : null}
                    {item.fiscalYearLabel && !item.kpiTitle ? (
                      <p className="text-xs text-slate-500">
                        {item.fiscalYearLabel}
                        {item.scorecardOwnerName ? ` · ${item.scorecardOwnerName}` : ""}
                      </p>
                    ) : null}
                    {item.actorName ? (
                      <p className="text-xs text-slate-400">By {item.actorName}</p>
                    ) : null}
                  </div>
                  <span className="shrink-0 text-xs tabular-nums text-slate-400">
                    {fmtDateTime(item.createdAt)}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                  {actionLink ? (
                    <Link href={actionLink.href} className="font-medium text-indigo-700 hover:underline">
                      {actionLink.label}
                    </Link>
                  ) : null}
                  {!item.readAt ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void markRead(item.id)}
                      className="text-slate-600 hover:underline disabled:opacity-50"
                    >
                      Mark read
                    </button>
                  ) : null}
                </div>
              </div>
            );
          }}
        />
      ) : null}
      </div>
    </div>
  );
}
