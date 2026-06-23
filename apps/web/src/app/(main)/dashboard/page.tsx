"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DashboardPerformanceOverview } from "@/components/DashboardPerformanceOverview";
import { DashboardUserManagement } from "@/components/DashboardUserManagement";
import { CascadeHelpCallout } from "@/components/CascadeHelpCallout";
import { FinancialCanonicalPanel } from "@/components/FinancialCanonicalPanel";
import { StandardsProcessPanel } from "@/components/StandardsProcessPanel";
import { apiJson } from "@/lib/api";
import { roleHasAtLeast } from "@/lib/app-roles";

type Me = { id: string; email: string; name: string; role: string };
type Fy = { id: string; year: number; isActive?: boolean };

type DashboardTab = "performance" | "users";

export default function DashboardPage() {
  const [tab, setTab] = useState<DashboardTab>("performance");
  const [me, setMe] = useState<Me | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [fyId, setFyId] = useState("");

  useEffect(() => {
    apiJson<Me>("/api/auth/me")
      .then(setMe)
      .catch(() => setMe(null))
      .finally(() => setAuthReady(true));
  }, []);

  useEffect(() => {
    apiJson<Fy[]>("/api/ref/fiscal-years")
      .then((rows) => {
        const active = rows.find((row) => row.isActive) ?? rows[0];
        setFyId(active?.id ?? "");
      })
      .catch(() => setFyId(""));
  }, []);

  const canManageUsers = roleHasAtLeast(me?.role, "SystemAdmin");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Performance dashboard</h1>
          <p className="mt-1 text-sm text-slate-600">
            PDCA Check-phase oversight — official moderated achievement, moderation health, and governance queues.
          </p>
        </div>
        <Link
          href="/setup"
          className="shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
        >
          Setup Hub
        </Link>
      </div>

      <CascadeHelpCallout variant="check" className="mt-0" />

      <div className="grid gap-4 lg:grid-cols-2">
        <FinancialCanonicalPanel fiscalYearId={fyId || undefined} />
        <StandardsProcessPanel fiscalYearId={fyId || undefined} />
      </div>

      <nav
        className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm"
        aria-label="Dashboard sections"
      >
        <button
          type="button"
          onClick={() => setTab("performance")}
          className={`relative flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition sm:flex-none sm:justify-start sm:px-5 ${
            tab === "performance"
              ? "bg-amber-600 text-white shadow-md"
              : "text-slate-600 hover:bg-amber-50 hover:text-amber-900"
          }`}
        >
          <svg className="h-4 w-4 shrink-0 opacity-90" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden>
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"
            />
          </svg>
          Performance overview
        </button>
        <button
          type="button"
          onClick={() => setTab("users")}
          className={`relative flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold transition sm:flex-none sm:justify-start sm:px-5 ${
            tab === "users"
              ? "bg-violet-600 text-white shadow-md"
              : "text-slate-600 hover:bg-violet-50 hover:text-violet-900"
          }`}
        >
          <svg className="h-4 w-4 shrink-0 opacity-90" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden>
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z"
            />
          </svg>
          User management
        </button>
      </nav>

      <div className="min-h-[320px]">
        {tab === "performance" ? (
          <DashboardPerformanceOverview />
        ) : (
          <DashboardUserManagement authReady={authReady} canManage={canManageUsers} />
        )}
      </div>
    </div>
  );
}
