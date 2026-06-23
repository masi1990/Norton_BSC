import { deriveAchievementStatus } from "@/lib/kri";
import { displayAssignmentRows } from "@/lib/kpiInitiatives";
import type { ScorecardPrintMetadata } from "./scorecardPrintHeader";
import { downloadScorecardPdf, type PdfTableSection, type PdfWeightSummary } from "./scorecardPdfGenerator";

const fmt = (value: number, digits = 2) => (Number.isFinite(value) ? value.toFixed(digits) : "—");

const PERSP_LABEL = {
  Financial: "Financial",
  Customer: "Customer",
  InternalProcess: "Internal process",
  LearningAndGrowth: "Learning & growth"
} as const;

type Perspective = keyof typeof PERSP_LABEL;

const MONTH_KEYS = [
  "month1", "month2", "month3", "month4", "month5", "month6",
  "month7", "month8", "month9", "month10", "month11", "month12"
] as const;

type MonthKey = (typeof MONTH_KEYS)[number];
export type PerformanceTab = "Q1" | "Q2" | "Q3" | "Q4" | "all" | "cumulative";

type StaffPerformance = {
  month1: number;
  month2: number;
  month3: number;
  month4: number;
  month5: number;
  month6: number;
  month7: number;
  month8: number;
  month9: number;
  month10: number;
  month11: number;
  month12: number;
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

type StaffGridRow = {
  rowType: "parent" | "child";
  no: number;
  srNo: string | null;
  strategicObjective: string | null;
  specificObjective: string | null;
  department: string;
  measure: string;
  targetOutput: number;
  weight: number;
  perspective: Perspective;
  kpiTitle: string;
  initiativeTitle: string | null;
  performance: StaffPerformance | null;
};

const QUARTER_CONFIG: Record<
  "Q1" | "Q2" | "Q3" | "Q4",
  {
    months: MonthKey[];
    totalKey: keyof StaffPerformance;
    achieveKey: keyof StaffPerformance;
    weightedKey: keyof StaffPerformance;
  }
> = {
  Q1: { months: ["month1", "month2", "month3"], totalKey: "q1Total", achieveKey: "q1Achieve", weightedKey: "q1Weighted" },
  Q2: { months: ["month4", "month5", "month6"], totalKey: "q2Total", achieveKey: "q2Achieve", weightedKey: "q2Weighted" },
  Q3: { months: ["month7", "month8", "month9"], totalKey: "q3Total", achieveKey: "q3Achieve", weightedKey: "q3Weighted" },
  Q4: { months: ["month10", "month11", "month12"], totalKey: "q4Total", achieveKey: "q4Achieve", weightedKey: "q4Weighted" }
};

const kriLabel = (achievementPercent: number) => deriveAchievementStatus(achievementPercent);

const performanceHeaders = (tab: PerformanceTab): string[] => {
  const base = ["No.", "SR", "Strategic objective", "Specific objective / initiative", "Dept", "Measure", "Target", "Wt%"];
  if (tab === "cumulative") {
    return [...base, "Q1 Wtd", "Q2 Wtd", "Q3 Wtd", "Q4 Wtd", "KRI", "% Ach", "Cum. Wtd"];
  }
  if (tab === "all") {
    return [...base, ...Array.from({ length: 12 }, (_, i) => `M${i + 1}`), "Total", "KRI", "% Ach", "Wtd"];
  }
  const q = QUARTER_CONFIG[tab];
  return [
    ...base,
    ...q.months.map((key) => `M${key.replace("month", "")}`),
    `${tab} total`,
    "KRI",
    "% Ach",
    `${tab} Wtd`
  ];
};

const emptyPerformanceCells = (tab: PerformanceTab): string[] => {
  const count = performanceHeaders(tab).length - 8;
  return Array.from({ length: count }, () => "—");
};

const performanceCells = (tab: PerformanceTab, perf: StaffPerformance | null): string[] => {
  if (!perf) return emptyPerformanceCells(tab);

  if (tab === "cumulative") {
    return [
      fmt(perf.q1Weighted),
      fmt(perf.q2Weighted),
      fmt(perf.q3Weighted),
      fmt(perf.q4Weighted),
      kriLabel(Number(perf.cumulativeAchieve)),
      `${fmt(Number(perf.cumulativeAchieve))}%`,
      fmt(perf.cumulativeWeighted)
    ];
  }

  if (tab === "all") {
    return [
      ...MONTH_KEYS.map((key) => fmt(Number(perf[key]))),
      fmt(Number(perf.cumulativeTotal)),
      kriLabel(Number(perf.cumulativeAchieve)),
      `${fmt(Number(perf.cumulativeAchieve))}%`,
      fmt(perf.cumulativeWeighted)
    ];
  }

  const q = QUARTER_CONFIG[tab];
  const achieve = Number(perf[q.achieveKey]);
  return [
    ...q.months.map((key) => fmt(Number(perf[key]))),
    fmt(Number(perf[q.totalKey])),
    kriLabel(achieve),
    `${fmt(achieve)}%`,
    fmt(Number(perf[q.weightedKey]))
  ];
};

const PDF_CHILD_PREFIX = "- ";

const baseCells = (row: StaffGridRow, isChild: boolean) => {
  const title = isChild
    ? `${PDF_CHILD_PREFIX}${row.initiativeTitle || row.specificObjective || row.kpiTitle}`
    : row.specificObjective || row.kpiTitle;

  return [
    isChild ? "" : String(row.no),
    isChild ? "" : row.srNo || "—",
    isChild ? "" : row.strategicObjective || "—",
    title,
    row.department,
    row.measure,
    String(row.targetOutput),
    `${row.weight.toFixed(1)}%`
  ];
};

const PERSPECTIVE_ORDER = Object.keys(PERSP_LABEL) as Perspective[];

const buildWeightSummary = (
  perspectives: Array<{ label: string; weight: number }>
): PdfWeightSummary => ({
  perspectives,
  totalWeight: perspectives.reduce((sum, row) => sum + row.weight, 0)
});

const staffPerspectiveWeight = (rows: StaffGridRow[]) =>
  rows.filter((row) => row.rowType === "parent").reduce((sum, row) => sum + (Number(row.weight) || 0), 0);

const isStandardBaseLayout = (headers: string[]) =>
  headers.length >= 8 &&
  /^no\.?$/i.test(headers[0]?.trim() ?? "") &&
  /^sr$/i.test(headers[1]?.trim() ?? "");

const compactPdfTable = (section: PdfTableSection): PdfTableSection => {
  if (!isStandardBaseLayout(section.headers)) return section;

  const { headers } = section;
  const kriIdx = headers.findIndex((h) => /^kri$/i.test(h.trim()));
  const achIdx = headers.findIndex((h) => /%\s*ach/i.test(h.trim()));
  const mergeKriAch = kriIdx >= 0 && achIdx === kriIdx + 1;

  const compactHeaders = (): string[] => {
    const perfHeaders = headers.slice(8);
    const base = ["No./SR", headers[2], headers[3], headers[4], headers[5], headers[6], headers[7]];
    if (!mergeKriAch) {
      return [...base, ...perfHeaders];
    }
    const relKri = kriIdx - 8;
    return [
      ...base,
      ...perfHeaders.slice(0, relKri),
      "KRI / % Ach",
      ...perfHeaders.slice(relKri + 2)
    ];
  };

  const compactCells = (cells: string[]): string[] => {
    const no = cells[0]?.trim() || "";
    const sr = cells[1]?.trim() || "";
    const noSr =
      no && sr && sr !== "—" ? `${no} / ${sr}` : no || (sr && sr !== "—" ? sr : "") || "—";

    const perfCells = cells.slice(8);
    const base = [
      noSr,
      cells[2] ?? "—",
      cells[3] ?? "—",
      cells[4] ?? "—",
      cells[5] ?? "—",
      cells[6] ?? "—",
      cells[7] ?? "—"
    ];
    if (!mergeKriAch) {
      return [...base, ...perfCells];
    }

    const relKri = kriIdx - 8;
    const kri = perfCells[relKri]?.trim() || "—";
    const ach = perfCells[relKri + 1]?.trim() || "—";
    return [
      ...base,
      ...perfCells.slice(0, relKri),
      `${kri} / ${ach}`,
      ...perfCells.slice(relKri + 2)
    ];
  };

  return {
    ...section,
    headers: compactHeaders(),
    rows: section.rows.map((row) => ({
      ...row,
      cells: compactCells(row.cells)
    }))
  };
};

const compactPdfSections = (sections: PdfTableSection[]) => sections.map(compactPdfTable);

export function buildStaffScorecardPdfSections(
  groupedByPerspective: Map<Perspective, StaffGridRow[]>,
  performanceTab: PerformanceTab
): { sections: PdfTableSection[]; weightSummary: PdfWeightSummary } {
  const sections: PdfTableSection[] = [];
  const perspectiveWeights: Array<{ label: string; weight: number }> = [];

  for (const perspective of PERSPECTIVE_ORDER) {
    const rows = groupedByPerspective.get(perspective) ?? [];
    const quadrantWeight = staffPerspectiveWeight(rows);
    perspectiveWeights.push({ label: PERSP_LABEL[perspective], weight: quadrantWeight });
    if (rows.length === 0) continue;

    sections.push({
      title: PERSP_LABEL[perspective],
      headers: performanceHeaders(performanceTab),
      quadrantWeight,
      rows: rows.map((row) => {
        const isChild = row.rowType === "child";
        return {
          emphasis: !isChild,
          cells: [...baseCells(row, isChild), ...performanceCells(performanceTab, row.performance)]
        };
      })
    });
  }

  return { sections, weightSummary: buildWeightSummary(perspectiveWeights) };
}

export function downloadStaffScorecardPdf(input: {
  fileName: string;
  metadata: ScorecardPrintMetadata;
  groupedByPerspective: Map<Perspective, StaffGridRow[]>;
  performanceTab: PerformanceTab;
}) {
  const { sections, weightSummary } = buildStaffScorecardPdfSections(
    input.groupedByPerspective,
    input.performanceTab
  );
  downloadScorecardPdf({
    fileName: input.fileName,
    metadata: input.metadata,
    sections: compactPdfSections(sections),
    weightSummary
  });
}

type IndividualAssignment = {
  id: string;
  weight: number;
  targetOutput: number;
  perspective: Perspective;
  measure: string;
  department: string;
  no: number;
  srNo?: string | null;
  corporateTitle: string;
  strategicObjective?: string | null;
  specificObjective?: string | null;
  initiativeTitle?: string | null;
  kpiTitle: string;
  initiative?: { responsibleUsers?: { user: { id: string } }[] } | null;
  initiatives?: Array<{ title: string }>;
};

export function buildIndividualCardPdfSections(
  groupedByPerspectiveAndKpi: Map<Perspective, Array<{ children: IndividualAssignment[] }>>
): { sections: PdfTableSection[]; weightSummary: PdfWeightSummary } {
  const sections: PdfTableSection[] = [];
  const perspectiveWeights: Array<{ label: string; weight: number }> = [];
  const headers = [
    "No.",
    "SR",
    "Strategic objective",
    "Specific objective / initiative",
    "Dept",
    "Measure",
    "Target",
    "Wt%",
    "Responsibility"
  ];

  for (const perspective of PERSPECTIVE_ORDER) {
    const groups = groupedByPerspectiveAndKpi.get(perspective) ?? [];
    const quadrantWeight = groups
      .flatMap((group) => group.children)
      .reduce((sum, row) => sum + (Number(row.weight) || 0), 0);
    perspectiveWeights.push({ label: PERSP_LABEL[perspective], weight: quadrantWeight });
    if (groups.length === 0) continue;

    const rows: PdfTableSection["rows"] = [];
    for (const group of groups) {
      const representative = group.children[0];
      const parentWeight = group.children.reduce((sum, row) => sum + row.weight, 0);
      const parentTarget = group.children.reduce((sum, row) => sum + row.targetOutput, 0);
      const userIds = new Set<string>();
      for (const child of group.children) {
        for (const join of child.initiative?.responsibleUsers ?? []) {
          userIds.add(join.user.id);
        }
      }

      rows.push({
        emphasis: true,
        cells: [
          String(representative.no),
          representative.srNo || "—",
          representative.strategicObjective || "—",
          representative.corporateTitle,
          representative.department,
          representative.measure,
          String(parentTarget),
          `${parentWeight.toFixed(1)}%`,
          userIds.size > 0 ? `${userIds.size} user${userIds.size === 1 ? "" : "s"}` : "—"
        ]
      });

      for (const child of displayAssignmentRows(group.children)) {
        const childUsers = new Set(
          (child.initiative?.responsibleUsers ?? []).map((join) => join.user.id)
        );
        rows.push({
          cells: [
            "",
            "",
            "",
            `${PDF_CHILD_PREFIX}${child.initiativeTitle || child.kpiTitle}`,
            child.department,
            child.measure,
            String(child.targetOutput),
            `${child.weight.toFixed(1)}%`,
            childUsers.size > 0 ? `${childUsers.size} user${childUsers.size === 1 ? "" : "s"}` : "—"
          ]
        });
      }
    }

    sections.push({ title: PERSP_LABEL[perspective], headers, rows, quadrantWeight });
  }

  return { sections, weightSummary: buildWeightSummary(perspectiveWeights) };
}

export function downloadIndividualCardPdf(input: {
  fileName: string;
  metadata: ScorecardPrintMetadata;
  groupedByPerspectiveAndKpi: Map<Perspective, Array<{ children: IndividualAssignment[] }>>;
}) {
  const { sections, weightSummary } = buildIndividualCardPdfSections(input.groupedByPerspectiveAndKpi);
  downloadScorecardPdf({
    fileName: input.fileName,
    metadata: input.metadata,
    sections: compactPdfSections(sections),
    weightSummary
  });
}

export type RollupPdfGridRow = {
  rowType: "parent" | "child";
  no: number;
  srNo?: string | null;
  strategicObjective?: string | null;
  specificObjective?: string | null;
  kpiTitle: string;
  initiativeTitle: string | null;
  department: string;
  measure: string;
  targetOutput: number;
  weight: number;
  perspective: Perspective;
  performance: StaffPerformance | null;
};

const mapRollupRowToStaffRow = (row: RollupPdfGridRow): StaffGridRow => ({
  rowType: row.rowType,
  no: row.no,
  srNo: row.srNo ?? null,
  strategicObjective: row.strategicObjective ?? null,
  specificObjective: row.specificObjective ?? null,
  department: row.department,
  measure: row.measure,
  targetOutput: row.targetOutput,
  weight: row.weight,
  perspective: row.perspective,
  kpiTitle: row.kpiTitle,
  initiativeTitle: row.initiativeTitle,
  performance: row.performance
});

const mapRollupGroupedRows = (grouped: Map<Perspective, RollupPdfGridRow[]>) => {
  const mapped = new Map<Perspective, StaffGridRow[]>();
  for (const perspective of PERSPECTIVE_ORDER) {
    mapped.set(perspective, (grouped.get(perspective) ?? []).map(mapRollupRowToStaffRow));
  }
  return mapped;
};

export function downloadRollupScorecardPdf(input: {
  fileName: string;
  metadata: ScorecardPrintMetadata;
  groupedByPerspective: Map<Perspective, RollupPdfGridRow[]>;
  performanceTab: PerformanceTab;
}) {
  downloadStaffScorecardPdf({
    fileName: input.fileName,
    metadata: input.metadata,
    groupedByPerspective: mapRollupGroupedRows(input.groupedByPerspective),
    performanceTab: input.performanceTab
  });
}

export function downloadModeratedScorecardPdf(input: {
  fileName: string;
  metadata: ScorecardPrintMetadata;
  groupedByPerspective: Map<Perspective, RollupPdfGridRow[]>;
  performanceTab: PerformanceTab;
}) {
  downloadRollupScorecardPdf({
    ...input,
    metadata: {
      ...input.metadata,
      title: input.metadata.title ?? "Individual moderated scorecard",
      subtitle: input.metadata.subtitle ?? "Moderated official record"
    }
  });
}

const STANDARDS_STAGE_LABEL: Record<string, string> = {
  Preliminary: "0 — Preliminary",
  Proposal: "1 — Proposal",
  Preparatory: "2 — Preparatory",
  Committee: "3 — Committee",
  Enquiry: "4 — Enquiry",
  Ballot: "5 — Ballot",
  Approval: "6 — Approval",
  PublishedStandard: "7 — Published"
};

export type StandardsPipelinePdfReport = {
  fiscalYear: { year: number };
  summary: {
    totalProjects: number;
    pipelineCount: number;
    publishedCount: number;
    publishedTarget: number;
    publishedProgressPct: number;
    agingCount: number;
  };
  funnel: Array<{ label: string; count: number }>;
  byTechnicalCommittee: Array<{
    code: string;
    name: string;
    pipelineCount: number;
    publishedCount: number;
    projectCount: number;
    lastUpdatedAt: string | null;
    lastUpdatedBy: string | null;
  }>;
  recentActivity: Array<{
    projectRef: string;
    title: string | null;
    documentType: string;
    proceduralStage: string;
    technicalCommitteeCode: string | null;
    enteredByName: string;
    updatedAt: string;
  }>;
};

const fmtPipelineDate = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "—";

export function buildStandardsPipelinePdfSections(report: StandardsPipelinePdfReport): PdfTableSection[] {
  const summaryRows: PdfTableSection["rows"] = [
    { cells: ["In pipeline (stages 0–6)", String(report.summary.pipelineCount)] },
    { cells: ["Published (stage 7)", String(report.summary.publishedCount)] },
    {
      cells: [
        "FY published progress",
        `${report.summary.publishedCount} / ${report.summary.publishedTarget} (${report.summary.publishedProgressPct.toFixed(0)}%)`
      ]
    },
    { cells: ["Aging (>90 days)", String(report.summary.agingCount)] },
    { cells: ["Total projects", String(report.summary.totalProjects)] }
  ];

  const funnelRows = report.funnel.map((row) => ({ cells: [row.label, String(row.count)] }));

  const tcRows = report.byTechnicalCommittee.map((row) => ({
    cells: [
      row.code,
      row.name,
      String(row.pipelineCount),
      String(row.publishedCount),
      String(row.projectCount),
      row.lastUpdatedAt
        ? `${fmtPipelineDate(row.lastUpdatedAt)}${row.lastUpdatedBy ? ` · ${row.lastUpdatedBy}` : ""}`
        : "—"
    ]
  }));

  const projectRows = report.recentActivity.map((row) => ({
    cells: [
      row.projectRef,
      row.title?.trim() || "—",
      row.documentType,
      STANDARDS_STAGE_LABEL[row.proceduralStage] ?? row.proceduralStage,
      row.technicalCommitteeCode ?? "—",
      row.enteredByName,
      fmtPipelineDate(row.updatedAt)
    ]
  }));

  return [
    {
      title: "FY summary",
      headers: ["Metric", "Value"],
      rows: summaryRows
    },
    {
      title: "Stage funnel",
      headers: ["Stage", "Count"],
      rows: funnelRows
    },
    {
      title: "By technical committee",
      headers: ["TC", "Name", "Pipeline", "Published", "Projects", "Last updated"],
      rows: tcRows
    },
    {
      title: "Standards project register",
      headers: ["Ref", "Title", "Doc type", "Stage", "TC", "Updated by", "Updated"],
      rows: projectRows
    }
  ];
}

export function downloadStandardsPipelinePdf(input: {
  fileName: string;
  metadata: ScorecardPrintMetadata;
  report: StandardsPipelinePdfReport;
}) {
  downloadScorecardPdf({
    fileName: input.fileName,
    metadata: input.metadata,
    sections: buildStandardsPipelinePdfSections(input.report)
  });
}
