"use client";

import { isWeightedScoreCapped, rawWeightedScore } from "@/lib/scorecardTableLayout";

const fmt = (value: number, digits = 2) => (Number.isFinite(value) ? value.toFixed(digits) : "—");

type ScorecardWeightedScoreProps = {
  weighted: number;
  achievePercent: number;
  weight: number;
  className?: string;
  compact?: boolean;
  /** When set (e.g. half-year Q1+Q2 sum), replaces the default weight × achievement caption. */
  formulaSubtext?: string;
};

export function ScorecardWeightedScore({
  weighted,
  achievePercent,
  weight,
  className = "",
  compact = false,
  formulaSubtext
}: ScorecardWeightedScoreProps) {
  const capped = isWeightedScoreCapped(achievePercent, weight);
  const uncapped = rawWeightedScore(achievePercent, weight);
  const subtextClass = compact ? "text-[10px]" : "text-[11px]";

  return (
    <span className={`inline-flex flex-col gap-0.5 ${className}`}>
      <span className="inline-flex items-center gap-1 tabular-nums text-slate-800">
        <span>{fmt(weighted)}</span>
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
          className={`leading-tight text-amber-800 ${subtextClass}`}
          title="Weighted score = line weight × achievement % ÷ 100, capped at line weight."
        >
          Capped at {weight.toFixed(1)}% — was {fmt(uncapped)}
        </span>
      ) : formulaSubtext ? (
        <span className={`leading-tight text-slate-500 ${subtextClass}`} title={formulaSubtext}>
          {formulaSubtext}
        </span>
      ) : (
        <span className={`leading-tight text-slate-500 ${subtextClass}`}>
          {weight.toFixed(1)}% × {fmt(achievePercent, 1)}%
        </span>
      )}
    </span>
  );
}
