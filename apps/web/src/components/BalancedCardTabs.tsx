"use client";

import Link from "next/link";
import { portalTabClass } from "@/lib/portalButtonStyles";

export type BalancedCardTab = "corporate" | "department" | "individual";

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
    <nav
      className={`${className} grid grid-cols-3 gap-1.5 rounded-lg border-2 border-slate-200 bg-slate-100 p-1 sm:max-w-xl`}
      aria-label="BSC levels"
    >
      {tabs.map((tab) => {
        const isActive = tab.key === active;
        return (
          <Link
            key={tab.key}
            href={tab.href}
            className={`min-w-0 truncate text-center ${portalTabClass("plan", isActive)}`}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
