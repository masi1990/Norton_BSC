"use client";



import type { PerformanceDisplayPeriod } from "@/lib/proRataPerformanceDisplay";

import { periodTargetCaption, proRataTargetForPeriod } from "@/lib/proRataPerformanceDisplay";



const fmt = (value: number, digits = 2) => (Number.isFinite(value) ? value.toFixed(digits) : "—");



type ScorecardTargetOutputProps = {

  annualTarget: number;

  period?: PerformanceDisplayPeriod | null;

  className?: string;

  compact?: boolean;

};



export function ScorecardTargetOutput({

  annualTarget,

  period,

  className = "",

  compact = false

}: ScorecardTargetOutputProps) {

  const proRataTarget = period != null ? proRataTargetForPeriod(annualTarget, period) : null;

  const caption = period != null ? periodTargetCaption(period) : null;



  return (

    <span className={`inline-flex flex-col gap-0.5 ${className}`}>

      <span className="tabular-nums text-slate-800" title="Annual plan target">

        {fmt(annualTarget)}

      </span>

      {period != null && proRataTarget != null && caption ? (

        <span

          className={`leading-tight text-slate-500 ${compact ? "text-[10px]" : "text-[11px]"}`}

          title={`Pro-rata target for this view (${caption})`}

        >

          {caption}: <span className="tabular-nums font-medium text-slate-600">{fmt(proRataTarget)}</span>

        </span>

      ) : null}

    </span>

  );

}

