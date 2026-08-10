"use client";

import { useCallback, useEffect, useState } from "react";
import { apiJson } from "@/lib/api";
import { NAV_BADGES_REFRESH_EVENT } from "@/lib/refreshNavBadges";

export type NavBadges = {
  staff: number;
  manager: number;
  notifications: number;
};

const emptyBadges = (): NavBadges => ({ staff: 0, manager: 0, notifications: 0 });

export function useNavBadges(fiscalYearId?: string, refreshKey?: string) {
  const [badges, setBadges] = useState<NavBadges>(emptyBadges);

  const reload = useCallback(async () => {
    try {
      const params = fiscalYearId ? `?fiscalYearId=${encodeURIComponent(fiscalYearId)}` : "";
      const [notificationSummary, reviewData] = await Promise.all([
        apiJson<{
          unreadTotal: number;
        }>(`/api/notifications/summary${params}`),
        fiscalYearId
          ? apiJson<{ items: Array<{ status: "Open" | "Closed" }> }>(
              `/api/preliminary-reviews?fiscalYearId=${encodeURIComponent(fiscalYearId)}`
            )
          : Promise.resolve({ items: [] as Array<{ status: "Open" | "Closed" }> })
      ]);
      const openReviews = reviewData.items.filter((review) => review.status === "Open").length;
      const unread = notificationSummary.unreadTotal;
      const attention = unread + openReviews;
      setBadges({
        notifications: unread,
        staff: attention,
        manager: attention
      });
    } catch {
      setBadges(emptyBadges());
    }
  }, [fiscalYearId]);

  useEffect(() => {
    queueMicrotask(() => {
      void reload();
    });
  }, [reload, refreshKey]);

  useEffect(() => {
    const onFocus = () => {
      void reload();
    };
    const onRefresh = () => {
      void reload();
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener(NAV_BADGES_REFRESH_EVENT, onRefresh);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener(NAV_BADGES_REFRESH_EVENT, onRefresh);
    };
  }, [reload]);

  return { badges, reload };
}
