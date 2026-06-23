"use client";

import {
  aggregationModeDescription,
  aggregationModeShortLabel,
  monthEntryHint,
  rollupSourceLabel,
  type CascadeAggregationMode
} from "@/lib/cascadePresentation";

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
  label = "TC manager",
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
      title="Sole writer for official outcome / standards SSOT on this line"
    >
      {label}
    </span>
  );
}

export function StandardsKpiBadge({ className = "" }: { className?: string }) {
  return (
    <span
      className={`${badgeBase} bg-indigo-100 text-indigo-900 ring-1 ring-indigo-200 ${className}`}
      title="Standards development KPI — TC manager maintains stage counts"
    >
      Standards
    </span>
  );
}

export function ReadOnlyOutcomeBadge({
  readOnlyMonths,
  pendingProcessOwner,
  rollupSource,
  className = ""
}: {
  readOnlyMonths?: boolean;
  pendingProcessOwner?: boolean;
  rollupSource?: string | null;
  className?: string;
}) {
  if (!readOnlyMonths && !pendingProcessOwner) return null;
  const source = rollupSourceLabel(rollupSource);
  const title = pendingProcessOwner
    ? "Assign a process owner (TC manager) on the Individual Card before official entry"
    : source ?? "Synced / SSOT outcome — months are read-only";
  return (
    <span
      className={`${badgeBase} bg-slate-100 text-slate-700 ring-1 ring-slate-200 ${className}`}
      title={title}
    >
      {pendingProcessOwner ? "Awaiting owner" : "Read-only outcome"}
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
  reviewingManagerName?: string | null;
  matrixReviewerOverride?: boolean;
  crossDept?: boolean;
  className?: string;
}) {
  const hint = monthEntryHint({
    aggregationMode,
    isProcessOwner,
    readOnlyMonths,
    isStandardsKpi
  });
  return (
    <div className={`flex flex-wrap items-center gap-1 ${className}`}>
      <AggregationModeBadge mode={aggregationMode} />
      {isStandardsKpi ? <StandardsKpiBadge /> : null}
      <ProcessOwnerBadge isProcessOwner={isProcessOwner} />
      <TechnicalCommitteeBadge code={technicalCommittee?.code} name={technicalCommittee?.name} />
      <ReadOnlyOutcomeBadge
        readOnlyMonths={readOnlyMonths}
        pendingProcessOwner={pendingProcessOwner}
        rollupSource={rollupSource}
      />
      {crossDept ? <CrossDeptBadge /> : null}
      {reviewingManagerName ? (
        <MatrixReviewerBadge reviewerName={reviewingManagerName} isOverride={matrixReviewerOverride} />
      ) : null}
      {hint ? (
        <span className="w-full text-[11px] leading-snug text-slate-500" title={hint}>
          {hint}
        </span>
      ) : null}
    </div>
  );
}
