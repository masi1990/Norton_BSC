"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { DashboardPerformanceOverview } from "@/components/DashboardPerformanceOverview";
import { DashboardUserManagement } from "@/components/DashboardUserManagement";
import { CascadeHelpCallout } from "@/components/CascadeHelpCallout";
import { FinancialCanonicalPanel } from "@/components/FinancialCanonicalPanel";
import { GlobalPerformanceSyncButton } from "@/components/GlobalPerformanceSyncButton";
import { StandardsProcessPanel } from "@/components/StandardsProcessPanel";
import { WorkspaceTabNav } from "@/components/WorkspaceTabNav";
import { apiJson } from "@/lib/api";
import { roleHasAtLeast } from "@/lib/app-roles";

type Me = { id: string; email: string; name: string; role: string };
type Fy = { id: string; year: number; isActive?: boolean };

type DashboardTab = "performance" | "financial" | "standards" | "users";

export default function DashboardPage() {
  const [tab, setTab] = useState<DashboardTab>("performance");
  const [me, setMe] = useState<Me | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [fyId, setFyId] = useState("");
  const [syncRefreshKey, setSyncRefreshKey] = useState(0);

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

  const tabs = useMemo(() => {
    const base: Array<{ key: DashboardTab; label: string; hint?: string }> = [
      { key: "performance", label: "Performance overview" },
      { key: "financial", label: "Financial dashboard" },
      { key: "standards", label: "Standards dashboard" }
    ];
    if (canManageUsers) base.push({ key: "users", label: "User management" });
    return base;
  }, [canManageUsers]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Performance dashboard</h1>
          <p className="mt-1 text-sm text-slate-600">
            PDCA Check-phase oversight — official moderated achievement, moderation health, financial canonical data,
            and standards pipeline health.
          </p>
        </div>
        <Link
          href="/setup"
          className="shrink-0 rounded-lg border-2 border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
        >
          Setup Hub
        </Link>
      </div>

      <CascadeHelpCallout variant="check" className="mt-0" />

      <GlobalPerformanceSyncButton
        fiscalYearId={fyId || undefined}
        onSynced={() => setSyncRefreshKey((k) => k + 1)}
      />

      <WorkspaceTabNav
        tabs={tabs}
        active={tab}
        onChange={(key) => setTab(key as DashboardTab)}
        className="mt-0"
        ariaLabel="Dashboard sections"
        idPrefix="dashboard"
        accent="check"
        showPanel={false}
      />

      <div className="min-h-[320px]">
        {tab === "performance" ? (
          <DashboardPerformanceOverview key={syncRefreshKey} />
        ) : null}
        {tab === "financial" ? (
          <div className="space-y-4">
            <FinancialCanonicalPanel fiscalYearId={fyId || undefined} refreshKey={syncRefreshKey} />
          </div>
        ) : null}
        {tab === "standards" ? (
          <div className="space-y-4">
            <StandardsProcessPanel fiscalYearId={fyId || undefined} refreshKey={syncRefreshKey} />
            <p className="text-sm text-slate-600">
              <Link href="/standards/pipeline" className="font-medium text-cyan-800 underline hover:text-cyan-900">
                Open full standards pipeline report →
              </Link>
            </p>
          </div>
        ) : null}
        {tab === "users" ? (
          <DashboardUserManagement authReady={authReady} canManage={canManageUsers} />
        ) : null}
      </div>
    </div>
  );
}
