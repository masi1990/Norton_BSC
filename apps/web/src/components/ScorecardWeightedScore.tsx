"use client";

import { isWeightedScoreCapped, rawWeightedScore } from "@/lib/scorecardTableLayout";

const fmt = (value: number, digits = 2) => (Number.isFinite(value) ? value.toFixed(digits) : "—");

type ScorecardWeightedScoreProps = {
  weighted: number;
  achievePercent: number;
  weight: number;
  className?: string;
};

export function ScorecardWeightedScore({
  weighted,
  achievePercent,
  weight,
  className = ""
}: ScorecardWeightedScoreProps) {
  const capped = isWeightedScoreCapped(achievePercent, weight);
  const uncapped = rawWeightedScore(achievePercent, weight);

  return (
    <span className={`inline-flex flex-col gap-0.5 ${className}`}>
      <span className="inline-flex items-center gap-1">
        <span className="tabular-nums">{fmt(weighted)}</span>
        {capped ? (
          <span
            className="inline-flex rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-900"
            title={`Weighted score capped at your line weight (${weight.toFixed(1)}%).`}
          >
            Capped
          </span>
        ) : null}
        {weight <= 0 && achievePercent > 0 ? (
          <span
            className="inline-flex rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600"
            title="Set a line weight on your Individual Card (Plan) to calculate weighted scores."
          >
            No weight
          </span>
        ) : null}
      </span>
      {capped ? (
        <span
          className="text-[10px] tabular-nums text-slate-500"
          title="What the weighted score would have been without the line-weight cap."
        >
          {fmt(uncapped)} before cap
        </span>
      ) : null}
    </span>
  );
}
