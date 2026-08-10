import { StandardsKpiKind, StandardsStage, type StandardsProjectProgress } from "#prisma";
import { resolveStandardsLineTechnicalCommitteeId } from "./standardsKpi.js";
import { prisma } from "./prisma.js";
import { buildStandardsMonthlyMatrixReport, type StandardsMonthlyMatrixReport } from "./standardsMonthlyMatrix.js";
import { STANDARDS_STAGE_CATALOG, stageLabel } from "./standardsStageCatalog.js";

const STAGE_FUNNEL = STANDARDS_STAGE_CATALOG.map((row) => ({
  stage: row.stage,
  label: stageLabel(row.index, row.stageName),
  index: row.index
}));

const AGING_THRESHOLD_DAYS = 90;

export type StandardsPipelineReport = {
  fiscalYearId: string;
  fiscalYear: { id: string; year: number; isActive: boolean };
  summary: {
    totalProjects: number;
    pipelineCount: number;
    publishedCount: number;
    publishedTarget: number;
    publishedProgressPct: number;
    agingCount: number;
  };
  funnel: Array<{ stage: StandardsStage; label: string; index: number; count: number }>;
  byTechnicalCommittee: Array<{
    technicalCommitteeId: string | null;
    code: string;
    name: string;
    pipelineCount: number;
    publishedCount: number;
    projectCount: number;
    lastUpdatedAt: string | null;
    lastUpdatedBy: string | null;
  }>;
  byDocumentType: Array<{ documentType: string; pipelineCount: number; publishedCount: number }>;
  recentActivity: Array<{
    id: string;
    projectRef: string;
    title: string | null;
    documentType: string;
    proceduralStage: StandardsStage;
    technicalCommitteeCode: string | null;
    updatedAt: string;
    enteredByName: string;
  }>;
  monthlyMatrix: StandardsMonthlyMatrixReport;
  registerLines: Array<{
    departmentKpiId: string;
    kpiTitle: string;
    standardsKpiKind: StandardsKpiKind;
    technicalCommitteeId: string | null;
    technicalCommitteeCode: string | null;
    technicalCommitteeName: string | null;
  }>;
};

function isAging(project: Pick<StandardsProjectProgress, "updatedAt">, now = Date.now()) {
  const ageMs = now - project.updatedAt.getTime();
  return ageMs > AGING_THRESHOLD_DAYS * 24 * 60 * 60 * 1000;
}

export async function buildStandardsPipelineReport(fiscalYearId: string): Promise<StandardsPipelineReport | null> {
  const fiscalYear = await prisma.fiscalYear.findUnique({ where: { id: fiscalYearId } });
  if (!fiscalYear) return null;

  const [projects, deliverableKpis, stageEvents, registerLineRows] = await Promise.all([
    prisma.standardsProjectProgress.findMany({
      where: { fiscalYearId },
      include: {
        technicalCommittee: { select: { id: true, code: true, name: true } },
        enteredBy: { select: { name: true } }
      },
      orderBy: { updatedAt: "desc" }
    }),
    prisma.corporateKPI.findMany({
      where: {
        fiscalYearId,
        isStandardsKpi: true,
        standardsKpiKind: StandardsKpiKind.SectorDeliverables
      },
      select: { targetOutput: true }
    }),
    prisma.standardsStageEvent.findMany({
      where: { progress: { fiscalYearId } },
      select: { toStage: true, changedAt: true, progressId: true }
    }),
    prisma.departmentKPICascaded.findMany({
      where: {
        corporateKpi: {
          fiscalYearId,
          isStandardsKpi: true,
          standardsKpiKind: { not: null }
        }
      },
      select: {
        id: true,
        initiative: {
          select: {
            title: true,
            technicalCommitteeId: true,
            technicalCommittee: { select: { id: true, code: true, name: true } }
          }
        },
        corporateKpi: {
          select: {
            title: true,
            standardsKpiKind: true,
            technicalCommitteeId: true,
            technicalCommittee: { select: { id: true, code: true, name: true } }
          }
        }
      },
      orderBy: [{ corporateKpi: { no: "asc" } }, { id: "asc" }]
    })
  ]);

  const funnelCounts = new Map<StandardsStage, number>();
  for (const row of STAGE_FUNNEL) funnelCounts.set(row.stage, 0);
  for (const project of projects) {
    funnelCounts.set(project.proceduralStage, (funnelCounts.get(project.proceduralStage) ?? 0) + 1);
  }

  const pipelineCount = projects.filter(
    (p) => p.proceduralStage !== StandardsStage.PublishedStandard
  ).length;
  const publishedCount = projects.filter(
    (p) => p.proceduralStage === StandardsStage.PublishedStandard
  ).length;
  const publishedTarget = deliverableKpis.reduce((sum, kpi) => sum + kpi.targetOutput, 0);
  const publishedProgressPct =
    publishedTarget > 0 ? Math.min(100, (publishedCount / publishedTarget) * 100) : 0;

  const tcMap = new Map<
    string,
    {
      technicalCommitteeId: string | null;
      code: string;
      name: string;
      pipelineCount: number;
      publishedCount: number;
      projectCount: number;
      lastUpdatedAt: Date | null;
      lastUpdatedBy: string | null;
    }
  >();

  const docTypeMap = new Map<string, { pipelineCount: number; publishedCount: number }>();

  for (const project of projects) {
    const tcKey = project.technicalCommitteeId ?? "__none__";
    const tcRow = tcMap.get(tcKey) ?? {
      technicalCommitteeId: project.technicalCommitteeId,
      code: project.technicalCommittee?.code ?? "—",
      name: project.technicalCommittee?.name ?? "Unassigned TC",
      pipelineCount: 0,
      publishedCount: 0,
      projectCount: 0,
      lastUpdatedAt: null,
      lastUpdatedBy: null
    };
    tcRow.projectCount += 1;
    if (project.proceduralStage === StandardsStage.PublishedStandard) {
      tcRow.publishedCount += 1;
    } else {
      tcRow.pipelineCount += 1;
    }
    if (!tcRow.lastUpdatedAt || project.updatedAt > tcRow.lastUpdatedAt) {
      tcRow.lastUpdatedAt = project.updatedAt;
      tcRow.lastUpdatedBy = project.enteredBy.name;
    }
    tcMap.set(tcKey, tcRow);

    const docRow = docTypeMap.get(project.documentType) ?? { pipelineCount: 0, publishedCount: 0 };
    if (project.proceduralStage === StandardsStage.PublishedStandard) {
      docRow.publishedCount += 1;
    } else {
      docRow.pipelineCount += 1;
    }
    docTypeMap.set(project.documentType, docRow);
  }

  const agingCount = projects.filter(
    (p) => p.proceduralStage !== StandardsStage.PublishedStandard && isAging(p)
  ).length;

  const monthlyMatrix = buildStandardsMonthlyMatrixReport({
    fiscalYear: {
      year: fiscalYear.year,
      startMonth: fiscalYear.startMonth,
      endMonth: fiscalYear.endMonth
    },
    events: stageEvents,
    projects,
    kinds: [StandardsKpiKind.PipelineStatus, StandardsKpiKind.SectorDeliverables]
  });

  const registerLines = registerLineRows
    .map((row) => {
      const corp = row.corporateKpi;
      const kind = corp.standardsKpiKind;
      if (!kind) return null;
      const technicalCommitteeId = resolveStandardsLineTechnicalCommitteeId({
        initiativeTechnicalCommitteeId: row.initiative?.technicalCommitteeId,
        corporateTechnicalCommitteeId: corp.technicalCommitteeId
      });
      const tc = row.initiative?.technicalCommittee ?? corp.technicalCommittee;
      const kpiTitle = row.initiative?.title?.trim()
        ? `${corp.title} — ${row.initiative.title}`
        : corp.title;
      return {
        departmentKpiId: row.id,
        kpiTitle,
        standardsKpiKind: kind,
        technicalCommitteeId,
        technicalCommitteeCode: tc?.code ?? null,
        technicalCommitteeName: tc?.name ?? null
      };
    })
    .filter((row): row is NonNullable<typeof row> => row !== null);

  return {
    fiscalYearId,
    fiscalYear: { id: fiscalYear.id, year: fiscalYear.year, isActive: fiscalYear.isActive },
    summary: {
      totalProjects: projects.length,
      pipelineCount,
      publishedCount,
      publishedTarget,
      publishedProgressPct,
      agingCount
    },
    funnel: STAGE_FUNNEL.map((row) => ({
      ...row,
      count: funnelCounts.get(row.stage) ?? 0
    })),
    byTechnicalCommittee: [...tcMap.values()]
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((row) => ({
        technicalCommitteeId: row.technicalCommitteeId,
        code: row.code,
        name: row.name,
        pipelineCount: row.pipelineCount,
        publishedCount: row.publishedCount,
        projectCount: row.projectCount,
        lastUpdatedAt: row.lastUpdatedAt?.toISOString() ?? null,
        lastUpdatedBy: row.lastUpdatedBy
      })),
    byDocumentType: [...docTypeMap.entries()]
      .map(([documentType, counts]) => ({ documentType, ...counts }))
      .sort((a, b) => a.documentType.localeCompare(b.documentType)),
    recentActivity: projects.slice(0, 15).map((project) => ({
      id: project.id,
      projectRef: project.projectRef,
      title: project.title,
      documentType: project.documentType,
      proceduralStage: project.proceduralStage,
      technicalCommitteeCode: project.technicalCommittee?.code ?? null,
      updatedAt: project.updatedAt.toISOString(),
      enteredByName: project.enteredBy.name
    })),
    monthlyMatrix,
    registerLines
  };
}
