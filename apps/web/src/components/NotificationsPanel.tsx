"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiJson } from "@/lib/api";

export type AppNotification = {
  id: string;
  type:
    | "ReviewSubmitted"
    | "ReviewClosed"
    | "ReviewReopened"
    | "ReviewComment"
    | "ReviewUpdated";
  title: string;
  message: string;
  reviewId: string | null;
  scorecardId: string | null;
  departmentKpiId: string | null;
  actorId: string | null;
  actorName: string | null;
  readAt: string | null;
  createdAt: string;
  kpiTitle: string | null;
  scorecardOwnerName: string | null;
};

const TYPE_LABEL: Record<AppNotification["type"], string> = {
  ReviewSubmitted: "Review opened",
  ReviewClosed: "Review closed",
  ReviewReopened: "Review reopened",
  ReviewComment: "Comment",
  ReviewUpdated: "Review updated"
};

const TYPE_STYLE: Record<AppNotification["type"], string> = {
  ReviewSubmitted: "bg-amber-100 text-amber-900",
  ReviewClosed: "bg-slate-200 text-slate-700",
  ReviewReopened: "bg-sky-100 text-sky-900",
  ReviewComment: "bg-indigo-100 text-indigo-900",
  ReviewUpdated: "bg-violet-100 text-violet-900"
};

const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export function NotificationTypePill({ type }: { type: AppNotification["type"] }) {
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
  onChanged
}: {
  compact?: boolean;
  limit?: number;
  onChanged?: () => void;
}) {
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [filter, setFilter] = useState<"all" | "unread">("all");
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

  return (
    <div className={compact ? "space-y-3" : "space-y-4"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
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
      {!items ? <p className="text-sm text-slate-500">Loading notifications…</p> : null}
      {items && items.length === 0 ? (
        <p className="text-sm text-slate-500">No notifications yet.</p>
      ) : null}
      {items && items.length > 0 ? (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
          {items.map((item) => (
            <li
              key={item.id}
              className={`px-4 py-3 ${item.readAt ? "bg-white" : "bg-indigo-50/40"}`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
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
                </div>
                <span className="shrink-0 text-xs tabular-nums text-slate-400">
                  {fmtDateTime(item.createdAt)}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                {item.scorecardId ? (
                  <Link href="/staff" className="font-medium text-indigo-700 hover:underline">
                    View scorecard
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
          ))}
        </ul>
      ) : null}
    </div>
  );
}
