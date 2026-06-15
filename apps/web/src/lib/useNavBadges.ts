"use client";

import { useCallback, useEffect, useState } from "react";
import { apiJson } from "@/lib/api";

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
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [reload]);

  return { badges, reload };
}
