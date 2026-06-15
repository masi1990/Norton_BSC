"use client";

import { NotificationsList } from "@/components/NotificationsPanel";

export default function NotificationsPage() {
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-white p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wide text-indigo-800">Activity</p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">Notifications</h1>
        <p className="mt-2 text-sm text-slate-600">
          Preliminary review activity — when a review is submitted, closed, reopened, updated, or
          commented on.
        </p>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <NotificationsList />
      </section>
    </div>
  );
}
