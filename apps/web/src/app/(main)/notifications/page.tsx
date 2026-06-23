"use client";

import { NotificationsList } from "@/components/NotificationsPanel";
import { CascadeHelpCallout } from "@/components/CascadeHelpCallout";

export default function NotificationsPage() {
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50 to-white p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wide text-indigo-800">Activity</p>
        <h1 className="mt-1 text-2xl font-semibold text-slate-900">Notifications</h1>
        <p className="mt-2 text-sm text-slate-600">
          One inbox for every stage of the BSC cycle — Plan, Do, Check, and Act — with links that take you straight
          to the right screen for your role.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-lg border border-violet-200 bg-violet-50/60 p-3 text-sm">
            <p className="font-semibold text-violet-900">Plan</p>
            <p className="mt-1 text-xs text-violet-800">Individual card signed, returned, or approved.</p>
          </div>
          <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3 text-sm">
            <p className="font-semibold text-blue-900">Do</p>
            <p className="mt-1 text-xs text-blue-800">KPI self-evaluations submitted for moderation.</p>
          </div>
          <div className="rounded-lg border border-purple-200 bg-purple-50/60 p-3 text-sm">
            <p className="font-semibold text-purple-900">Check</p>
            <p className="mt-1 text-xs text-purple-800">Moderation, approvals, and preliminary reviews.</p>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-sm">
            <p className="font-semibold text-emerald-900">Act</p>
            <p className="mt-1 text-xs text-emerald-800">Performance decisions submitted, adopted, or returned.</p>
          </div>
        </div>
        <CascadeHelpCallout variant="check" className="mt-4" />
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <NotificationsList />
      </section>
    </div>
  );
}
