"use client";

import { useId, useState } from "react";
import {
  aggregationModeDescription,
  aggregationModeShortLabel,
  monthEntryHint,
  rollupSourceLabel,
  type CascadeAggregationMode
} from "@/lib/cascadePresentation";
import { KPI_OWNER_LABEL } from "@/lib/kpiLineTerminology";

const badgeBase = "inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold leading-tight";

const aggregationTone: Record<string, string> = {
  SharedOutcome: "bg-violet-100 text-violet-900 ring-1 ring-violet-200",
  DecomposedSum: "bg-sky-100 text-sky-900 ring-1 ring-sky-200",
  IndependentWeighted: "bg-slate-100 text-slate-800 ring-1 ring-slate-200"
};

export function AggregationModeBadge({
  mode,
  title,
  className = ""
}: {
  mode?: CascadeAggregationMode | null;
  title?: string;
  className?: string;
}) {
  const normalized = mode ?? "IndependentWeighted";
  const tone = aggregationTone[normalized] ?? aggregationTone.IndependentWeighted;
  return (
    <span
      className={`${badgeBase} ${tone} ${className}`}
      title={title ?? aggregationModeDescription(normalized)}
    >
      {aggregationModeShortLabel(normalized)}
    </span>
  );
}

export function ProcessOwnerBadge({
  isProcessOwner,
  label = KPI_OWNER_LABEL,
  className = ""
}: {
  isProcessOwner?: boolean;
  label?: string;
  className?: string;
}) {
  if (!isProcessOwner) return null;
  return (
    <span
      className={`${badgeBase} bg-amber-100 text-amber-950 ring-1 ring-amber-200 ${className}`}
      title="Sole writer for official monthly performance on this line"
    >
      {label}
    </span>
  );
}

export function StandardsKpiBadge({ className = "" }: { className?: string }) {
  return (
    <span
      className={`${badgeBase} bg-indigo-100 text-indigo-900 ring-1 ring-indigo-200 ${className}`}
      title="Standards development KPI — KPI owner maintains stage counts"
    >
      Standards
    </span>
  );
}

export function ReadOnlyOutcomeBadge({
  readOnlyMonths,
  pendingProcessOwner,
  rollupSource,
  isStandardsKpi,
  className = ""
}: {
  readOnlyMonths?: boolean;
  pendingProcessOwner?: boolean;
  rollupSource?: string | null;
  isStandardsKpi?: boolean;
  className?: string;
}) {
  if (!readOnlyMonths && !pendingProcessOwner) return null;
  const source = rollupSourceLabel(rollupSource);
  const title = pendingProcessOwner
    ? "Designate a KPI owner on the Individual Card before official monthly entry"
    : isStandardsKpi
      ? "Counts sync from the Standards register when the KPI owner saves"
      : source ?? "Synced outcome — months are read-only on this line";
  return (
    <span
      className={`${badgeBase} bg-slate-100 text-slate-700 ring-1 ring-slate-200 ${className}`}
      title={title}
    >
      {pendingProcessOwner ? "Awaiting KPI owner" : isStandardsKpi ? "Register-driven" : "Read-only months"}
    </span>
  );
}

export function TechnicalCommitteeBadge({
  code,
  name,
  className = ""
}: {
  code?: string | null;
  name?: string | null;
  className?: string;
}) {
  if (!code) return null;
  return (
    <span
      className={`${badgeBase} bg-cyan-100 text-cyan-950 ring-1 ring-cyan-200 ${className}`}
      title={name ? `${code} — ${name}` : code}
    >
      {code}
    </span>
  );
}

export function MatrixReviewerBadge({
  reviewerName,
  isOverride,
  className = ""
}: {
  reviewerName?: string | null;
  isOverride?: boolean;
  className?: string;
}) {
  if (!reviewerName) return null;
  return (
    <span
      className={`${badgeBase} ${isOverride ? "bg-violet-100 text-violet-900 ring-1 ring-violet-200" : "bg-slate-100 text-slate-700 ring-1 ring-slate-200"} ${className}`}
      title={isOverride ? "Matrix reviewer override (not line manager)" : "Line manager reviewer"}
    >
      {isOverride ? `Matrix: ${reviewerName}` : reviewerName}
    </span>
  );
}

export function CrossDeptBadge({ className = "" }: { className?: string }) {
  return (
    <span
      className={`${badgeBase} bg-amber-50 text-amber-900 ring-1 ring-amber-200 ${className}`}
      title="KPI owning department differs from employee home department"
    >
      Cross-dept
    </span>
  );
}

export function CascadeLineIndicators({
  aggregationMode,
  isProcessOwner,
  isStandardsKpi,
  technicalCommittee,
  readOnlyMonths,
  pendingProcessOwner,
  rollupSource,
  useCanonicalFinancialValues,
  reviewingManagerName,
  matrixReviewerOverride,
  crossDept,
  className = ""
}: {
  aggregationMode?: string | null;
  isProcessOwner?: boolean;
  isStandardsKpi?: boolean;
  technicalCommittee?: { code: string; name?: string } | null;
  readOnlyMonths?: boolean;
  pendingProcessOwner?: boolean;
  rollupSource?: string | null;
  useCanonicalFinancialValues?: boolean;
  reviewingManagerName?: string | null;
  matrixReviewerOverride?: boolean;
  crossDept?: boolean;
  className?: string;
}) {
  const hint = monthEntryHint({
    aggregationMode,
    isProcessOwner,
    readOnlyMonths,
    isStandardsKpi,
    useCanonicalFinancialValues
  });
  return (
    <div className={`flex flex-wrap items-center gap-1 ${className}`}>
      <AggregationModeBadge mode={aggregationMode} />
      {isStandardsKpi ? <StandardsKpiBadge /> : null}
      {isProcessOwner ? <ProcessOwnerBadge isProcessOwner={isProcessOwner} /> : null}
      <TechnicalCommitteeBadge code={technicalCommittee?.code} name={technicalCommittee?.name} />
      <ReadOnlyOutcomeBadge
        readOnlyMonths={readOnlyMonths}
        pendingProcessOwner={pendingProcessOwner}
        rollupSource={rollupSource}
        isStandardsKpi={isStandardsKpi}
      />
      {crossDept ? <CrossDeptBadge /> : null}
      {reviewingManagerName ? (
        <MatrixReviewerBadge reviewerName={reviewingManagerName} isOverride={matrixReviewerOverride} />
      ) : null}
      {hint ? (
        <span className="w-full">
          <EntryHintTrigger hint={hint} />
        </span>
      ) : null}
    </div>
  );
}

function EntryHintTrigger({ hint }: { hint: string }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();

  return (
    <span className="inline-flex max-w-[14rem] flex-col items-start gap-1">
      <button
        type="button"
        className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-[10px] font-medium text-slate-600 underline decoration-slate-300 underline-offset-2 hover:bg-slate-100 hover:text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-400"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        <span
          className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[9px] font-bold leading-none text-slate-700"
          aria-hidden="true"
        >
          i
        </span>
        {open ? "Hide" : "Why?"}
      </button>
      {open ? (
        <p
          id={panelId}
          role="note"
          className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] leading-snug text-slate-700 shadow-sm"
        >
          {hint}
        </p>
      ) : null}
    </span>
  );
}
