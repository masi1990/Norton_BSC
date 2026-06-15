"use client";

type BalancedScorecardTab = "corporate" | "department" | "individual";

type BalancedScorecardTabsProps = {
  active: BalancedScorecardTab;
  onChange: (tab: BalancedScorecardTab) => void;
  className?: string;
};

const tabs: Array<{ key: BalancedScorecardTab; label: string }> = [
  { key: "corporate", label: "Corporate scorecard" },
  { key: "department", label: "Department scorecard" },
  { key: "individual", label: "Individual scorecard" }
];

export function BalancedScorecardTabs({ active, onChange, className = "mt-3" }: BalancedScorecardTabsProps) {
  return (
    <nav className={`${className} flex flex-wrap gap-2 border-b border-slate-200 pb-3`} aria-label="BSC scorecard levels">
      {tabs.map((tab) => {
        const isActive = tab.key === active;
        return (
          <button
            key={tab.key}
            type="button"
            onClick={() => onChange(tab.key)}
            className={
              isActive
                ? "rounded-md bg-cyan-900 px-3 py-2 text-sm font-medium text-white"
                : "rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100"
            }
          >
            {tab.label}
          </button>
        );
      })}
    </nav>
  );
}
