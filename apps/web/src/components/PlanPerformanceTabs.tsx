"use client";

import Link from "next/link";
import type { BalancedCardTab } from "@/components/BalancedCardTabs";
import { portalTabClass } from "@/lib/portalButtonStyles";

export type PlanPerformanceMode = "plan" | "performance";

type PlanPerformanceTabsProps = {
  level: BalancedCardTab;
  active: PlanPerformanceMode;
  className?: string;
};

const routes: Record<BalancedCardTab, { plan: string; performance: string }> = {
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
    <nav
      className={`${className} grid grid-cols-2 gap-1.5 rounded-lg border-2 border-cyan-200 bg-cyan-50/60 p-1 sm:max-w-xs`}
      aria-label="Plan vs Performance"
    >
      {tabs.map((tab) => {
        const isActive = tab.key === active;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            className={`min-w-0 truncate text-center ${portalTabClass("do", isActive)}`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
