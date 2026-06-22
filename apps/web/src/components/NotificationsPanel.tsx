"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiJson } from "@/lib/api";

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
  | "ActPerformanceReturnedForAmendments";

export type AppNotification = {
  id: string;
  type: AppNotificationType;
  title: string;
  message: string;
  reviewId: string | null;
  scorecardId: string | null;
  departmentKpiId: string | null;
  individualCardSignatureId: string | null;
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
  ActPerformanceReturnedForAmendments: "Decision returned"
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
  ActPerformanceReturnedForAmendments: "bg-orange-100 text-orange-900"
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
    if (EMPLOYEE_CARD_LINK_TYPES.has(item.type)) {
      return { href: "/individual-scorecard", label: "View your card" };
    }
    return { href: "/individual-card-approvals", label: "View card approvals" };
  }
  if (item.scorecardId) {
    if (item.type === "ScorecardModerated" || item.type === "ScorecardApproved") {
      return { href: "/staff/check", label: "View moderated scorecard" };
    }
    return { href: "/staff", label: "View scorecard" };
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
  onClick,
  variant = "active"
}: {
  count: number;
  onClick?: () => void;
  /** active = red (unread/open), closed = green (resolved totals) */
  variant?: "active" | "closed";
}) {
  if (count <= 0) return null;
  const colorClass =
    variant === "closed"
      ? "bg-emerald-600"
      : "bg-rose-600";
  const inner = (
    <span
      className={`inline-flex min-w-[1.35rem] items-center justify-center rounded-full ${colorClass} px-1.5 py-0.5 text-[11px] font-bold tabular-nums text-white shadow-sm`}
      title={
        variant === "closed"
          ? `${count} closed review${count === 1 ? "" : "s"}`
          : `${count} unread notification${count === 1 ? "" : "s"}`
      }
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

export type ReviewSummary = { open: number; total: number };

/** Line-level banner: red when active/unread, green counter when all reviews are closed. */
export function KpiLineReviewStatus({
  unreadCount,
  reviewSummary,
  onClick
}: {
  unreadCount: number;
  reviewSummary?: ReviewSummary;
  onClick?: () => void;
}) {
  const openReviews = reviewSummary?.open ?? 0;
  const totalReviews = reviewSummary?.total ?? 0;
  const hasActive = unreadCount > 0 || openReviews > 0;

  if (hasActive) {
    const labelParts: string[] = [];
    if (unreadCount > 0) {
      labelParts.push(`${unreadCount} new`);
    }
    if (openReviews > 0) {
      labelParts.push(`${openReviews} open review${openReviews === 1 ? "" : "s"}`);
    }
    const banner = (
      <span className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-md border-2 border-rose-400 bg-rose-50 px-2 py-1 text-xs font-semibold text-rose-900 shadow-sm">
        <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-rose-600" aria-hidden="true" />
        {unreadCount > 0 ? <KpiNotificationBadge count={unreadCount} variant="active" /> : null}
        <span className="min-w-0 break-words">{labelParts.join(" · ")}</span>
      </span>
    );
    if (onClick) {
      return (
        <button type="button" onClick={onClick} className="max-w-full text-left">
          {banner}
        </button>
      );
    }
    return banner;
  }

  if (totalReviews > 0) {
    const banner = (
      <span className="inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-md border-2 border-emerald-400 bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-900 shadow-sm">
        <span className="inline-block h-2 w-2 shrink-0 rounded-full bg-emerald-600" aria-hidden="true" />
        <KpiNotificationBadge count={totalReviews} variant="closed" />
        <span>{totalReviews} closed review{totalReviews === 1 ? "" : "s"}</span>
      </span>
    );
    if (onClick) {
      return (
        <button type="button" onClick={onClick} className="max-w-full text-left">
          {banner}
        </button>
      );
    }
    return banner;
  }

  return null;
}

export function useReviewSummaries(fiscalYearId?: string) {
  const [summaries, setSummaries] = useState<Record<string, ReviewSummary>>({});

  const reload = useCallback(async () => {
    if (!fiscalYearId) {
      setSummaries({});
      return;
    }
    try {
      const data = await apiJson<{ items: Array<{ scorecardId: string; status: "Open" | "Closed" }> }>(
        `/api/preliminary-reviews?fiscalYearId=${encodeURIComponent(fiscalYearId)}`
      );
      const next: Record<string, ReviewSummary> = {};
      for (const review of data.items) {
        const entry = next[review.scorecardId] ?? { open: 0, total: 0 };
        entry.total += 1;
        if (review.status === "Open") entry.open += 1;
        next[review.scorecardId] = entry;
      }
      setSummaries(next);
    } catch {
      setSummaries({});
    }
  }, [fiscalYearId]);

  useEffect(() => {
    queueMicrotask(() => {
      void reload();
    });
  }, [reload]);

  const updateForScorecard = useCallback((scorecardId: string, reviews: Array<{ status: "Open" | "Closed" }>) => {
    setSummaries((prev) => ({
      ...prev,
      [scorecardId]: {
        open: reviews.filter((r) => r.status === "Open").length,
        total: reviews.length
      }
    }));
  }, []);

  return { summaries, reload, updateForScorecard };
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
  onChanged
}: {
  compact?: boolean;
  limit?: number;
  onChanged?: () => void;
}) {
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [stageFilter, setStageFilter] = useState<"all" | NotificationStage>("all");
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
  }, [load]);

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
  const visibleItems =
    items?.filter((item) => (stageFilter === "all" ? true : item.stage === stageFilter)) ?? null;

  return (
    <div className={compact ? "space-y-3" : "space-y-4"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`rounded-md px-2.5 py-1 text-xs font-medium ${
              filter === "all" ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-700"
            }`}
          >
            All
          </button>
          <button
            type="button"
            onClick={() => setFilter("unread")}
            className={`rounded-md px-2.5 py-1 text-xs font-medium ${
              filter === "unread" ? "bg-slate-900 text-white" : "border border-slate-200 bg-white text-slate-700"
            }`}
          >
            Unread
          </button>
          {(["all", "plan", "do", "check", "act"] as const).map((stage) => (
            <button
              key={stage}
              type="button"
              onClick={() => setStageFilter(stage)}
              className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                stageFilter === stage
                  ? "bg-indigo-700 text-white"
                  : "border border-slate-200 bg-white text-slate-700"
              }`}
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

      {error ? <p className="text-xs text-rose-600">{error}</p> : null}
      {!visibleItems ? <p className="text-sm text-slate-500">Loading notifications…</p> : null}
      {visibleItems && visibleItems.length === 0 ? (
        <p className="text-sm text-slate-500">No notifications yet.</p>
      ) : null}
      {visibleItems && visibleItems.length > 0 ? (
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
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
