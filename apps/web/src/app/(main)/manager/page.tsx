"use client";

import { FormEvent, Fragment, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { apiBlob, apiJson, apiUrl } from "@/lib/api";
import { StatusBadge, scorecardStatusLabel } from "@/components/StatusBadge";
import {
  EvidencePreview,
  type EvidenceArtifact,
  type NarrativeEntry
} from "@/components/EvidenceModal";
import { attachmentsForScorecard, NarrativeEntryView } from "@/components/EvidenceNarrativeEntry";
import { KpiNotificationBadge, useNotificationSummary } from "@/components/NotificationsPanel";
import {
  PreliminaryReviewPanel,
  type PreliminaryReview
} from "@/components/PreliminaryReviewPanel";
import { CascadeHelpCallout } from "@/components/CascadeHelpCallout";
import {
  achievementPercentClass,
  deriveAchievementStatus,
  kriStatusClass
} from "@/lib/kri";

type Perspective = "Financial" | "Customer" | "InternalProcess" | "LearningAndGrowth";
type QuarterKey = "Q1" | "Q2" | "Q3" | "Q4";
type PerformanceView = QuarterKey | "cumulative";

type Fy = { id: string; year: number; isActive?: boolean };

type PerformanceItem = {
  scorecardId: string;
  status: string;
  userId: string;
  userName: string;
  department: string;
  crossDept?: boolean;
  visibleViaReview?: boolean;
  corporateKpiId: string;
  initiativeId: string | null;
  kpiNo: number;
  kpiTitle: string;
  perspective: Perspective;
  measure: string;
  weight: number;
  targetOutput: number;
  /** Calendar months M1–M12 as recorded on the employee's scorecard. */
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
  cumulativeAchieve: number;
  cumulativeWeighted: number;
};

type OverviewResponse = {
  fiscalYearId: string;
  fiscalYear: number;
  scope?: "team" | "org";
  directReportCount?: number;
  submittedCount?: number;
  count: number;
  items: PerformanceItem[];
};

type Me = { id: string; role: string };

type KpiGroup = {
  groupKey: string;
  kpiTitle: string;
  kpiNo: number;
  perspective: Perspective;
  employees: PerformanceItem[];
};

type EvidenceBundle = {
  kpiTitle: string;
  artifacts: EvidenceArtifact[];
  narratives?: NarrativeEntry[];
};

type ReviewSummary = { open: number; total: number };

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

const QUARTER_TABS: Array<{ key: PerformanceView; label: string; hint?: string }> = [
  { key: "Q1", label: "Q1", hint: "M1–3" },
  { key: "Q2", label: "Q2", hint: "M4–6" },
  { key: "Q3", label: "Q3", hint: "M7–9" },
  { key: "Q4", label: "Q4", hint: "M10–12" },
  { key: "cumulative", label: "Cumulative" }
];

/** Month indexes (0-based into PerformanceItem.months) per quarter. */
const QUARTER_MONTH_INDEXES: Record<QuarterKey, number[]> = {
  Q1: [0, 1, 2],
  Q2: [3, 4, 5],
  Q3: [6, 7, 8],
  Q4: [9, 10, 11]
};

const STATUS_FILTER_OPTIONS = ["Draft", "Submitted", "Moderated", "Approved", "Locked"] as const;

const PAGE_SIZE = 8;

const achieveFor = (item: PerformanceItem, view: PerformanceView): number => {
  switch (view) {
    case "Q1": return Number(item.q1Achieve) || 0;
    case "Q2": return Number(item.q2Achieve) || 0;
    case "Q3": return Number(item.q3Achieve) || 0;
    case "Q4": return Number(item.q4Achieve) || 0;
    case "cumulative": return Number(item.cumulativeAchieve) || 0;
  }
};

const weightedFor = (item: PerformanceItem, view: PerformanceView): number => {
  switch (view) {
    case "Q1": return Number(item.q1Weighted) || 0;
    case "Q2": return Number(item.q2Weighted) || 0;
    case "Q3": return Number(item.q3Weighted) || 0;
    case "Q4": return Number(item.q4Weighted) || 0;
    case "cumulative": return Number(item.cumulativeWeighted) || 0;
  }
};

const totalFor = (item: PerformanceItem, quarter: QuarterKey): number => {
  switch (quarter) {
    case "Q1": return Number(item.q1Total) || 0;
    case "Q2": return Number(item.q2Total) || 0;
    case "Q3": return Number(item.q3Total) || 0;
    case "Q4": return Number(item.q4Total) || 0;
  }
};

/** KRI aligned with the individual / department / corporate scorecards: OK at ≥90% achievement. */
const kriFor = (item: PerformanceItem, view: PerformanceView) =>
  deriveAchievementStatus(achieveFor(item, view));

const fmt = (value: number, digits = 2) =>
  Number.isFinite(value) ? value.toFixed(digits) : "—";

const groupKeyFor = (item: PerformanceItem) => `${item.corporateKpiId}:${item.initiativeId ?? ""}`;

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

/** Full evidence list for one scorecard — same fields as the evidence modal, view-only. */
function EvidenceSection({ scorecardId }: { scorecardId: string }) {
  const [open, setOpen] = useState(false);
  const [bundle, setBundle] = useState<EvidenceBundle | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewArtifactId, setPreviewArtifactId] = useState<string | null>(null);

  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (!next || bundle || loading) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiJson<EvidenceBundle>(`/api/scorecards/${scorecardId}/evidence`);
      setBundle(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load evidence");
    } finally {
      setLoading(false);
    }
  };

  const downloadArtifact = async (artifact: EvidenceArtifact) => {
    try {
      const path = artifact.fileUrl.startsWith("http")
        ? artifact.fileUrl.replace(apiUrl(""), "")
        : artifact.fileUrl;
      const blob = await apiBlob(path);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = artifact.fileName;
      anchor.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Download failed");
    }
  };

  return (
    <div>
      <button
        type="button"
        onClick={() => void toggle()}
        className="flex items-center gap-1.5 text-sm font-semibold text-slate-900 hover:text-slate-700"
        aria-expanded={open}
      >
        <Chevron open={open} />
        Evidence
        {bundle ? (
          <span className="text-xs font-normal text-slate-500">
            ({bundle.artifacts.length} attachment{bundle.artifacts.length === 1 ? "" : "s"} ·{" "}
            {bundle.narratives?.length ?? 0} narrative{(bundle.narratives?.length ?? 0) === 1 ? "" : "s"})
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="mt-2 space-y-4">
          {loading ? <p className="text-xs text-slate-500">Loading evidence…</p> : null}
          {error ? <p className="text-xs text-rose-600">{error}</p> : null}

          {bundle ? (
            <>
              <section>
                <h5 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Attachments ({bundle.artifacts.length})
                </h5>
                {bundle.artifacts.length === 0 ? (
                  <p className="mt-1 text-xs text-slate-500">No evidence uploaded yet on this KPI line.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                    {bundle.artifacts.map((artifact) => (
                      <li key={artifact.id} className="px-3 py-2.5 text-sm">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <button
                              type="button"
                              onClick={() =>
                                setPreviewArtifactId((current) =>
                                  current === artifact.id ? null : artifact.id
                                )
                              }
                              className="font-medium text-indigo-700 underline"
                            >
                              {artifact.fileName}
                            </button>
                            <p className="mt-0.5 text-xs text-slate-500">
                              {artifact.owner.name}
                              {" · "}
                              {new Date(artifact.createdAt).toLocaleDateString()}
                              {artifact.mimeType ? ` · ${artifact.mimeType}` : ""}
                              {Number.isFinite(artifact.confidence) && artifact.confidence > 0
                                ? ` · confidence ${(artifact.confidence * 100).toFixed(0)}%`
                                : ""}
                            </p>
                            {previewArtifactId === artifact.id ? (
                              <EvidencePreview artifact={artifact} />
                            ) : null}
                          </div>
                          <button
                            type="button"
                            onClick={() => void downloadArtifact(artifact)}
                            className="shrink-0 rounded border border-slate-300 px-2 py-0.5 text-xs hover:bg-slate-50"
                          >
                            Download
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section>
                <h5 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Narratives ({bundle.narratives?.length ?? 0})
                </h5>
                {!bundle.narratives?.length ? (
                  <p className="mt-1 text-xs text-slate-500">No narratives saved yet on this KPI line.</p>
                ) : (
                  <ul className="mt-2 divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
                    {bundle.narratives.map((entry) => (
                      <li key={entry.scorecardId} className="px-3 py-2.5">
                        <NarrativeEntryView
                          entry={{
                            ...entry,
                            attachments: attachmentsForScorecard(bundle.artifacts, entry.scorecardId)
                          }}
                          onDownloadAttachment={(attachment) => {
                            const artifact = bundle.artifacts.find((row) => row.id === attachment.id);
                            if (artifact) void downloadArtifact(artifact);
                          }}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

/** Per-quarter months, individual target and weight for one employee line. */
function MonthsTable({ item, view }: { item: PerformanceItem; view: PerformanceView }) {
  const quarters: QuarterKey[] = view === "cumulative" ? ["Q1", "Q2", "Q3", "Q4"] : [view];
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[36rem] text-left text-xs">
        <thead className="text-slate-500">
          <tr>
            <th className="py-1 pr-3 font-medium">Target ({item.measure})</th>
            <th className="py-1 pr-3 font-medium">Weight</th>
            {quarters.map((q) =>
              QUARTER_MONTH_INDEXES[q].map((idx) => (
                <th key={idx} className="py-1 pr-3 font-medium">M{idx + 1}</th>
              ))
            )}
            {quarters.map((q) => (
              <th key={`${q}-total`} className="py-1 pr-3 font-medium">{q} total</th>
            ))}
            <th className="py-1 pr-3 font-medium">
              {view === "cumulative" ? "Cumulative" : view} achievement
            </th>
            <th className="py-1 font-medium">Weighted</th>
          </tr>
        </thead>
        <tbody>
          <tr className="text-slate-800">
            <td className="py-1 pr-3 tabular-nums">{fmt(item.targetOutput)}</td>
            <td className="py-1 pr-3 tabular-nums">{item.weight.toFixed(1)}%</td>
            {quarters.map((q) =>
              QUARTER_MONTH_INDEXES[q].map((idx) => (
                <td key={idx} className="py-1 pr-3 tabular-nums">{fmt(Number(item.months?.[idx] ?? 0))}</td>
              ))
            )}
            {quarters.map((q) => (
              <td key={`${q}-total`} className="py-1 pr-3 tabular-nums font-medium">
                {fmt(totalFor(item, q))}
              </td>
            ))}
            <td className="py-1 pr-3 tabular-nums">
              <span className={achievementPercentClass(achieveFor(item, view))}>
                {fmt(achieveFor(item, view))}%
              </span>
            </td>
            <td className="py-1 tabular-nums font-medium">{fmt(weightedFor(item, view))}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function EmployeeDetail({
  item,
  view,
  onReviewsChanged
}: {
  item: PerformanceItem;
  view: PerformanceView;
  onReviewsChanged: (scorecardId: string, reviews: PreliminaryReview[]) => void;
}) {
  return (
    <div className="space-y-4 rounded-lg border border-slate-200 bg-slate-50/70 p-4">
      <section>
        <h4 className="text-sm font-semibold text-slate-900">
          {view === "cumulative" ? "All months" : `${view} months`}, target &amp; weight
        </h4>
        <div className="mt-2">
          <MonthsTable item={item} view={view} />
        </div>
      </section>

      <EvidenceSection scorecardId={item.scorecardId} />

      <PreliminaryReviewPanel
        scorecardId={item.scorecardId}
        mode="manager"
        onReviewsChanged={onReviewsChanged}
      />
    </div>
  );
}

function EmployeeRow({
  item,
  view,
  reviewSummary,
  notificationCount,
  expanded,
  onToggleDetails,
  onReviewsChanged
}: {
  item: PerformanceItem;
  view: PerformanceView;
  reviewSummary: ReviewSummary | undefined;
  notificationCount: number;
  expanded: boolean;
  onToggleDetails: (scorecardId: string) => void;
  onReviewsChanged: (scorecardId: string, reviews: PreliminaryReview[]) => void;
}) {
  const achieve = achieveFor(item, view);
  const weighted = weightedFor(item, view);
  const kri = kriFor(item, view);

  return (
    <Fragment>
      <tr className="border-t border-slate-100/80 bg-white/60">
        <td className="px-4 py-2.5">
          <div className="font-medium text-slate-900">{item.userName}</div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
            <span>{item.department}</span>
            {item.crossDept ? (
              <span className="rounded-full bg-violet-100 px-1.5 py-0.5 font-medium text-violet-800">
                Cross-dept
              </span>
            ) : null}
            {item.visibleViaReview ? (
              <span className="rounded-full bg-sky-100 px-1.5 py-0.5 font-medium text-sky-800">
                Matrix review
              </span>
            ) : null}
          </div>
        </td>
        <td className="px-4 py-2.5 text-right tabular-nums">
          <span className={achievementPercentClass(achieve)}>{fmt(achieve)}%</span>
        </td>
        <td className="px-4 py-2.5 text-right tabular-nums text-slate-800">{fmt(weighted)}</td>
        <td className="px-4 py-2.5">
          <span className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${kriStatusClass(kri)}`}>
            {kri}
          </span>
        </td>
        <td className="px-4 py-2.5">
          <StatusBadge status={item.status} />
        </td>
        <td className="px-4 py-2.5 text-center">
          <div className="inline-flex items-center gap-1.5">
            {reviewSummary && reviewSummary.total > 0 ? (
              <span
                className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium tabular-nums ${
                  reviewSummary.open > 0 ? "bg-amber-100 text-amber-900" : "bg-slate-100 text-slate-600"
                }`}
              >
                {reviewSummary.open > 0
                  ? `${reviewSummary.open} open`
                  : `${reviewSummary.total} closed`}
              </span>
            ) : (
              <span className="text-xs text-slate-400">—</span>
            )}
            <KpiNotificationBadge count={notificationCount} />
          </div>
        </td>
        <td className="px-4 py-2.5 text-right">
          <div className="flex justify-end gap-3">
            <button
              type="button"
              className="text-sm font-medium text-blue-700 hover:underline"
              onClick={() => onToggleDetails(item.scorecardId)}
            >
              {expanded ? "Hide details" : "Details"}
            </button>
            <Link
              href={`/staff/scorecards/${item.scorecardId}`}
              className="text-sm text-slate-600 hover:text-slate-900 hover:underline"
            >
              View
            </Link>
          </div>
        </td>
      </tr>
      {expanded ? (
        <tr className="border-t border-slate-100/80 bg-white/40">
          <td colSpan={7} className="px-4 py-3">
            <EmployeeDetail item={item} view={view} onReviewsChanged={onReviewsChanged} />
          </td>
        </tr>
      ) : null}
    </Fragment>
  );
}

function KpiGroupCard({
  group,
  view,
  defaultOpen,
  reviewSummaries,
  notificationByScorecard,
  expandedScorecardId,
  onToggleDetails,
  onReviewsChanged
}: {
  group: KpiGroup;
  view: PerformanceView;
  defaultOpen: boolean;
  reviewSummaries: Record<string, ReviewSummary>;
  notificationByScorecard: Record<string, number>;
  expandedScorecardId: string | null;
  onToggleDetails: (scorecardId: string) => void;
  onReviewsChanged: (scorecardId: string, reviews: PreliminaryReview[]) => void;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const employees = group.employees;
  const count = employees.length;
  const avgAchieve =
    count === 0 ? 0 : employees.reduce((sum, e) => sum + achieveFor(e, view), 0) / count;
  const addressCount = employees.filter((e) => kriFor(e, view) === "ADDRESS").length;
  const selfEvaluatedCount = employees.filter((e) => e.status === "Submitted").length;
  const kpiNotificationCount = employees.reduce(
    (sum, employee) => sum + (notificationByScorecard[employee.scorecardId] ?? 0),
    0
  );

  return (
    <article className="overflow-hidden rounded-lg border border-slate-200/80 bg-white shadow-sm">
      <header className="flex items-start gap-3 px-4 py-3">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="mt-0.5 flex shrink-0 items-center text-slate-500 hover:text-slate-800"
          aria-expanded={open}
          aria-label={open ? "Collapse employee list" : "Expand employee list"}
        >
          <Chevron open={open} />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
            <span className="text-xs font-medium uppercase tracking-wide text-slate-400">
              KPI {group.kpiNo}
            </span>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="text-left text-base font-semibold text-slate-900 hover:text-slate-700"
            >
              {group.kpiTitle}
            </button>
            {kpiNotificationCount > 0 ? <KpiNotificationBadge count={kpiNotificationCount} /> : null}
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
            <span>
              Avg achievement:{" "}
              <span className={`tabular-nums ${achievementPercentClass(avgAchieve)}`}>
                {fmt(avgAchieve)}%
              </span>
            </span>
            {addressCount > 0 ? (
              <span className="text-rose-700">{addressCount} need attention</span>
            ) : (
              <span className="text-emerald-700">All on track</span>
            )}
            {selfEvaluatedCount > 0 ? (
              <span className="text-sky-700">{selfEvaluatedCount} self evaluated</span>
            ) : null}
          </div>
        </div>
      </header>

      {open ? (
        <div className="border-t border-slate-100">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2 font-medium">Employee</th>
                <th className="px-4 py-2 text-right font-medium">Achievement</th>
                <th className="px-4 py-2 text-right font-medium">Weighted</th>
                <th className="px-4 py-2 font-medium">KRI</th>
                <th className="px-4 py-2 font-medium">Status</th>
                <th className="px-4 py-2 text-center font-medium">Reviews</th>
                <th className="px-4 py-2 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody>
              {employees.map((item) => (
                <EmployeeRow
                  key={item.scorecardId}
                  item={item}
                  view={view}
                  reviewSummary={reviewSummaries[item.scorecardId]}
                  notificationCount={notificationByScorecard[item.scorecardId] ?? 0}
                  expanded={expandedScorecardId === item.scorecardId}
                  onToggleDetails={onToggleDetails}
                  onReviewsChanged={onReviewsChanged}
                />
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </article>
  );
}

export default function ManagerPortalPage() {
  const [fiscalYears, setFiscalYears] = useState<Fy[]>([]);
  const [fyId, setFyId] = useState("");
  const [me, setMe] = useState<Me | null>(null);
  const [orgWide, setOrgWide] = useState(false);
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [view, setView] = useState<PerformanceView>("Q1");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [departmentFilter, setDepartmentFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [kriFilter, setKriFilter] = useState<"all" | "OK" | "ADDRESS">("all");
  const [quadrant, setQuadrant] = useState<"all" | Perspective>("all");
  const [page, setPage] = useState(1);

  const [expandedScorecardId, setExpandedScorecardId] = useState<string | null>(null);
  const [reviewSummaries, setReviewSummaries] = useState<Record<string, ReviewSummary>>({});
  const { summary: notificationSummary, reload: reloadNotifications } = useNotificationSummary(fyId || undefined);

  const loadReviewSummaries = useCallback(async (fiscalYearId: string) => {
    try {
      const data = await apiJson<{ items: PreliminaryReview[] }>(
        `/api/preliminary-reviews?fiscalYearId=${encodeURIComponent(fiscalYearId)}`
      );
      const summaries: Record<string, ReviewSummary> = {};
      for (const review of data.items) {
        const entry = summaries[review.scorecardId] ?? { open: 0, total: 0 };
        entry.total += 1;
        if (review.status === "Open") entry.open += 1;
        summaries[review.scorecardId] = entry;
      }
      setReviewSummaries(summaries);
    } catch {
      setReviewSummaries({});
    }
  }, []);

  const loadOverview = useCallback(
    async (fiscalYearId: string, orgWideView: boolean) => {
      if (!fiscalYearId) return;
      setLoading(true);
      setErr(null);
      try {
        const params = new URLSearchParams({ fiscalYearId });
        if (orgWideView) params.set("orgWide", "true");
        const data = await apiJson<OverviewResponse>(
          `/api/manager/performance-overview?${params.toString()}`
        );
        setOverview(data);
        void loadReviewSummaries(fiscalYearId);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Failed to load");
        setOverview(null);
      } finally {
        setLoading(false);
      }
    },
    [loadReviewSummaries]
  );

  const loadInitial = useCallback(async () => {
    setErr(null);
    try {
      const [fy, user] = await Promise.all([
        apiJson<Fy[]>("/api/ref/fiscal-years"),
        apiJson<Me>("/api/auth/me")
      ]);
      setFiscalYears(fy);
      setMe(user);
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
    void Promise.resolve().then(() => loadOverview(fyId, orgWide));
  }, [fyId, orgWide, loadOverview]);

  const canOrgWide = me?.role === "SystemAdmin" || me?.role === "CEO";

  /** Any filter change restarts pagination and collapses the open detail panel. */
  const resetPaging = useCallback(() => {
    setPage(1);
    setExpandedScorecardId(null);
  }, []);

  const onReviewsChanged = useCallback((scorecardId: string, reviews: PreliminaryReview[]) => {
    setReviewSummaries((prev) => ({
      ...prev,
      [scorecardId]: {
        open: reviews.filter((r) => r.status === "Open").length,
        total: reviews.length
      }
    }));
    void reloadNotifications();
  }, [reloadNotifications]);

  const departments = useMemo(() => {
    const names = new Set((overview?.items ?? []).map((item) => item.department));
    return [...names].sort((a, b) => a.localeCompare(b));
  }, [overview?.items]);

  const filteredItems = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (overview?.items ?? []).filter((item) => {
      if (departmentFilter !== "all" && item.department !== departmentFilter) return false;
      if (statusFilter !== "all" && item.status !== statusFilter) return false;
      if (kriFilter !== "all" && kriFor(item, view) !== kriFilter) return false;
      if (term) {
        const haystack = `${item.userName} ${item.department} ${item.kpiTitle}`.toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      return true;
    });
  }, [overview?.items, departmentFilter, statusFilter, kriFilter, search, view]);

  /** Flattened, perspective-ordered KPI groups built from the filtered lines. */
  const flatGroups = useMemo(() => {
    const byPerspective = new Map<Perspective, Map<string, PerformanceItem[]>>();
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
      const kpiGroups: KpiGroup[] = Array.from(groups.entries()).map(([groupKey, employees]) => {
        const sorted = [...employees].sort((a, b) => a.userName.localeCompare(b.userName));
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

  /** Page groups re-bucketed by perspective for section rendering. */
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

  const openReviewCount = useMemo(
    () => Object.values(reviewSummaries).reduce((sum, entry) => sum + entry.open, 0),
    [reviewSummaries]
  );

  const applySearch = (e: FormEvent) => {
    e.preventDefault();
    setSearch(searchDraft);
    resetPaging();
  };

  const viewLabel = view === "cumulative" ? "cumulative" : view;

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">Manager portal</h1>
            <p className="text-slate-600">
              {overview?.scope === "org" ? (
                <>Organisation-wide performance view.</>
              ) : (
                <>
                  My team
                  {overview?.directReportCount != null
                    ? ` (${overview.directReportCount} direct report${overview.directReportCount === 1 ? "" : "s"})`
                    : ""}
                  {overview?.submittedCount != null && overview.submittedCount > 0
                    ? ` · ${overview.submittedCount} awaiting review`
                    : ""}
                  .
                </>
              )}{" "}
              PDCA · Check — team KPI performance by balanced-scorecard quadrant. Open a line&apos;s details to see
              monthly figures, evidence, and to leave optional preliminary-review feedback before moderation.
            </p>
          </div>
          {(notificationSummary?.unreadTotal ?? 0) > 0 ? (
            <Link
              href="/notifications"
              className="inline-flex items-center gap-2 rounded-md border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-sm font-medium text-indigo-900 hover:bg-indigo-100"
            >
              Notifications
              <KpiNotificationBadge count={notificationSummary?.unreadTotal ?? 0} />
            </Link>
          ) : null}
        </div>
      </header>

      <CascadeHelpCallout variant="do" className="mt-0" />

      <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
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

          {canOrgWide ? (
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                className="rounded border-slate-300"
                checked={orgWide}
                onChange={(e) => {
                  setOrgWide(e.target.checked);
                  resetPaging();
                }}
              />
              Organisation-wide view
            </label>
          ) : null}

          <div className="flex-1">
            <span className="text-sm font-medium text-slate-700">Performance period</span>
            <div className="mt-1 flex flex-wrap gap-2">
              {QUARTER_TABS.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setView(tab.key);
                    resetPaging();
                  }}
                  className={
                    view === tab.key
                      ? "rounded-md bg-cyan-800 px-3 py-1.5 text-sm font-medium text-white"
                      : "rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-100"
                  }
                >
                  {tab.label}
                  {tab.hint ? <span className="ml-1 text-xs opacity-80">({tab.hint})</span> : null}
                </button>
              ))}
            </div>
          </div>

          <div className="text-right text-sm text-slate-600">
            {overview ? (
              <>
                <div className="tabular-nums font-medium text-slate-900">
                  {filteredItems.length} scorecard line{filteredItems.length === 1 ? "" : "s"}
                </div>
                {selfEvaluatedCount > 0 ? (
                  <div className="text-sky-700">{selfEvaluatedCount} self evaluated</div>
                ) : null}
                {openReviewCount > 0 ? (
                  <div className="text-amber-700">{openReviewCount} open review{openReviewCount === 1 ? "" : "s"}</div>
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
            <button
              type="submit"
              className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
            >
              Search
            </button>
            {search ? (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setSearchDraft("");
                  resetPaging();
                }}
                className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50"
              >
                Clear
              </button>
            ) : null}
          </form>

          <label className="block text-sm">
            <span className="font-medium text-slate-700">Quadrant view</span>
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
                <option key={name} value={name}>{name}</option>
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
                <option key={status} value={status}>{scorecardStatusLabel(status)}</option>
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

      {err ? (
        <p className="text-sm text-rose-700" role="alert">
          {err}{" "}
          <Link className="underline" href="/login">
            Sign in
          </Link>{" "}
          (Manager+).
        </p>
      ) : null}

      {loading ? <p className="text-sm text-slate-600">Loading team performance…</p> : null}

      {!loading && overview && overview.count === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm">
          No individual scorecard lines found for FY {overview.fiscalYear}. Assign KPIs in the Plan phase first.
        </p>
      ) : null}

      {!loading && overview && overview.count > 0 && flatGroups.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-600 shadow-sm">
          No KPI lines match the current search or filters.
        </p>
      ) : null}

      {!loading && overview && pageSections.length > 0 ? (
        <div className="space-y-5">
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
                    Showing {viewLabel} achievement %, weighted score, and KRI for each line. Open Details for
                    months, evidence, and preliminary reviews.
                  </p>
                  {section.groups.map((group) => (
                    <KpiGroupCard
                      key={group.groupKey}
                      group={group}
                      view={view}
                      defaultOpen={group.employees.length <= 3}
                      reviewSummaries={reviewSummaries}
                      notificationByScorecard={notificationSummary?.byScorecard ?? {}}
                      expandedScorecardId={expandedScorecardId}
                      onToggleDetails={(id) =>
                        setExpandedScorecardId((current) => (current === id ? null : id))
                      }
                      onReviewsChanged={onReviewsChanged}
                    />
                  ))}
                </div>
              </section>
            );
          })}
        </div>
      ) : null}

      {!loading && overview && flatGroups.length > 0 ? (
        <nav
          className="flex items-center justify-between rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm shadow-sm"
          aria-label="Pagination"
        >
          <span className="text-slate-600">
            Page <span className="font-medium tabular-nums">{currentPage}</span> of{" "}
            <span className="font-medium tabular-nums">{totalPages}</span>
            {" · "}
            {flatGroups.length} KPI line{flatGroups.length === 1 ? "" : "s"}
          </span>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => {
                setPage((p) => Math.max(1, p - 1));
                setExpandedScorecardId(null);
              }}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => {
                setPage((p) => Math.min(totalPages, p + 1));
                setExpandedScorecardId(null);
              }}
              className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </nav>
      ) : null}
    </div>
  );
}
