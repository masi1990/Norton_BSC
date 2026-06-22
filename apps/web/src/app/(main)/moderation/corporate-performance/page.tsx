"use client";

import Link from "next/link";
import { CorporatePerformanceStandards } from "@/components/CorporatePerformanceStandards";

export default function CorporatePerformanceStandardsPage() {
  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-violet-800">PDCA · Check</p>
        <h1 className="text-2xl font-semibold text-slate-900">Corporate performance standards</h1>
        <p className="text-slate-600">
          Set organisation-wide moderated monthly values (M1–M12) per corporate KPI line, then apply them to all
          eligible individual moderated scorecards. This keeps manager moderation consistent across employees.
        </p>
      </header>

      <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Moderation portal view">
          <Link
            href="/moderation"
            role="tab"
            aria-selected={false}
            className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
          >
            Corporate moderated card
          </Link>
          <Link
            href="/moderation/corporate-performance"
            role="tab"
            aria-selected
            className="rounded-md bg-violet-800 px-3 py-1.5 text-sm font-medium text-white"
          >
            Corporate performance standards
          </Link>
          <Link
            href="/moderation/employees"
            role="tab"
            aria-selected={false}
            className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
          >
            Employee moderation
          </Link>
        </div>
      </section>

      <CorporatePerformanceStandards />
    </div>
  );
}
