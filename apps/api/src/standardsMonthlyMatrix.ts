import { StandardsKpiKind, StandardsStage } from "#prisma";
import { fiscalMonthIndex, dateInFiscalYear } from "./standardsSync.js";
import {
  PIPELINE_STAGE_CATALOG,
  PUBLISHED_STAGE_CATALOG,
  STANDARDS_STAGE_CATALOG,
  stageLabel
} from "./standardsStageCatalog.js";

export type StandardsMonthlyMatrixRow = {
  stage: StandardsStage;
  index: number;
  stageLabel: string;
  documentName: string;
  abbreviation: string;
  months: number[];
  total: number;
};

export type StandardsMonthlyMatrixReport = {
  fiscalYear: { year: number; startMonth: number; endMonth: number };
  monthLabels: string[];
  pipeline: StandardsMonthlyMatrixRow[];
  published: StandardsMonthlyMatrixRow[];
  pipelineTotals: number[];
  publishedTotals: number[];
};

type StageEventLike = {
  toStage: StandardsStage;
  changedAt: Date;
};

type ProjectLike = {
  proceduralStage: StandardsStage;
  createdAt: Date;
  publishedAt: Date | null;
  updatedAt: Date;
};

function emptyStageMonths(): Record<StandardsStage, number[]> {
  const rows = {} as Record<StandardsStage, number[]>;
  for (const row of STANDARDS_STAGE_CATALOG) {
    rows[row.stage] = Array(12).fill(0);
  }
  return rows;
}

/** Count stage entries per fiscal month from audit events (and initial registration). */
export function buildStageMonthCountsFromEvents(
  events: StageEventLike[],
  fiscalYear: { year: number; startMonth: number; endMonth: number }
): Record<StandardsStage, number[]> {
  const counts = emptyStageMonths();
  for (const event of events) {
    if (!dateInFiscalYear(event.changedAt, fiscalYear)) continue;
    const idx = fiscalMonthIndex(event.changedAt, fiscalYear);
    if (idx < 0 || idx >= 12) continue;
    counts[event.toStage][idx] += 1;
  }
  return counts;
}

/** Fallback when no events exist: attribute current stage to updated/published month. */
export function buildStageMonthCountsFromProjects(
  projects: ProjectLike[],
  kind: StandardsKpiKind,
  fiscalYear: { year: number; startMonth: number; endMonth: number }
): Record<StandardsStage, number[]> {
  const counts = emptyStageMonths();
  for (const project of projects) {
    if (kind === StandardsKpiKind.SectorDeliverables) {
      if (project.proceduralStage !== StandardsStage.PublishedStandard) continue;
      const when = project.publishedAt ?? project.updatedAt;
      if (!dateInFiscalYear(when, fiscalYear)) continue;
      const idx = fiscalMonthIndex(when, fiscalYear);
      if (idx >= 0 && idx < 12) counts[StandardsStage.PublishedStandard][idx] += 1;
      continue;
    }
    if (project.proceduralStage === StandardsStage.PublishedStandard) continue;
    const when = project.updatedAt;
    if (!dateInFiscalYear(when, fiscalYear)) continue;
    const idx = fiscalMonthIndex(when, fiscalYear);
    if (idx >= 0 && idx < 12) counts[project.proceduralStage][idx] += 1;
  }
  return counts;
}

function monthLabels(startMonth: number): string[] {
  return Array.from({ length: 12 }, (_, i) => `M${((startMonth - 1 + i) % 12) + 1}`);
}

function toMatrixRows(
  catalog: typeof STANDARDS_STAGE_CATALOG,
  counts: Record<StandardsStage, number[]>
): StandardsMonthlyMatrixRow[] {
  return catalog.map((row) => {
    const months = counts[row.stage];
    return {
      stage: row.stage,
      index: row.index,
      stageLabel: stageLabel(row.index, row.stageName),
      documentName: row.documentName,
      abbreviation: row.abbreviation,
      months: [...months],
      total: months.reduce((sum, n) => sum + n, 0)
    };
  });
}

function columnTotals(rows: StandardsMonthlyMatrixRow[]): number[] {
  const totals = Array(12).fill(0);
  for (const row of rows) {
    row.months.forEach((n, i) => {
      totals[i] += n;
    });
  }
  return totals;
}

export function buildStandardsMonthlyMatrixReport(input: {
  fiscalYear: { year: number; startMonth: number; endMonth: number };
  events: StageEventLike[];
  projects: ProjectLike[];
  kinds: StandardsKpiKind[];
}): StandardsMonthlyMatrixReport {
  const counts =
    input.events.length > 0
      ? buildStageMonthCountsFromEvents(input.events, input.fiscalYear)
      : buildStageMonthCountsFromProjects(
          input.projects,
          input.kinds.includes(StandardsKpiKind.PipelineStatus)
            ? StandardsKpiKind.PipelineStatus
            : StandardsKpiKind.SectorDeliverables,
          input.fiscalYear
        );

  const pipeline = toMatrixRows(PIPELINE_STAGE_CATALOG, counts);
  const published = toMatrixRows(PUBLISHED_STAGE_CATALOG, counts);

  return {
    fiscalYear: input.fiscalYear,
    monthLabels: monthLabels(input.fiscalYear.startMonth),
    pipeline,
    published,
    pipelineTotals: columnTotals(pipeline),
    publishedTotals: columnTotals(published)
  };
}
