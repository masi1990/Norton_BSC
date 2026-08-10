"use client";

import { FormEvent, Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { CascadeHelpCallout } from "@/components/CascadeHelpCallout";
import { IndividualPerformancePeriodTabs } from "@/components/IndividualPerformancePeriodTabs";
import { SectionJumpNav } from "@/components/SectionJumpNav";
import { VersionConflictBanner } from "@/components/VersionConflictBanner";
import {
  achieveForReviewView,
  diffAchieveForReviewView,
  diffWeightedForReviewView,
  kriForReviewView,
  reviewDetailPresentationForView,
  REVIEW_PERIOD_TABS,
  reviewFields,
  reviewViewLabel,
  type ReviewPerformanceFields,
  type ReviewPerformanceView,
  type ReviewQuarterKey,
  weightedForReviewView
} from "@/lib/reviewPerformanceView";
import { tabPanelProps } from "@/lib/accessibleTabs";
import { apiJson, ApiRequestError } from "@/lib/api";
import { EvidenceViewSection } from "@/components/EvidenceViewSection";
import { performanceMonthInputClass } from "@/lib/performanceInputStyles";
import {
  achievementPercentClass,
  kriStatusClass,
  type KriStatus
} from "@/lib/kri";
import { ScorecardAchievementPercent } from "@/components/ScorecardAchievementPercent";
import { ScorecardTargetOutput } from "@/components/ScorecardTargetOutput";
import { ScorecardWeightedScore } from "@/components/ScorecardWeightedScore";
import { linePerformanceDisplay, reviewFieldsToPerfSlice } from "@/lib/proRataPerformanceDisplay";

type Perspective = "Financial" | "Customer" | "InternalProcess" | "LearningAndGrowth";
type QuarterKey = ReviewQuarterKey;
type PerformanceView = ReviewPerformanceView;

type Fy = { id: string; year: number; isActive?: boolean };
type Me = { id: string; role: string };

type PerformanceMetrics = {
  months: number[];
  q1Total: number;
  q2Total: number;
  q3Total: number;
  q4Total: number;
  q1Achieve: number;
  q2Achieve: number;
  q3Achieve: number;
  q4Achieve: number;
  q1Weighted: number;
  q2Weighted: number;
  q3Weighted: number;
  q4Weighted: number;
  cumulativeTotal: number;
  cumulativeAchieve: number;
  cumulativeWeighted: number;
};

type ModerationItem = {
  scorecardId: string;
  version: number;
  status: string;
  userId: string;
  userName: string;
  userIsActive?: boolean;
  processingFrozen?: boolean;
  department: string;
  corporateKpiId: string;
  initiativeId: string | null;
  kpiNo: number;
  kpiTitle: string;
  perspective: Perspective;
  measure: string;
  weight: number;
  targetOutput: number;
  months: number[];
  moderatedMonths: number[];
  q1Total: number;
  q2Total: number;
  q3Total: number;
  q4Total: number;
  q1Achieve: number;
  q2Achieve: number;
  q3Achieve: number;
  q4Achieve: number;
  q1Weighted: number;
  q2Weighted: number;
  q3Weighted: number;
  q4Weighted: number;
  cumulativeAchieve: number;
  cumulativeWeighted: number;
  kri?: {
    q1: KriStatus;
    q2: KriStatus;
    q3: KriStatus;
    q4: KriStatus;
    cumulative: KriStatus;
  };
  self: PerformanceMetrics;
  moderated: PerformanceMetrics & {
    moderatedBy: { id: string; name: string } | null;
    moderatedAt: string | null;
  };
  difference: {
    q1Achieve: number;
    q2Achieve: number;
    q3Achieve: number;
    q4Achieve: number;
    cumulativeAchieve: number;
    q1Weighted: number;
    q2Weighted: number;
    q3Weighted: number;
    q4Weighted: number;
    cumulativeWeighted: number;
  };
};

type OverviewResponse = {
  fiscalYearId: string;
  fiscalYear: number;
  count: number;
  items: ModerationItem[];
};

type KpiGroup = {
  groupKey: string;
  kpiTitle: string;
  kpiNo: number;
  perspective: Perspective;
  employees: ModerationItem[];
};

const MONTH_KEYS = [
  "month1", "month2", "month3", "month4", "month5", "month6",
  "month7", "month8", "month9", "month10", "month11", "month12"
] as const;

const PERSPECTIVE_ORDER: readonly Perspective[] = [
  "Financial",
  "Customer",
  "InternalProcess",
  "LearningAndGrowth"
];

const PERSP_LABEL: Record<Perspective, string> = {
  Financial: "Financial",
  Customer: "Customer",
  InternalProcess: "Internal process",
  LearningAndGrowth: "Learning & growth"
};

const PERSPECTIVE_STYLES: Record<
  Perspective,
  { surface: string; header: string; border: string; pillText: string; swatch: string }
> = {
  Financial: {
    surface: "bg-sky-50",
    header: "bg-sky-100",
    border: "border-sky-200",
    pillText: "text-sky-900",
    swatch: "bg-sky-400"
  },
  Customer: {
    surface: "bg-emerald-50",
    header: "bg-emerald-100",
    border: "border-emerald-200",
    pillText: "text-emerald-900",
    swatch: "bg-emerald-400"
  },
  InternalProcess: {
    surface: "bg-amber-50",
    header: "bg-amber-100",
    border: "border-amber-200",
    pillText: "text-amber-900",
    swatch: "bg-amber-400"
  },
  LearningAndGrowth: {
    surface: "bg-violet-50",
    header: "bg-violet-100",
    border: "border-violet-200",
    pillText: "text-violet-900",
    swatch: "bg-violet-400"
  }
};

const STATUS_FILTER_OPTIONS = ["Draft", "Submitted", "Moderated", "Approved", "Locked"] as const;
const PAGE_SIZE = 5;

const fmt = (value: number, digits = 2) => (Number.isFinite(value) ? value.toFixed(digits) : "—");

const fmtDiff = (value: number) => {
  if (!Number.isFinite(value) || Math.abs(value) < 0.005) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(2)}`;
};

const achieveFor = (item: ModerationItem, view: PerformanceView): number =>
  achieveForReviewView(item, view);

const weightedFor = (item: ModerationItem, view: PerformanceView): number =>
  weightedForReviewView(item, view);

const selfTotalFor = (item: ModerationItem, quarter: QuarterKey) => {
  switch (quarter) {
    case "Q1": return item.self.q1Total;
    case "Q2": return item.self.q2Total;
    case "Q3": return item.self.q3Total;
    case "Q4": return item.self.q4Total;
  }
};

const modTotalFor = (item: ModerationItem, quarter: QuarterKey) => {
  switch (quarter) {
    case "Q1": return item.moderated.q1Total;
    case "Q2": return item.moderated.q2Total;
    case "Q3": return item.moderated.q3Total;
    case "Q4": return item.moderated.q4Total;
  }
};

const selfWeightedForQuarter = (item: ModerationItem, quarter: QuarterKey) => {
  switch (quarter) {
    case "Q1": return item.self.q1Weighted;
    case "Q2": return item.self.q2Weighted;
    case "Q3": return item.self.q3Weighted;
    case "Q4": return item.self.q4Weighted;
  }
};

const modWeightedForQuarter = (item: ModerationItem, quarter: QuarterKey) => {
  switch (quarter) {
    case "Q1": return item.q1Weighted;
    case "Q2": return item.q2Weighted;
    case "Q3": return item.q3Weighted;
    case "Q4": return item.q4Weighted;
  }
};

const kriFor = (item: ModerationItem, view: PerformanceView) =>
  kriForReviewView(
    {
      weight: item.weight,
      q1Total: item.q1Total,
      q2Total: item.q2Total,
      q3Total: item.q3Total,
      q4Total: item.q4Total,
      q1Achieve: item.q1Achieve,
      q2Achieve: item.q2Achieve,
      q3Achieve: item.q3Achieve,
      q4Achieve: item.q4Achieve,
      q1Weighted: item.q1Weighted,
      q2Weighted: item.q2Weighted,
      q3Weighted: item.q3Weighted,
      q4Weighted: item.q4Weighted,
      cumulativeAchieve: item.cumulativeAchieve,
      cumulativeWeighted: item.cumulativeWeighted,
      cumulativeTotal: item.moderated.cumulativeTotal,
      kri: item.kri,
      months: item.moderatedMonths,
      measure: item.measure
    },
    view,
    item.targetOutput,
    item.measure
  );

const groupKeyFor = (item: ModerationItem) => `${item.corporateKpiId}:${item.initiativeId ?? ""}`;

const MODERATION_STATUS_TONE: Record<string, string> = {
  Draft: "bg-slate-200 text-slate-800",
  Submitted: "bg-sky-100 text-sky-900",
  Moderated: "bg-violet-100 text-violet-900",
  Approved: "bg-emerald-100 text-emerald-900",
  Locked: "bg-zinc-300 text-zinc-900"
};

const moderationStatusLabel = (status: string) => {
  switch (status) {
    case "Draft":
      return "Not self evaluated";
    case "Submitted":
      return "Awaiting moderation";
    case "Moderated":
      return "Moderated";
    case "Approved":
      return "Approved";
    case "Locked":
      return "Locked";
    default:
      return status;
  }
};

function ModerationStatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium ${MODERATION_STATUS_TONE[status] ?? "bg-slate-100 text-slate-700"}`}
    >
      {moderationStatusLabel(status)}
    </span>
  );
}

const isBulkSelectable = (item: ModerationItem) =>
  !item.processingFrozen && (item.status === "Submitted" || item.status === "Moderated");

const canEditModeration = (item: ModerationItem, allowApprovedOverride = false) =>
  !item.processingFrozen &&
  item.status !== "Locked" &&
  item.status !== "Draft" &&
  (item.status !== "Approved" || allowApprovedOverride);

const canApproveModeration = (item: ModerationItem) =>
  !item.processingFrozen && (item.status === "Submitted" || item.status === "Moderated");

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-90" : ""}`}
      viewBox="0 0 20 20"
      fill="currentColor"
      aria-hidden="true"
    >
      <path
        fillRule="evenodd"
        d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z"
        clipRule="evenodd"
      />
    </svg>
  );
}

function ModerationPerformanceTable({
  item,
  view,
  draftMonths,
  onDraftChange,
  canEdit,
  inputsDisabled = false
}: {
  item: ModerationItem;
  view: PerformanceView;
  draftMonths: string[];
  onDraftChange: (monthIndex: number, value: string) => void;
  canEdit: boolean;
  inputsDisabled?: boolean;
}) {
  const presentation = reviewDetailPresentationForView(view);
  const quarters = presentation.quarters;
  const monthIndexes = presentation.kind === "months" ? presentation.monthIndexes : [];
  const isQuarterlyAverage = presentation.kind === "quarterlyAverage";
  const moderatedFields: ReviewPerformanceFields = {
    weight: item.weight,
    q1Total: item.q1Total,
    q2Total: item.q2Total,
    q3Total: item.q3Total,
    q4Total: item.q4Total,
    q1Achieve: item.q1Achieve,
    q2Achieve: item.q2Achieve,
    q3Achieve: item.q3Achieve,
    q4Achieve: item.q4Achieve,
    q1Weighted: item.q1Weighted,
    q2Weighted: item.q2Weighted,
    q3Weighted: item.q3Weighted,
    q4Weighted: item.q4Weighted,
    cumulativeAchieve: item.cumulativeAchieve,
    cumulativeWeighted: item.cumulativeWeighted
  };
  const diffAchieve = diffAchieveForReviewView(moderatedFields, item.self, view);
  const diffWeighted = diffWeightedForReviewView(moderatedFields, item.self, view);
  const selfFields = reviewFields(item.self, item.weight);
  const selfDisplay = linePerformanceDisplay(
    reviewFieldsToPerfSlice(selfFields),
    view,
    item.targetOutput,
    item.weight,
    item.measure
  );
  const moderatedDisplay = linePerformanceDisplay(
    reviewFieldsToPerfSlice(moderatedFields),
    view,
    item.targetOutput,
    item.weight,
    item.measure
  );
  const selfAchieve = achieveForReviewView(selfFields, view);
  const modAchieve = achieveFor(item, view);
  const modWeighted = weightedFor(item, view);
  const selfWeighted = weightedForReviewView(selfFields, view);

  return (
    <div className="w-full max-w-full overflow-x-auto pb-2">
      <table className={`w-full text-left text-xs ${view === "all" ? "min-w-[88rem]" : isQuarterlyAverage ? "min-w-[56rem]" : "min-w-[48rem]"}`}>
        <thead className="text-slate-500">
          <tr>
            <th className="py-1 pr-3 font-medium">Source</th>
            <th className="py-1 pr-3 font-medium">
              Target
              <span className="mt-0.5 block text-[10px] font-normal normal-case text-slate-400">Annual plan</span>
            </th>
            <th className="py-1 pr-3 font-medium">Weight</th>
            {isQuarterlyAverage
              ? quarters.map((q) => (
                <th key={`${q}-weighted`} className="py-1 pr-3 font-medium">
                  {q} weighted
                </th>
              ))
              : monthIndexes.map((idx) => (
                <th key={idx} className="py-1 pr-3 font-medium">
                  M{idx + 1}
                </th>
              ))}
            {!isQuarterlyAverage ? quarters.map((q) => (
              <th key={`${q}-total`} className="py-1 pr-3 font-medium">
                {q} total
              </th>
            )) : null}
            <th className="py-1 pr-3 font-medium">{reviewViewLabel(view)} achievement</th>
            <th className="py-1 font-medium">{isQuarterlyAverage ? "Average weighted" : "Weighted"}</th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-slate-200 bg-slate-50/80 text-slate-800">
            <td className="py-2 pr-3 font-semibold text-slate-600">Self-evaluated</td>
            <td className="py-2 pr-3 tabular-nums">
              <ScorecardTargetOutput annualTarget={item.targetOutput} period={view} compact />
            </td>
            <td className="py-2 pr-3 tabular-nums">{item.weight.toFixed(1)}%</td>
            {isQuarterlyAverage
              ? quarters.map((q) => (
                <td key={`${q}-self-weighted`} className="py-2 pr-3 tabular-nums font-medium">
                  {fmt(selfWeightedForQuarter(item, q))}
                </td>
              ))
              : monthIndexes.map((idx) => (
                <td key={idx} className="py-2 pr-3 tabular-nums">
                  {fmt(Number(item.self.months[idx] ?? 0))}
                </td>
              ))}
            {!isQuarterlyAverage ? quarters.map((q) => (
              <td key={`${q}-self-total`} className="py-2 pr-3 tabular-nums font-medium">
                {fmt(selfTotalFor(item, q))}
              </td>
            )) : null}
            <td className="py-2 pr-3 tabular-nums">
              <ScorecardAchievementPercent
                achievePercent={selfAchieve}
                uncappedAchievePercent={selfDisplay?.uncappedAchieve}
                compact
              />
            </td>
            <td className="py-2 tabular-nums font-medium">
              <ScorecardWeightedScore
                weighted={selfWeighted}
                achievePercent={selfAchieve}
                weight={item.weight}
                compact
              />
            </td>
          </tr>
          <tr className="border-t border-amber-200 bg-amber-50/60 text-slate-900">
            <td className="py-2 pr-3 font-semibold text-amber-900">Moderated</td>
            <td className="py-2 pr-3 tabular-nums text-slate-500">
              <ScorecardTargetOutput annualTarget={item.targetOutput} period={view} compact />
            </td>
            <td className="py-2 pr-3 tabular-nums text-slate-500">{item.weight.toFixed(1)}%</td>
            {isQuarterlyAverage
              ? quarters.map((q) => (
                <td key={`${q}-mod-weighted`} className="py-2 pr-3 tabular-nums font-medium">
                  {fmt(modWeightedForQuarter(item, q))}
                </td>
              ))
              : monthIndexes.map((idx) => (
                <td key={idx} className="py-1 pr-3 tabular-nums">
                  {canEdit ? (
                    <input
                      type="number"
                      step="any"
                      disabled={inputsDisabled}
                      className={performanceMonthInputClass({ accent: "moderation", saving: inputsDisabled })}
                      value={draftMonths[idx] ?? "0"}
                      onChange={(e) => onDraftChange(idx, e.target.value)}
                      onWheel={(e) => e.currentTarget.blur()}
                      aria-label={`Moderated month ${idx + 1}`}
                    />
                  ) : (
                    fmt(Number(item.moderated.months[idx] ?? 0))
                  )}
                </td>
              ))}
            {!isQuarterlyAverage ? quarters.map((q) => (
              <td key={`${q}-mod-total`} className="py-2 pr-3 tabular-nums font-medium">
                {fmt(modTotalFor(item, q))}
              </td>
            )) : null}
            <td className="py-2 pr-3 tabular-nums">
              <ScorecardAchievementPercent
                achievePercent={modAchieve}
                uncappedAchievePercent={moderatedDisplay?.uncappedAchieve}
                compact
              />
            </td>
            <td className="py-2 tabular-nums font-medium">
              <ScorecardWeightedScore
                weighted={modWeighted}
                achievePercent={modAchieve}
                weight={item.weight}
                compact
              />
            </td>
          </tr>
          <tr className="border-t border-slate-100 text-slate-600">
            <td colSpan={3 + (isQuarterlyAverage ? quarters.length : monthIndexes.length + quarters.length)} className="py-1 pr-3 text-right font-medium">
              Difference (moderated − self)
            </td>
            <td className="py-1 pr-3 tabular-nums">{fmtDiff(diffAchieve)} pp</td>
            <td className="py-1 tabular-nums">{fmtDiff(diffWeighted)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function ModerationDetail({
  item,
  view,
  onSaved,
  onVersionConflict,
  allowApprovedOverride = false
}: {
  item: ModerationItem;
  view: PerformanceView;
  onSaved: () => void;
  onVersionConflict?: (label: string) => void;
  allowApprovedOverride?: boolean;
}) {
  const [draftMonths, setDraftMonths] = useState<string[]>(() =>
    item.moderated.months.map((value) => String(value))
  );
  const [sameAsSelf, setSameAsSelf] = useState(false);
  const [saving, setSaving] = useState(false);
  const saveInFlightRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [finalizeOpen, setFinalizeOpen] = useState(false);
  const [rationale, setRationale] = useState("");
  const versionRef = useRef(item.version);

  useEffect(() => {
    versionRef.current = item.version;
  }, [item.version]);

  const canEdit = canEditModeration(item, allowApprovedOverride);
  const canApprove = canApproveModeration(item);

  useEffect(() => {
    setDraftMonths(item.moderated.months.map((value) => String(value)));
    setSameAsSelf(false);
  }, [item.scorecardId]);

  const save = async (options?: { copyFromSelf?: boolean }) => {
    if (!canEdit || saving || saveInFlightRef.current) return;
    saveInFlightRef.current = true;
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const body: Record<string, number | boolean> = { version: versionRef.current };
      if (options?.copyFromSelf) {
        body.copyFromSelf = true;
      } else {
        draftMonths.forEach((value, idx) => {
          body[MONTH_KEYS[idx]!] = Number(value || 0);
        });
      }
      const updated = await apiJson<{ version: number }>(`/api/moderation/${item.scorecardId}/months`, {
        method: "PATCH",
        body: JSON.stringify(body)
      });
      versionRef.current = updated.version;
      setMessage(options?.copyFromSelf ? "Moderated values copied from self-evaluation and saved." : "Moderated performance saved.");
      onSaved();
    } catch (e) {
      const isConflict =
        e instanceof ApiRequestError && (e.code === "VERSION_CONFLICT" || e.status === 409);
      if (isConflict) {
        onVersionConflict?.(`${item.userName} · ${item.kpiTitle}`);
        onSaved();
        setError("This scorecard was updated elsewhere — latest values loaded. Review your edits and save again.");
      } else {
        setError(e instanceof Error ? e.message : "Save failed");
      }
    } finally {
      saveInFlightRef.current = false;
      setSaving(false);
    }
  };

  const finalize = async (e: FormEvent) => {
    e.preventDefault();
    if (!canApprove) return;
    setError(null);
    try {
      await apiJson(`/api/moderation/${item.scorecardId}/finalize`, {
        method: "POST",
        body: JSON.stringify({ rationale })
      });
      setFinalizeOpen(false);
      setRationale("");
      setMessage("Scorecard approved.");
      onSaved();
    } catch (ex) {
      setError(ex instanceof Error ? ex.message : "Failed");
    }
  };

  return (
    <div className="space-y-4 rounded-lg border border-amber-200 bg-amber-50/40 p-4">
      {item.processingFrozen ? (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          <p className="font-medium">Scorecard frozen</p>
          <p className="mt-1 text-xs text-amber-900">
            {item.userName}&apos;s account is inactive. Their scorecard is view-only at the current stage and cannot
            be moderated or approved.
          </p>
        </div>
      ) : null}
      <section>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h4 className="text-sm font-semibold text-slate-900">
              {view === "all"
                ? "All months"
                : view === "cumulative"
                  ? "Year-end quarterly average"
                : view === "halfYear"
                  ? "Half-year months (M1–6)"
                  : `${view} months`}{" "}
              — self-evaluated vs moderated
            </h4>
            <p className="mt-1 text-xs text-slate-600">
              {view === "cumulative"
                ? "Year-end average summarizes Q1-Q4 weighted scores. Switch to a month or cumulative tab to edit moderated monthly performance."
                : "Target and weight are unchanged. Self-evaluated values are read-only; enter moderated monthly performance below."}
            </p>
          </div>
          {item.moderated.moderatedBy ? (
            <p className="text-xs text-slate-600">
              Last moderated by{" "}
              <span className="font-medium text-slate-900">{item.moderated.moderatedBy.name}</span>
              {item.moderated.moderatedAt
                ? ` · ${new Date(item.moderated.moderatedAt).toLocaleString()}`
                : null}
            </p>
          ) : (
            <p className="text-xs text-slate-500">Not moderated yet — defaults match self-evaluation.</p>
          )}
        </div>
        <div className="mt-3">
          <ModerationPerformanceTable
            item={item}
            view={view}
            draftMonths={draftMonths}
            onDraftChange={(monthIndex, value) => {
              setSameAsSelf(false);
              setDraftMonths((prev) => {
                const next = [...prev];
                next[monthIndex] = value;
                return next;
              });
            }}
            canEdit={canEdit}
            inputsDisabled={saving}
          />
        </div>
      </section>

      {canEdit ? (
        <div className="flex flex-wrap items-center gap-3 border-t border-amber-200/80 pt-3">
          <label className="inline-flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={sameAsSelf}
              disabled={saving}
              onChange={(e) => {
                const checked = e.target.checked;
                setSameAsSelf(checked);
                if (checked) {
                  setDraftMonths(item.self.months.map((value) => String(value)));
                }
              }}
            />
            Same as self-evaluated (copy &amp; save)
          </label>
          <button
            type="button"
            disabled={saving}
            onClick={() => void save(sameAsSelf ? { copyFromSelf: true } : undefined)}
                    className="border-2 border-amber-600 bg-amber-50 px-3 py-1.5 text-sm font-medium text-amber-950 hover:bg-amber-100 disabled:opacity-50"
          >
            {saving ? "Saving…" : "Save moderated"}
          </button>
          <button
            type="button"
            disabled={!canApprove || saving}
            className="text-sm font-medium text-amber-900 underline disabled:cursor-not-allowed disabled:opacity-40"
            onClick={() => setFinalizeOpen(true)}
          >
            Approve
          </button>
        </div>
      ) : (
        <p className="text-xs text-slate-500">
          {item.processingFrozen
            ? "Employee account inactive — scorecard frozen at current stage."
            : item.status === "Draft"
              ? "Awaiting employee self-evaluation submit."
              : "This line is locked."}
        </p>
      )}

      {error ? <p className="text-xs text-rose-700">{error}</p> : null}
      {message ? <p className="text-xs text-emerald-700">{message}</p> : null}

      <EvidenceViewSection scorecardId={item.scorecardId} />

      {finalizeOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={finalize} className="w-full max-w-md rounded-xl border bg-white p-5 shadow-lg">
            <h3 className="text-lg font-semibold">Approve moderated scorecard</h3>
            <p className="mt-1 text-xs text-slate-500">
              {item.userName} · {item.kpiTitle}
            </p>
            <p className="mt-2 text-sm text-slate-600">Status will change to <strong>Approved</strong>.</p>
            <label className="mt-3 block text-sm">
              Rationale
              <textarea
                required
                minLength={3}
                className="mt-1 w-full rounded border border-slate-300 p-2"
                rows={4}
                value={rationale}
                onChange={(e) => setRationale(e.target.value)}
              />
            </label>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="rounded border px-3 py-1.5" onClick={() => setFinalizeOpen(false)}>
                Cancel
              </button>
              <button type="submit" className="rounded bg-slate-900 px-3 py-1.5 text-white">
                Confirm
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}

function EmployeeRow({
  item,
  view,
  expanded,
  selected,
  onToggleSelect,
  onToggleDetails,
  onSaved,
  onVersionConflict,
  allowApprovedOverride
}: {
  item: ModerationItem;
  view: PerformanceView;
  expanded: boolean;
  selected: boolean;
  onToggleSelect: (scorecardId: string) => void;
  onToggleDetails: (scorecardId: string) => void;
  onSaved: () => void;
  onVersionConflict?: (label: string) => void;
  allowApprovedOverride: boolean;
}) {
  const achieve = achieveFor(item, view);
  const weighted = weightedFor(item, view);
  const kri = kriFor(item, view);
  const selfAchieve = achieveForReviewView(reviewFields(item.self, item.weight), view);
  const hasDiff = Math.abs(achieve - selfAchieve) >= 0.05;
  const selectable = isBulkSelectable(item);

  return (
    <Fragment>
      <tr className={`border-t border-slate-100/80 ${selected ? "bg-amber-50/70" : "bg-white/60"}`}>
        <td className="px-3 py-2.5">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-slate-300"
            checked={selected}
            disabled={!selectable}
            onChange={() => onToggleSelect(item.scorecardId)}
            aria-label={`Select ${item.userName} for bulk moderation`}
          />
        </td>
        <td className="px-4 py-2.5">
          <div className="font-medium text-slate-900">{item.userName}</div>
          <div className="text-xs text-slate-500">{item.department}</div>
          {item.processingFrozen ? (
            <span className="mt-1 inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-900">
              Inactive · frozen
            </span>
          ) : null}
        </td>
        <td className="px-4 py-2.5 text-right tabular-nums">
          <span className={achievementPercentClass(achieve)}>{fmt(achieve)}%</span>
          {hasDiff ? (
            <div className="text-[10px] text-slate-500">Self: {fmt(selfAchieve)}%</div>
          ) : null}
        </td>
        <td className="px-4 py-2.5 text-right tabular-nums text-slate-800">{fmt(weighted)}</td>
        <td className="px-4 py-2.5">
          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${kriStatusClass(kri)}`}>
            {kri ?? "—"}
          </span>
        </td>
        <td className="px-4 py-2.5">
          <ModerationStatusBadge status={item.status} />
        </td>
        <td className="px-4 py-2.5 text-xs text-slate-600">
          {item.moderated.moderatedBy ? item.moderated.moderatedBy.name : "—"}
        </td>
        <td className="px-4 py-2.5 text-right">
          <button
            type="button"
            className="text-sm font-medium text-amber-800 hover:underline"
            onClick={() => onToggleDetails(item.scorecardId)}
          >
            {expanded ? "Hide details" : "Details"}
          </button>
        </td>
      </tr>
      {expanded ? (
        <tr className="border-t border-slate-100/80 bg-white/40">
          <td colSpan={8} className="max-w-0 px-4 py-3">
            <ModerationDetail
              item={item}
              view={view}
              onSaved={onSaved}
              onVersionConflict={onVersionConflict}
              allowApprovedOverride={allowApprovedOverride}
            />
          </td>
        </tr>
      ) : null}
    </Fragment>
  );
}

function KpiGroupCard({
  group,
  view,
  open,
  onToggleOpen,
  expandedScorecardId,
  allowApprovedOverride,
  selectedIds,
  onToggleSelect,
  onToggleDetails,
  onSaved,
  onVersionConflict
}: {
  group: KpiGroup;
  view: PerformanceView;
  open: boolean;
  onToggleOpen: () => void;
  expandedScorecardId: Set<string>;
  allowApprovedOverride: boolean;
  selectedIds: Set<string>;
  onToggleSelect: (scorecardId: string) => void;
  onToggleDetails: (scorecardId: string) => void;
  onSaved: () => void;
  onVersionConflict?: (label: string) => void;
}) {
  const employees = group.employees;
  const count = employees.length;
  const avgAchieve = count === 0 ? 0 : employees.reduce((sum, e) => sum + achieveFor(e, view), 0) / count;
  const addressCount = employees.filter((e) => kriFor(e, view) === "ADDRESS").length;
  const selfEvaluatedCount = employees.filter((e) => e.status === "Submitted").length;
  const moderatedCount = employees.filter((e) => e.moderated.moderatedBy).length;

  return (
    <article className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-sm">
      <header className="flex items-start gap-3 px-4 py-3">
        <button
          type="button"
          onClick={onToggleOpen}
          className="mt-0.5 flex shrink-0 items-center text-slate-500 hover:text-slate-800"
          aria-expanded={open}
        >
          <Chevron open={open} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-400">KPI {group.kpiNo}</span>
            <button type="button" onClick={onToggleOpen} className="text-left text-base font-semibold text-slate-900">
              {group.kpiTitle}
            </button>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
            <span>
              Avg moderated achievement:{" "}
              <span className={`tabular-nums ${achievementPercentClass(avgAchieve)}`}>{fmt(avgAchieve)}%</span>
            </span>
            {addressCount > 0 ? (
              <span className="text-rose-700">{addressCount} need attention</span>
            ) : (
              <span className="text-emerald-700">All on track</span>
            )}
            {selfEvaluatedCount > 0 ? (
              <span className="text-sky-700">{selfEvaluatedCount} self evaluated</span>
            ) : null}
            {moderatedCount > 0 ? (
              <span className="text-amber-800">{moderatedCount} moderated</span>
            ) : null}
          </div>
        </div>
      </header>

      {open ? (
        <div className="border-t border-slate-100">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-3 py-2 font-medium">
                  <span className="sr-only">Select</span>
                </th>
                <th className="px-4 py-2 font-medium">Employee</th>
                <th className="px-4 py-2 text-right font-medium">Moderated achieve</th>
                <th className="px-4 py-2 text-right font-medium">Weighted</th>
                <th className="px-4 py-2 font-medium">KRI</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 font-medium">Moderator</th>
                <th className="px-4 py-2 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {employees.map((item) => (
                <EmployeeRow
                  key={item.scorecardId}
                  item={item}
                  view={view}
                  expanded={expandedScorecardId.has(item.scorecardId)}
                  selected={selectedIds.has(item.scorecardId)}
                  onToggleSelect={onToggleSelect}
                  onToggleDetails={onToggleDetails}
                  onSaved={onSaved}
                  onVersionConflict={onVersionConflict}
                  allowApprovedOverride={allowApprovedOverride}
                />
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </article>
  );
}

export default function ModerationPortalPage() {
  const [fiscalYears, setFiscalYears] = useState<Fy[]>([]);
  const [fyId, setFyId] = useState("");
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [view, setView] = useState<PerformanceView>("Q1");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [employeeFilter, setEmployeeFilter] = useState("all");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [kriFilter, setKriFilter] = useState<"all" | "OK" | "ADDRESS">("all");
  const [quadrant, setQuadrant] = useState<"all" | Perspective>("all");
  const [page, setPage] = useState(1);
  const [expandedScorecardIds, setExpandedScorecardIds] = useState<Set<string>>(() => new Set());
  const [groupOpenState, setGroupOpenState] = useState<Record<string, boolean>>({});
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkFinalizeOpen, setBulkFinalizeOpen] = useState(false);
  const [bulkRationale, setBulkRationale] = useState("");
  const [bulkWorking, setBulkWorking] = useState(false);
  const [bulkMessage, setBulkMessage] = useState<string | null>(null);
  const [versionConflict, setVersionConflict] = useState<{ labels: string[] } | null>(null);
  const [me, setMe] = useState<Me | null>(null);

  const reportVersionConflict = useCallback((label: string) => {
    setVersionConflict((prev) => ({
      labels: [...new Set([...(prev?.labels ?? []), label])]
    }));
  }, []);

  const loadOverview = useCallback(async (fiscalYearId: string, options?: { silent?: boolean }) => {
    if (!fiscalYearId) return;
    const silent = options?.silent ?? false;
    if (!silent) setLoading(true);
    setErr(null);
    try {
      const data = await apiJson<OverviewResponse>(
        `/api/moderation/performance-overview?fiscalYearId=${encodeURIComponent(fiscalYearId)}`
      );
      setOverview(data);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load");
      if (!silent) setOverview(null);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const refreshOverview = useCallback(async () => {
    if (!fyId) return;
    const scrollY = window.scrollY;
    await loadOverview(fyId, { silent: true });
    requestAnimationFrame(() => window.scrollTo(0, scrollY));
  }, [fyId, loadOverview]);

  const loadInitial = useCallback(async () => {
    setErr(null);
    try {
      const [user, fy] = await Promise.all([
        apiJson<Me>("/api/auth/me").catch(() => null),
        apiJson<Fy[]>("/api/ref/fiscal-years?all=1")
      ]);
      setMe(user);
      setFiscalYears(fy);
      const active = fy.find((f) => f.isActive) ?? fy[0];
      setFyId(active?.id ?? "");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to load");
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => loadInitial());
  }, [loadInitial]);

  useEffect(() => {
    if (!fyId) return;
    void Promise.resolve().then(() => loadOverview(fyId));
  }, [fyId, loadOverview]);

  const resetPaging = useCallback(() => {
    setPage(1);
    setExpandedScorecardIds(new Set());
    setGroupOpenState({});
    setSelectedIds(new Set());
  }, []);

  const isGroupOpen = useCallback(
    (group: KpiGroup) =>
      group.groupKey in groupOpenState
        ? groupOpenState[group.groupKey]!
        : group.employees.length <= 3,
    [groupOpenState]
  );

  const toggleGroupOpen = useCallback((group: KpiGroup) => {
    setGroupOpenState((prev) => {
      const currentlyOpen =
        group.groupKey in prev ? prev[group.groupKey]! : group.employees.length <= 3;
      return { ...prev, [group.groupKey]: !currentlyOpen };
    });
  }, []);

  const openDetails = useCallback((scorecardId: string, group: KpiGroup) => {
    setGroupOpenState((prev) => {
      const currentlyOpen =
        group.groupKey in prev ? prev[group.groupKey]! : group.employees.length <= 3;
      if (currentlyOpen) return prev;
      return { ...prev, [group.groupKey]: true };
    });
    setExpandedScorecardIds((current) => {
      const next = new Set(current);
      if (next.has(scorecardId)) {
        next.delete(scorecardId);
      } else {
        next.add(scorecardId);
      }
      return next;
    });
  }, []);

  const employees = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of overview?.items ?? []) {
      map.set(item.userId, item.userName);
    }
    return [...map.entries()].sort((a, b) => a[1].localeCompare(b[1]));
  }, [overview?.items]);

  const departments = useMemo(() => {
    const names = new Set((overview?.items ?? []).map((item) => item.department));
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [overview?.items]);

  const filteredItems = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (overview?.items ?? []).filter((item) => {
      if (employeeFilter !== "all" && item.userId !== employeeFilter) return false;
      if (departmentFilter !== "all" && item.department !== departmentFilter) return false;
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (kriFilter !== "all" && kriFor(item, view) !== kriFilter) return false;
      if (term) {
        const haystack = `${item.userName} ${item.department} ${item.kpiTitle}`.toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      return true;
    });
  }, [overview?.items, employeeFilter, departmentFilter, statusFilter, kriFilter, search, view]);

  const flatGroups = useMemo(() => {
    const byPerspective = new Map<Perspective, Map<string, ModerationItem[]>>();
    for (const p of PERSPECTIVE_ORDER) byPerspective.set(p, new Map());

    for (const item of filteredItems) {
      const groups = byPerspective.get(item.perspective)!;
      const key = groupKeyFor(item);
      const list = groups.get(key) ?? [];
      list.push(item);
      groups.set(key, list);
    }

    const result: KpiGroup[] = [];
    for (const perspective of PERSPECTIVE_ORDER) {
      if (quadrant !== "all" && perspective !== quadrant) continue;
      const groups = byPerspective.get(perspective)!;
      const kpiGroups: KpiGroup[] = Array.from(groups.entries()).map(([groupKey, emps]) => {
        const sorted = [...emps].sort((a, b) => a.userName.localeCompare(b.userName));
        return {
          groupKey,
          kpiTitle: sorted[0]!.kpiTitle,
          kpiNo: sorted[0]!.kpiNo,
          perspective,
          employees: sorted
        };
      });
      kpiGroups.sort((a, b) => a.kpiNo - b.kpiNo);
      result.push(...kpiGroups);
    }
    return result;
  }, [filteredItems, quadrant]);

  const totalPages = Math.max(1, Math.ceil(flatGroups.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageGroups = useMemo(
    () => flatGroups.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE),
    [flatGroups, currentPage]
  );

  const pageSections = useMemo(() => {
    const sections: Array<{ perspective: Perspective; groups: KpiGroup[] }> = [];
    for (const group of pageGroups) {
      const last = sections[sections.length - 1];
      if (last && last.perspective === group.perspective) {
        last.groups.push(group);
      } else {
        sections.push({ perspective: group.perspective, groups: [group] });
      }
    }
    return sections;
  }, [pageGroups]);

  const selfEvaluatedCount = useMemo(
    () => filteredItems.filter((i) => i.status === "Submitted").length,
    [filteredItems]
  );

  const selectableItems = useMemo(
    () => filteredItems.filter(isBulkSelectable),
    [filteredItems]
  );

  const selectedItems = useMemo(
    () => filteredItems.filter((item) => selectedIds.has(item.scorecardId)),
    [filteredItems, selectedIds]
  );

  const toggleSelect = useCallback((scorecardId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(scorecardId)) next.delete(scorecardId);
      else next.add(scorecardId);
      return next;
    });
  }, []);

  const selectAllEligible = useCallback(() => {
    setSelectedIds(new Set(selectableItems.map((item) => item.scorecardId)));
  }, [selectableItems]);

  const clearSelection = useCallback(() => {
    setSelectedIds(new Set());
  }, []);

  const runBulkCopyFromSelf = async () => {
    if (selectedIds.size === 0 || bulkWorking) return;
    setBulkWorking(true);
    setBulkMessage(null);
    setErr(null);
    try {
      const data = await apiJson<{ succeeded: number; failed: number; total: number }>(
        "/api/moderation/bulk/months",
        {
          method: "POST",
          body: JSON.stringify({
            scorecardIds: [...selectedIds],
            copyFromSelf: true
          })
        }
      );
      setBulkMessage(
        `Copied self-evaluated values for ${data.succeeded}/${data.total} scorecard${data.total === 1 ? "" : "s"}.`
      );
      clearSelection();
      await refreshOverview();
    } catch (e) {
      const isConflict =
        e instanceof ApiRequestError && (e.code === "VERSION_CONFLICT" || e.status === 409);
      if (isConflict) {
        await refreshOverview();
        setVersionConflict((prev) => ({
          labels: [
            ...new Set([
              ...(prev?.labels ?? []),
              ...selectedItems.map((item) => `${item.userName} · ${item.kpiTitle}`)
            ])
          ]
        }));
        setErr("One or more scorecards were updated elsewhere — latest values loaded. Review and try again.");
      } else {
        setErr(e instanceof Error ? e.message : "Bulk save failed");
      }
    } finally {
      setBulkWorking(false);
    }
  };

  const runBulkApprove = async (e: FormEvent) => {
    e.preventDefault();
    if (selectedIds.size === 0 || bulkWorking) return;
    setBulkWorking(true);
    setBulkMessage(null);
    setErr(null);
    try {
      const data = await apiJson<{ succeeded: number; failed: number; total: number }>(
        "/api/moderation/bulk/finalize",
        {
          method: "POST",
          body: JSON.stringify({
            scorecardIds: [...selectedIds],
            rationale: bulkRationale
          })
        }
      );
      setBulkFinalizeOpen(false);
      setBulkRationale("");
      setBulkMessage(`Approved ${data.succeeded}/${data.total} scorecard${data.total === 1 ? "" : "s"}.`);
      clearSelection();
      await refreshOverview();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Bulk approve failed");
    } finally {
      setBulkWorking(false);
    }
  };

  const applySearch = (e: FormEvent) => {
    e.preventDefault();
    setSearch(searchDraft);
    resetPaging();
  };

  const viewLabel = reviewViewLabel(view);

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">PDCA · Check</p>
        <h1 className="text-2xl font-semibold text-slate-900">Moderation portal</h1>
        <p className="text-slate-600">
          Calibrate individual scorecards by KPI line — same layout as the manager portal. Open Details to review
          self-evaluated performance (read-only), enter moderated monthly values, and save. Target and weight stay
          unchanged.
        </p>
      </header>

      {versionConflict ? (
        <VersionConflictBanner
          lineLabels={versionConflict.labels}
          message="One or more scorecards were updated elsewhere while you were editing. Latest values were loaded — review your changes and save again."
          onDismiss={() => setVersionConflict(null)}
          onReload={() => {
            setVersionConflict(null);
            void loadOverview(fyId);
          }}
        />
      ) : null}

      <SectionJumpNav
        sections={[
          { id: "moderation-filters", label: "Filters" },
          { id: "moderation-queue", label: "Queue", badge: String(filteredItems.length) }
        ]}
        accent="check"
      />

      <CascadeHelpCallout variant="check" className="mt-0" />

      <section
        id="moderation-filters"
        className="scroll-mt-24 space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
        tabIndex={-1}
      >
        <div className="flex flex-wrap items-end gap-4">
          <label className="block text-sm">
            <span className="font-medium text-slate-700">Fiscal year</span>
            <select
              className="mt-1 block min-w-[8rem] rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              value={fyId}
              onChange={(e) => {
                setFyId(e.target.value);
                resetPaging();
              }}
            >
              {fiscalYears.map((fy) => (
                <option key={fy.id} value={fy.id}>
                  FY {fy.year}
                  {fy.isActive ? " (active)" : ""}
                </option>
              ))}
            </select>
          </label>

          <div className="w-full flex-1">
            <IndividualPerformancePeriodTabs
              tabs={REVIEW_PERIOD_TABS}
              active={view}
              onChange={(next) => {
                setView(next);
                resetPaging();
              }}
              accent="amber"
              idPrefix="moderation-period"
              panelId="moderation-queue"
              showPanel={false}
            />
          </div>

          <div className="text-right text-sm text-slate-600">
            {overview ? (
              <>
                <div className="tabular-nums font-medium text-slate-900">
                  {filteredItems.length} scorecard line{filteredItems.length === 1 ? "" : "s"}
                </div>
                {selfEvaluatedCount > 0 ? (
                  <div className="text-sky-700">{selfEvaluatedCount} awaiting moderation</div>
                ) : null}
              </>
            ) : null}
          </div>
        </div>

        <div className="flex flex-wrap items-end gap-3 border-t border-slate-100 pt-4">
          <form onSubmit={applySearch} className="flex min-w-[16rem] flex-1 items-end gap-2">
            <label className="block flex-1 text-sm">
              <span className="font-medium text-slate-700">Search</span>
              <input
                type="search"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                placeholder="Employee, department, or KPI…"
                value={searchDraft}
                onChange={(e) => setSearchDraft(e.target.value)}
              />
            </label>
            <button type="submit" className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white">
              Search
            </button>
          </form>

          <label className="block text-sm">
            <span className="font-medium text-slate-700">Employee</span>
            <select
              className="mt-1 block rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              value={employeeFilter}
              onChange={(e) => {
                setEmployeeFilter(e.target.value);
                resetPaging();
              }}
            >
              <option value="all">All employees</option>
              {employees.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm">
            <span className="font-medium text-slate-700">Quadrant</span>
            <select
              className="mt-1 block rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              value={quadrant}
              onChange={(e) => {
                setQuadrant(e.target.value as "all" | Perspective);
                resetPaging();
              }}
            >
              <option value="all">All quadrants</option>
              {PERSPECTIVE_ORDER.map((perspective) => (
                <option key={perspective} value={perspective}>
                  {PERSP_LABEL[perspective]} only
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm">
            <span className="font-medium text-slate-700">Department</span>
            <select
              className="mt-1 block rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              value={departmentFilter}
              onChange={(e) => {
                setDepartmentFilter(e.target.value);
                resetPaging();
              }}
            >
              <option value="all">All departments</option>
              {departments.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm">
            <span className="font-medium text-slate-700">Status</span>
            <select
              className="mt-1 block rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                resetPaging();
              }}
            >
              <option value="all">All statuses</option>
              {STATUS_FILTER_OPTIONS.map((status) => (
                <option key={status} value={status}>
                  {moderationStatusLabel(status)}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-sm">
            <span className="font-medium text-slate-700">KRI</span>
            <select
              className="mt-1 block rounded-md border border-slate-300 bg-white px-3 py-2 text-sm"
              value={kriFilter}
              onChange={(e) => {
                setKriFilter(e.target.value as "all" | "OK" | "ADDRESS");
                resetPaging();
              }}
            >
              <option value="all">All KRI</option>
              <option value="OK">OK</option>
              <option value="ADDRESS">ADDRESS</option>
            </select>
          </label>
        </div>
      </section>

      {bulkMessage ? <p className="text-sm text-emerald-700">{bulkMessage}</p> : null}

      {selectedIds.size > 0 ? (
        <section className="sticky top-2 z-20 rounded-xl border border-amber-300 bg-amber-50 p-4 shadow-md">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-medium text-amber-950">
              {selectedIds.size} scorecard{selectedIds.size === 1 ? "" : "s"} selected
              {selectedItems.length > 0 ? (
                <span className="ml-2 font-normal text-amber-900">
                  ({selectedItems.map((item) => item.userName).slice(0, 3).join(", ")}
                  {selectedItems.length > 3 ? ` +${selectedItems.length - 3} more` : ""})
                </span>
              ) : null}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="rounded-md border border-amber-300 bg-white px-3 py-1.5 text-sm text-amber-900 hover:bg-amber-100"
                onClick={selectAllEligible}
              >
                Select all eligible ({selectableItems.length})
              </button>
              <button
                type="button"
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
                onClick={clearSelection}
              >
                Clear
              </button>
              <button
                type="button"
                disabled={bulkWorking}
                className="rounded-md bg-amber-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-amber-900 disabled:opacity-50"
                onClick={() => void runBulkCopyFromSelf()}
              >
                {bulkWorking ? "Working…" : "Same as self-evaluated & save"}
              </button>
              <button
                type="button"
                disabled={bulkWorking}
                className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                onClick={() => setBulkFinalizeOpen(true)}
              >
                Approve selected
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {err ? (
        <p className="text-sm text-rose-700">
          {err}{" "}
          <Link className="underline" href="/login">
            Sign in
          </Link>{" "}
          (Manager, CEO, or SystemAdmin).
        </p>
      ) : null}

      {loading ? <p className="text-sm text-slate-600">Loading moderation data…</p> : null}

      {!loading && overview && overview.count === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm">
          No individual scorecard lines found for FY {overview.fiscalYear}.
        </p>
      ) : null}

      {!loading && overview && overview.count > 0 && flatGroups.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm">
          No KPI lines match the current filters.
        </p>
      ) : null}

      {!loading && overview && pageSections.length > 0 ? (
        <div className="scroll-mt-24 space-y-5" {...tabPanelProps("moderation-period", view, "moderation-queue")}>
          {pageSections.map((section, sectionIdx) => {
            const style = PERSPECTIVE_STYLES[section.perspective];
            return (
              <section
                key={`${section.perspective}-${sectionIdx}`}
                className={`overflow-hidden rounded-xl border ${style.border} shadow-sm`}
              >
                <header className={`flex items-center justify-between px-4 py-3 ${style.header}`}>
                  <h2 className={`flex items-center gap-2 text-lg font-semibold ${style.pillText}`}>
                    <span className={`inline-block h-2.5 w-2.5 rounded-full ${style.swatch}`} aria-hidden="true" />
                    {PERSP_LABEL[section.perspective]}
                  </h2>
                  <span className={`text-sm ${style.pillText}`}>
                    {section.groups.length} KPI{section.groups.length === 1 ? "" : "s"} on this page
                  </span>
                </header>

                <div className={`space-y-3 p-4 ${style.surface}`}>
                  <p className="text-xs text-slate-600">
                    Showing moderated {viewLabel} achievement %, weighted score, and KRI. Open Details for
                    self-evaluated vs moderated months, difference, and save.
                  </p>
                  {section.groups.map((group) => (
                    <KpiGroupCard
                      key={group.groupKey}
                      group={group}
                      view={view}
                      open={isGroupOpen(group)}
                      onToggleOpen={() => toggleGroupOpen(group)}
                      expandedScorecardId={expandedScorecardIds}
                      allowApprovedOverride={["CEO", "SystemAdmin"].includes(me?.role ?? "")}
                      selectedIds={selectedIds}
                      onToggleSelect={toggleSelect}
                      onToggleDetails={(id) => openDetails(id, group)}
                      onSaved={() => void refreshOverview()}
                      onVersionConflict={reportVersionConflict}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      ) : null}

      {!loading && overview && flatGroups.length > 0 ? (
        <nav className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm">
          <span className="text-slate-600">
            Page {currentPage} of {totalPages} · {flatGroups.length} KPI line{flatGroups.length === 1 ? "" : "s"}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => {
                setPage((p) => Math.max(1, p - 1));
                setExpandedScorecardIds(new Set());
              }}
              className="rounded-md border border-slate-300 px-3 py-1.5 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => {
                setPage((p) => Math.min(totalPages, p + 1));
                setExpandedScorecardIds(new Set());
              }}
              className="rounded-md border border-slate-300 px-3 py-1.5 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </nav>
      ) : null}

      {bulkFinalizeOpen ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={runBulkApprove} className="w-full max-w-md rounded-xl border bg-white p-5 shadow-lg">
            <h3 className="text-lg font-semibold">Approve selected scorecards</h3>
            <p className="mt-1 text-sm text-slate-600">
              {selectedIds.size} scorecard{selectedIds.size === 1 ? "" : "s"} will be set to{" "}
              <strong>Approved</strong>.
            </p>
            <label className="mt-3 block text-sm">
              Rationale
              <textarea
                required
                minLength={3}
                className="mt-1 w-full rounded border border-slate-300 p-2"
                rows={4}
                value={bulkRationale}
                onChange={(e) => setBulkRationale(e.target.value)}
              />
            </label>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                className="rounded border px-3 py-1.5"
                onClick={() => setBulkFinalizeOpen(false)}
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={bulkWorking}
                className="rounded bg-slate-900 px-3 py-1.5 text-white disabled:opacity-50"
              >
                {bulkWorking ? "Approving…" : "Approve all selected"}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
