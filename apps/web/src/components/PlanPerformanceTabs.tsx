"use client";

import Link from "next/link";

type BscLevel = "corporate" | "department" | "individual";
type PlanPerformanceMode = "plan" | "performance";

type PlanPerformanceTabsProps = {
  level: BscLevel;
  active: PlanPerformanceMode;
  className?: string;
};

const routes: Record<BscLevel, { plan: string; performance: string }> = {
  corporate: {
    plan: "/corporate-scorecard/kpis",
    performance: "/corporate-scorecard/performance"
  },
  department: {
    plan: "/department-scorecards",
    performance: "/department-scorecards/performance"
  },
  individual: {
    plan: "/individual-scorecard",
    performance: "/staff"
  }
};

export function PlanPerformanceTabs({ level, active, className = "mt-3" }: PlanPerformanceTabsProps) {
  const hrefs = routes[level];
  const tabs: Array<{ key: PlanPerformanceMode; label: string; href: string }> = [
    { key: "plan", label: "Plan", href: hrefs.plan },
    { key: "performance", label: "Performance", href: hrefs.performance }
  ];

  return (
    <nav className={`${className} flex flex-wrap gap-2`} aria-label="Plan vs Performance">
      {tabs.map((tab) => {
        const isActive = tab.key === active;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            className={
              isActive
                ? "rounded-md bg-cyan-900 px-3 py-1.5 text-sm font-medium text-white"
                : "rounded-md border border-cyan-200 bg-cyan-50 px-3 py-1.5 text-sm font-medium text-cyan-900 hover:bg-cyan-100"
            }
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
