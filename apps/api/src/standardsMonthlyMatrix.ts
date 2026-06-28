import { StandardsKpiKind, StandardsStage } from "#prisma";
import { resolveFiscalMonthSlot } from "./standardsSync.js";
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

type StageEventWithProgress = StageEventLike & {
  progressId?: string;
};

type ProjectLike = {
  id?: string;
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
    const idx = resolveFiscalMonthSlot(event.changedAt, fiscalYear);
    counts[event.toStage][idx] += 1;
  }
  return counts;
}

/** Attribute each project's current stage to its last update (or publication) month. */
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
      if (!when) continue;
      const idx = resolveFiscalMonthSlot(when, fiscalYear);
      counts[StandardsStage.PublishedStandard][idx] += 1;
      continue;
    }
    if (project.proceduralStage === StandardsStage.PublishedStandard) continue;
    const idx = resolveFiscalMonthSlot(project.updatedAt, fiscalYear);
    counts[project.proceduralStage][idx] += 1;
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
  events: StageEventWithProgress[];
  projects: ProjectLike[];
  kinds: StandardsKpiKind[];
  projectIds?: Set<string>;
}): StandardsMonthlyMatrixReport {
  const projectFilter = input.projectIds;
  const projects = projectFilter
    ? input.projects.filter((project) => project.id != null && projectFilter.has(project.id))
    : input.projects;
  const events = projectFilter
    ? input.events.filter((event) =>
        event.progressId ? projectFilter.has(event.progressId) : false
      )
    : input.events;

  const pipelineCounts = buildStageMonthCountsFromProjects(
    projects,
    StandardsKpiKind.PipelineStatus,
    input.fiscalYear
  );
  const publishedCounts = buildStageMonthCountsFromProjects(
    projects,
    StandardsKpiKind.SectorDeliverables,
    input.fiscalYear
  );

  const pipeline = toMatrixRows(PIPELINE_STAGE_CATALOG, pipelineCounts);
  const published = toMatrixRows(PUBLISHED_STAGE_CATALOG, publishedCounts);

  return {
    fiscalYear: input.fiscalYear,
    monthLabels: monthLabels(input.fiscalYear.startMonth),
    pipeline,
    published,
    pipelineTotals: columnTotals(pipeline),
    publishedTotals: columnTotals(published)
  };
}
