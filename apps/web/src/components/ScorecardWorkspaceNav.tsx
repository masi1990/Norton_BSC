"use client";

import { BalancedCardTabs, type BalancedCardTab } from "@/components/BalancedCardTabs";
import { PlanPerformanceTabs, type PlanPerformanceMode } from "@/components/PlanPerformanceTabs";

type ScorecardWorkspaceNavProps = {
  level: BalancedCardTab;
  mode: PlanPerformanceMode;
  className?: string;
};

/**
 * Combined BSC level + Plan/Performance navigation with equal-width tab segments.
 */
export function ScorecardWorkspaceNav({ level, mode, className = "" }: ScorecardWorkspaceNavProps) {
  return (
    <div className={`space-y-3 ${className}`}>
      <BalancedCardTabs active={level} className="mt-0" />
      <PlanPerformanceTabs level={level} active={mode} className="mt-0" />
    </div>
  );
}
