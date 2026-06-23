import Link from "next/link";
import { BalancedCardTabs } from "@/components/BalancedCardTabs";
import { CascadeHelpCallout } from "@/components/CascadeHelpCallout";
import { PlanPerformanceTabs } from "@/components/PlanPerformanceTabs";

export default function DepartmentCardPerformancePage() {
  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h1 className="text-2xl font-semibold text-slate-900">Department Card — Performance</h1>
        <p className="mt-2 text-sm text-slate-600">
          Performance roll-up view is coming in a later phase. This tab separates Plan (targets) from Performance
          (actuals) per the BSC cascade model.
        </p>
        <BalancedCardTabs active="department" />
        <PlanPerformanceTabs level="department" active="performance" />
        <CascadeHelpCallout />
        <p className="mt-4 text-sm text-slate-600">
          <Link href="/department-scorecards" className="font-medium text-cyan-800 underline hover:text-cyan-900">
            ← Back to Plan
          </Link>
        </p>
      </section>
    </div>
  );
}
