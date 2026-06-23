import StrategyHierarchyViewer from "@/app/components/StrategyHierarchyViewer";
import { CascadeHelpCallout } from "@/components/CascadeHelpCallout";

export function CorporateScorecardClient() {
  return (
    <div className="space-y-4">
      <CascadeHelpCallout variant="plan" className="mt-0" />
      <StrategyHierarchyViewer />
    </div>
  );
}
