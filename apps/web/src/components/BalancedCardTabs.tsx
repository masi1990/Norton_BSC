"use client";

import Link from "next/link";

type BalancedCardTab = "corporate" | "department" | "individual";

type BalancedCardTabsProps = {
  active: BalancedCardTab;
  className?: string;
};

const tabs: Array<{ key: BalancedCardTab; label: string; href: string }> = [
  { key: "corporate", label: "Corporate", href: "/corporate-scorecard/kpis" },
  { key: "department", label: "Department", href: "/department-scorecards" },
  { key: "individual", label: "Individual", href: "/individual-scorecard" }
];

export function BalancedCardTabs({ active, className = "mt-3" }: BalancedCardTabsProps) {
  return (
    <nav className={`${className} flex flex-wrap gap-2 border-b border-slate-200 pb-3`} aria-label="BSC levels">
      {tabs.map((tab) => {
        const isActive = tab.key === active;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            className={
              isActive
                ? "rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white"
                : "rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800"
            }
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
