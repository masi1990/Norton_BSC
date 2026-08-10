"use client";

import { achievementPercentClass } from "@/lib/kri";
import { isAchievementPercentCapped } from "@/lib/proRataPerformanceDisplay";

const fmt = (value: number, digits = 1) => (Number.isFinite(value) ? value.toFixed(digits) : "—");

type ScorecardAchievementPercentProps = {
  achievePercent: number;
  uncappedAchievePercent?: number;
  className?: string;
  compact?: boolean;
};

export function ScorecardAchievementPercent({
  achievePercent,
  uncappedAchievePercent,
  className = "",
  compact = false
}: ScorecardAchievementPercentProps) {
  const uncapped = uncappedAchievePercent ?? achievePercent;
  const capped = isAchievementPercentCapped(achievePercent, uncapped);
  const capLimit = 100;

  return (
    <span className={`inline-flex flex-col gap-0.5 ${className}`}>
      <span className={`tabular-nums ${achievementPercentClass(achievePercent)}`}>{fmt(achievePercent)}%</span>
      {capped ? (
        <span
          className={`leading-tight text-amber-800 ${compact ? "text-[10px]" : "text-[11px]"}`}
          title={`Displayed achievement is capped at ${capLimit}%. Actual: ${fmt(uncapped)}%.`}
        >
          Actual: {fmt(uncapped)}%
        </span>
      ) : null}
    </span>
  );
}
