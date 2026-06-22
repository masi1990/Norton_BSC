"use client";

import Link from "next/link";

const PDCA_STAGE_LINKS = [
  {
    stage: "Plan",
    tone: "border-indigo-200 bg-indigo-50 text-indigo-950",
    description:
      "Configure periods, hierarchy, and KPI lines—then cascade from corporate through departments to individuals.",
    links: [
      { href: "/pdca", label: "PDCA Cycle" },
      { href: "/setup", label: "Setup hub" },
      { href: "/corporate-scorecard", label: "Corporate Strategy Hierarchy" },
      { href: "/corporate-scorecard/kpis", label: "Corporate Card" },
      { href: "/department-scorecards", label: "Department Card" },
      { href: "/individual-scorecard", label: "Individual Card" }
    ]
  },
  {
    stage: "Do",
    tone: "border-cyan-200 bg-cyan-50 text-cyan-950",
    description: "Execute initiatives, capture monthly updates, and attach evidence in role workspaces.",
    links: [
      { href: "/staff", label: "Individual workspace" },
      { href: "/manager", label: "Manager workspace" },
      { href: "/reminders", label: "Reminders and follow-ups" }
    ]
  },
  {
    stage: "Check",
    tone: "border-amber-200 bg-amber-50 text-amber-950",
    description: "Review outcomes on the dashboard and validate scorecards through moderation.",
    links: [
      { href: "/staff/check", label: "Individual moderated scorecard" },
      { href: "/dashboard", label: "Performance dashboard" },
      { href: "/moderation", label: "Corporate moderated card" },
      { href: "/moderation/employees", label: "Employee moderation" }
    ]
  },
  {
    stage: "Act",
    tone: "border-emerald-200 bg-emerald-50 text-emerald-950",
    description: "Apply executive decisions, pull reporting, and loop governance changes back into setup.",
    links: [
      { href: "/executive", label: "Executive decisions & quadrant totals" },
      { href: "/staff/act", label: "CEO-adopted scorecard" },
      { href: "/setup", label: "Administration and governance" }
    ]
  }
] as const;

export default function PdcaPage() {
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h1 className="text-2xl font-semibold text-slate-900">PDCA cycle navigator</h1>
        <p className="mt-2 text-sm text-slate-600">
          Central map for Plan–Do–Check–Act. Plan links match the left sidebar (indigo → cyan → amber → emerald).
        </p>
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
                    className="rounded-md border border-current/30 bg-white/80 px-3 py-1.5 text-xs font-semibold hover:bg-white"
                  >
                    {item.label}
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

            {PDCA_STAGE_LINKS.map((stage) => {
              const positionClass =
                stage.stage === "Plan"
                  ? "left-1/2 top-0 -translate-x-1/2"
                  : stage.stage === "Do"
                    ? "right-0 top-1/2 -translate-y-1/2"
                    : stage.stage === "Check"
                      ? "bottom-0 left-1/2 -translate-x-1/2"
                      : "left-0 top-1/2 -translate-y-1/2";

              return (
                <article
                  key={stage.stage}
                  className={`absolute w-[280px] rounded-xl border p-4 shadow-sm lg:w-[320px] ${stage.tone} ${positionClass}`}
                >
                  <h2 className="text-lg font-semibold">{stage.stage}</h2>
                  <p className="mt-1 text-sm">{stage.description}</p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {stage.links.map((item) => (
                      <Link
                        key={`${stage.stage}-${item.label}`}
                        href={item.href}
                        className="rounded-md border border-current/30 bg-white/80 px-3 py-1.5 text-xs font-semibold hover:bg-white"
                      >
                        {item.label}
                      </Link>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
