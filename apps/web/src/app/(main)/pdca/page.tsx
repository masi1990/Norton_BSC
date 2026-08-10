"use client";

import Link from "next/link";
import { CascadeHelpCallout } from "@/components/CascadeHelpCallout";

const PDCA_STAGE_LINKS = [
  {
    stage: "Plan",
    tone: "border-indigo-200 bg-indigo-50 text-indigo-950",
    description:
      "Configure periods, hierarchy, and KPI lines — cascade targets and weights from corporate through departments to individuals. Set aggregation mode and TC managers.",
    links: [
      { href: "/pdca", label: "PDCA Cycle", lens: "Corporate" as const },
      { href: "/setup", label: "Setup hub", lens: "Corporate" as const },
      { href: "/corporate-scorecard", label: "Corporate Strategy Hierarchy", lens: "Corporate" as const },
      { href: "/corporate-scorecard/kpis", label: "Corporate Card (all KPIs)", lens: "Corporate" as const },
      { href: "/plan/kpi-migration", label: "FY KPI migration", lens: "Corporate" as const },
      { href: "/department-scorecards", label: "Department Card", lens: "Departmental" as const },
      { href: "/individual-scorecard", label: "Individual Card", lens: "Individual" as const },
      { href: "/individual-card-approvals", label: "Individual card approvals (Plan)", lens: "Individual" as const }
    ]
  },
  {
    stage: "Do",
    tone: "border-cyan-200 bg-cyan-50 text-cyan-950",
    description:
      "Capture monthly updates and evidence. TC managers enter standards SSOT; teammates see synced read-only outcomes on shared lines.",
    links: [
      { href: "/staff", label: "Individual workspace", lens: "Individual" as const },
      { href: "/manager", label: "Manager workspace", lens: "Departmental" as const },
      { href: "/reminders", label: "Reminders", lens: "Corporate" as const }
    ]
  },
  {
    stage: "Check",
    tone: "border-amber-200 bg-amber-50 text-amber-950",
    description: "Validate scorecards and monitor outcomes — moderated roll-up, standards pipeline, and team review.",
    links: [
      { href: "/corporate-card-approvals", label: "Corporate card approvals", lens: "Corporate" as const },
      { href: "/corporate-scorecard/performance", label: "Corporate Scorecard", lens: "Corporate" as const },
      { href: "/dashboard", label: "Performance dashboard", lens: "Corporate" as const },
      { href: "/standards/pipeline", label: "Standards pipeline", lens: "Corporate" as const },
      { href: "/staff/check", label: "Individual moderated scorecard", lens: "Individual" as const },
      { href: "/staff/check/approvals", label: "Moderated scorecard approvals", lens: "Individual" as const },
      { href: "/moderation", label: "Moderation", lens: "Departmental" as const },
      { href: "/notifications", label: "Notifications", lens: "Corporate" as const }
    ]
  },
  {
    stage: "Act",
    tone: "border-emerald-200 bg-emerald-50 text-emerald-950",
    description: "Apply governance and strategic adjustments — executive decisions loop back into Plan.",
    links: [
      { href: "/corporate-scorecard/performance", label: "CEO-approved corporate scorecard (Act)", lens: "Corporate" as const },
      { href: "/staff/act", label: "CEO-adopted scorecard (Act)", lens: "Individual" as const },
      { href: "/executive", label: "Executive decisions (Act)", lens: "Corporate" as const }
    ]
  }
] as const;

const lensClass: Record<string, string> = {
  Corporate: "bg-indigo-100 text-indigo-800",
  Departmental: "bg-cyan-100 text-cyan-900",
  Individual: "bg-violet-100 text-violet-900"
};

export default function PdcaPage() {
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h1 className="text-2xl font-semibold text-slate-900">PDCA cycle navigator</h1>
        <p className="mt-2 text-sm text-slate-600">
          Central map for Plan–Do–Check–Act. Two cascades: KPI targets flow down in Plan; moderated performance
          rolls up in Check. Matrix supervision uses reporting managers and per-line reviewers — not department
          trees alone.
        </p>
        <CascadeHelpCallout className="mt-4" />
      </section>

      <section className="space-y-4">
        <div className="grid gap-4 md:hidden">
          {PDCA_STAGE_LINKS.map((stage) => (
            <article key={stage.stage} className={`rounded-xl border p-4 shadow-sm ${stage.tone}`}>
              <h2 className="text-lg font-semibold">{stage.stage}</h2>
              <p className="mt-1 text-sm">{stage.description}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {stage.links.map((item) => (
                  <Link
                    key={`${stage.stage}-${item.label}`}
                    href={item.href}
                    className="inline-flex items-center gap-1.5 rounded-md border-2 border-current/40 bg-white/90 px-3 py-1.5 text-xs font-semibold hover:bg-white"
                  >
                    {item.label}
                    <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${lensClass[item.lens]}`}>
                      {item.lens}
                    </span>
                  </Link>
                ))}
              </div>
            </article>
          ))}
        </div>

        <div className="relative hidden rounded-xl border border-slate-200 bg-white p-5 shadow-sm md:block">
          <div className="relative h-[740px] lg:h-[820px] xl:h-[900px]">
            <div className="absolute left-1/2 top-1/2 h-[260px] w-[260px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-dashed border-indigo-300 lg:h-[320px] lg:w-[320px] xl:h-[360px] xl:w-[360px]" />
            <div className="absolute left-1/2 top-1/2 h-[196px] w-[196px] -translate-x-1/2 -translate-y-1/2 rounded-tr-full border-r-2 border-t-2 border-indigo-300/60 lg:h-[236px] lg:w-[236px] xl:h-[270px] xl:w-[270px]" />
            <div className="absolute left-1/2 top-1/2 h-[196px] w-[196px] -translate-x-1/2 -translate-y-1/2 rounded-br-full border-b-2 border-r-2 border-indigo-300/60 lg:h-[236px] lg:w-[236px] xl:h-[270px] xl:w-[270px]" />
            <div className="absolute left-1/2 top-1/2 h-[196px] w-[196px] -translate-x-1/2 -translate-y-1/2 rounded-bl-full border-b-2 border-l-2 border-indigo-300/60 lg:h-[236px] lg:w-[236px] xl:h-[270px] xl:w-[270px]" />
            <div className="absolute left-1/2 top-1/2 h-[196px] w-[196px] -translate-x-1/2 -translate-y-1/2 rounded-tl-full border-l-2 border-t-2 border-indigo-300/60 lg:h-[236px] lg:w-[236px] xl:h-[270px] xl:w-[270px]" />
            <div className="absolute left-[290px] top-[236px] h-2.5 w-2.5 rotate-45 border-r-2 border-t-2 border-indigo-400/80 lg:left-[348px] lg:top-[262px] xl:left-[390px] xl:top-[294px]" />
            <div className="absolute right-[290px] top-[370px] h-2.5 w-2.5 rotate-[135deg] border-r-2 border-t-2 border-indigo-400/80 lg:right-[348px] lg:top-[410px] xl:right-[390px] xl:top-[446px]" />
            <div className="absolute left-[290px] bottom-[236px] h-2.5 w-2.5 rotate-[225deg] border-r-2 border-t-2 border-indigo-400/80 lg:left-[348px] lg:bottom-[262px] xl:left-[390px] xl:bottom-[294px]" />
            <div className="absolute left-[290px] top-[370px] h-2.5 w-2.5 rotate-[315deg] border-r-2 border-t-2 border-indigo-400/80 lg:left-[348px] lg:top-[410px] xl:left-[390px] xl:top-[446px]" />
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-indigo-300 bg-white px-4 py-2 text-center text-xs font-semibold uppercase tracking-wide text-indigo-800">
              PDCA cycle navigator
            </div>
            <div className="absolute left-1/2 top-[168px] -translate-x-1/2 text-xs font-semibold uppercase tracking-wide text-indigo-500 lg:top-[188px] xl:top-[216px]">
              Clockwise cycle
            </div>

            {PDCA_STAGE_LINKS.map((stage, index) => {
              const positions = [
                "left-1/2 top-[52px] -translate-x-1/2 lg:top-[72px] xl:top-[88px]",
                "right-[52px] top-1/2 -translate-y-1/2 lg:right-[72px] xl:right-[88px]",
                "left-1/2 bottom-[52px] -translate-x-1/2 lg:bottom-[72px] xl:bottom-[88px]",
                "left-[52px] top-1/2 -translate-y-1/2 lg:left-[72px] xl:left-[88px]"
              ];
              return (
                <div
                  key={stage.stage}
                  className={`absolute w-[min(100%,280px)] rounded-xl border p-3 shadow-sm ${stage.tone} ${positions[index]}`}
                >
                  <h3 className="text-sm font-bold">{stage.stage}</h3>
                  <p className="mt-1 text-xs leading-snug">{stage.description}</p>
                  <ul className="mt-2 space-y-1">
                    {stage.links.map((item) => (
                      <li key={item.href}>
                        <Link href={item.href} className="text-xs font-semibold hover:underline">
                          {item.label}
                        </Link>
                        <span
                          className={`ml-1.5 inline rounded-full px-1.5 py-0.5 text-[10px] font-bold ${lensClass[item.lens]}`}
                        >
                          {item.lens}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
