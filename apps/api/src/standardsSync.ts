import {
  FundingPartner,
  Measure,
  StandardsKpiKind,
  StandardsStage,
  StandardsStudyStatus,
  type Prisma,
  type StandardsProjectProgress
} from "#prisma";
import { prisma } from "./prisma.js";
import { recalculateScorecardRow, resolveLineOwnerUserId } from "./sharedKpiPerformance.js";
import { standardsStageAllowedForKind, resolveStandardsLineTechnicalCommitteeId } from "./standardsKpi.js";
import { lockDepartmentKpiLineForUpdate } from "./scorecardLock.js";
import { standardsTcLineDepartmentKpiInclude } from "./prismaIncludes.js";
import {
  buildMatrixFromManualCounts,
  manualCountsToJson,
  manualStageCountsFromInput,
  parseManualStageMonths,
  scorecardMonthsFromManualMatrix,
  type StageMonthCountInput
} from "./standardsManualMatrix.js";

export type { StageMonthCountInput } from "./standardsManualMatrix.js";
import {
  buildStandardsMonthlyMatrixReport,
  type StandardsMonthlyMatrixReport
} from "./standardsMonthlyMatrix.js";

export type StandardsProgressProjectInput = {
  projectRef: string;
  documentType: string;
  proceduralStage: StandardsStage;
  title?: string | null;
  titleEn?: string | null;
  titleFr?: string | null;
  technicalCommitteeId?: string | null;
  sectorId?: string | null;
  fundingPartner?: FundingPartner | null;
  studyStatus?: StandardsStudyStatus | null;
  publishedAt?: string | null;
  delete?: boolean;
};

const standardsTcLineProjectInclude = {
  enteredBy: { select: { id: true, name: true } },
  technicalCommittee: { select: { id: true, code: true, name: true } },
  publishedDocuments: {
    select: {
      id: true,
      language: true,
      fileName: true,
      fileUrl: true,
      mimeType: true,
      createdAt: true
    }
  }
} satisfies Prisma.StandardsProjectProgressInclude;

export type StandardsTcLineProject = Prisma.StandardsProjectProgressGetPayload<{
  include: typeof standardsTcLineProjectInclude;
}>;

type StandardsTcLineDepartmentKpi = Prisma.DepartmentKPICascadedGetPayload<{
  include: typeof standardsTcLineDepartmentKpiInclude;
}>;

type StandardsTcLineAssignment = Prisma.IndividualKPICascadedGetPayload<{
  include: {
    user: { select: { id: true; name: true } };
    reviewingManager: { select: { id: true; name: true } };
    scorecards: true;
  };
}>;

export type StandardsTcLineContextResult =
  | { ok: false; status: number; error: string }
  | {
      ok: true;
      departmentKpi: StandardsTcLineDepartmentKpi;
      corp: StandardsTcLineDepartmentKpi["corporateKpi"];
      fiscalYear: NonNullable<Awaited<ReturnType<typeof prisma.fiscalYear.findUnique>>>;
      assignments: StandardsTcLineAssignment[];
      projects: StandardsTcLineProject[];
      kpiTitle: string;
    };

const pad2 = (n: number) => String(n).padStart(2, "0");

export function fiscalYearWindow(year: number, startMonth: number, endMonth: number) {
  const endYear = endMonth >= startMonth ? year : year + 1;
  return {
    startDate: `${year}-${pad2(startMonth)}-01`,
    endDate: `${endYear}-${pad2(endMonth)}-${pad2(endMonth === 2 ? 28 : endMonth === 4 || endMonth === 6 || endMonth === 9 || endMonth === 11 ? 30 : 31)}`
  };
}

/** Map a date to fiscal month column 0–11 (M1–M12 in the FY grid). */
export function resolveFiscalMonthSlot(
  date: Date,
  fiscalYear: { year: number; startMonth: number; endMonth: number }
): number {
  const strict = fiscalMonthIndex(date, fiscalYear);
  if (strict >= 0 && strict < 12) return strict;
  const calendarMonth = date.getMonth() + 1;
  return (calendarMonth - fiscalYear.startMonth + 12) % 12;
}

/** Map a calendar date to scorecard month index 0–11 within a fiscal year (startMonth = month1). */
export function fiscalMonthIndex(
  date: Date,
  fiscalYear: { year: number; startMonth: number }
): number {
  const calendarMonth = date.getMonth() + 1;
  const calendarYear = date.getFullYear();
  if (calendarMonth >= fiscalYear.startMonth) {
    if (calendarYear !== fiscalYear.year) return -1;
    return calendarMonth - fiscalYear.startMonth;
  }
  if (calendarYear !== fiscalYear.year + 1) return -1;
  return 12 - fiscalYear.startMonth + calendarMonth;
}

export function dateInFiscalYear(
  date: Date,
  fiscalYear: { year: number; startMonth: number; endMonth: number }
): boolean {
  const { startDate, endDate } = fiscalYearWindow(
    fiscalYear.year,
    fiscalYear.startMonth,
    fiscalYear.endMonth
  );
  const iso = date.toISOString().slice(0, 10);
  return iso >= startDate && iso <= endDate;
}

/** Default publication date for ARS rows when the user leaves the field blank. */
export function defaultPublishedAtForFiscalYear(fiscalYear: {
  year: number;
  startMonth: number;
  endMonth: number;
}): Date {
  const now = new Date();
  if (dateInFiscalYear(now, fiscalYear)) {
    return now;
  }
  return new Date(fiscalYear.year, fiscalYear.startMonth - 1, 1);
}

/** Period-end snapshot: published counts by FY month (i.) or WIP snapshot by update month (i(b)). */
export function deriveStandardsMonths(
  projects: Array<Pick<StandardsProjectProgress, "proceduralStage" | "publishedAt" | "updatedAt">>,
  kind: StandardsKpiKind,
  fiscalYear: { year: number; startMonth: number; endMonth: number }
): number[] {
  const months = Array(12).fill(0);
  for (const project of projects) {
    if (kind === StandardsKpiKind.SectorDeliverables) {
      if (project.proceduralStage !== StandardsStage.PublishedStandard) continue;
      const when = project.publishedAt ?? project.updatedAt;
      if (!when) continue;
      const idx = resolveFiscalMonthSlot(when, fiscalYear);
      months[idx] += 1;
      continue;
    }
    if (project.proceduralStage === StandardsStage.PublishedStandard) continue;
    const when = project.updatedAt;
    const idx = resolveFiscalMonthSlot(when, fiscalYear);
    months[idx] += 1;
  }
  return months;
}

export function resolveStandardsLineTechnicalCommittee(
  ctx: Extract<StandardsTcLineContextResult, { ok: true }>
) {
  const lineTc = ctx.departmentKpi.initiative?.technicalCommittee ?? ctx.corp.technicalCommittee ?? null;
  const lineTechnicalCommitteeId = resolveStandardsLineTechnicalCommitteeId({
    initiativeTechnicalCommitteeId: ctx.departmentKpi.initiative?.technicalCommitteeId ?? null,
    corporateTechnicalCommitteeId: ctx.corp.technicalCommitteeId
  });
  return { lineTc, lineTechnicalCommitteeId };
}

export async function loadStandardsTcLineContext(
  departmentKpiId: string,
  fiscalYearId: string
): Promise<StandardsTcLineContextResult> {
  const departmentKpi = await prisma.departmentKPICascaded.findUnique({
    where: { id: departmentKpiId },
    include: standardsTcLineDepartmentKpiInclude
  });
  if (!departmentKpi) {
    return { ok: false as const, status: 404 as const, error: "Department KPI line not found" };
  }
  const corp = departmentKpi.corporateKpi;
  if (!corp.isStandardsKpi || !corp.standardsKpiKind) {
    return { ok: false as const, status: 400 as const, error: "This KPI line is not a standards register line" };
  }
  const fiscalYear = await prisma.fiscalYear.findUnique({ where: { id: fiscalYearId } });
  if (!fiscalYear) {
    return { ok: false as const, status: 404 as const, error: "Fiscal year not found" };
  }
  const assignments = await prisma.individualKPICascaded.findMany({
    where: { departmentKpiId, fiscalYearId, isActive: true },
    include: {
      user: { select: { id: true, name: true } },
      reviewingManager: { select: { id: true, name: true } },
      scorecards: true
    }
  });
  const projects: StandardsTcLineProject[] = await prisma.standardsProjectProgress.findMany({
    where: { departmentKpiId, fiscalYearId },
    orderBy: [{ updatedAt: "desc" }, { projectRef: "asc" }],
    include: standardsTcLineProjectInclude
  });
  return {
    ok: true as const,
    departmentKpi,
    corp,
    fiscalYear,
    assignments,
    projects,
    kpiTitle: departmentKpi.initiative?.title
      ? `${corp.title} — ${departmentKpi.initiative.title}`
      : corp.title
  };
}

export async function canUserEditStandardsRegister(
  ctx: Extract<StandardsTcLineContextResult, { ok: true }>,
  userId: string,
  userRole: string | undefined
): Promise<boolean> {
  const access = await resolveStandardsRegisterEditorAccess(ctx, userId, userRole);
  return access.allowed;
}

async function resolveStandardsRegisterEditorAccess(
  ctx: Extract<StandardsTcLineContextResult, { ok: true }>,
  userId: string,
  userRole: string | undefined
): Promise<
  | { allowed: true; assignmentId: string }
  | { allowed: false; status: number; error: string }
> {
  if (userRole === "SystemAdmin" || userRole === "CEO") {
    const owner = ctx.assignments.find((row) => row.isProcessOwner) ?? ctx.assignments[0];
    if (!owner) {
      return { allowed: false, status: 400, error: "No process owner designated for this standards line" };
    }
    return { allowed: true, assignmentId: owner.id };
  }

  const lineOwnerUserId = resolveLineOwnerUserId(ctx.departmentKpi.corporateKpi, ctx.departmentKpi.initiative);
  const assignment = ctx.assignments.find((row) => row.userId === userId);
  const { lineTc } = resolveStandardsLineTechnicalCommittee(ctx);
  const isLineTcManager = lineTc?.tcManager?.id === userId;

  let isSectorTcManager = false;
  if (ctx.corp.standardsKpiKind === StandardsKpiKind.SectorDeliverables && !lineTc) {
    isSectorTcManager =
      (await prisma.technicalCommittee.count({ where: { tcManagerUserId: userId } })) > 0;
  }

  const allowedByRole =
    assignment?.isProcessOwner === true ||
    assignment?.userId === lineOwnerUserId ||
    isLineTcManager ||
    isSectorTcManager;

  if (!allowedByRole) {
    if (!assignment && !isLineTcManager && !isSectorTcManager) {
      return { allowed: false, status: 403, error: "You are not assigned to this KPI line" };
    }
    return {
      allowed: false,
      status: 403,
      error: "Only the KPI owner or TC manager may update standards progress for this line"
    };
  }

  const editorAssignment =
    assignment ??
    ctx.assignments.find((row) => row.isProcessOwner) ??
    ctx.assignments[0];

  if (!editorAssignment) {
    return {
      allowed: false,
      status: 400,
      error: "No assignment on this standards line to sync scorecard months"
    };
  }

  return { allowed: true, assignmentId: editorAssignment.id };
}

export async function assertStandardsLineEditor(
  departmentKpiId: string,
  fiscalYearId: string,
  userId: string,
  userRole: string | undefined
): Promise<{ ok: true; assignmentId: string } | { ok: false; status: number; error: string }> {
  const ctx = await loadStandardsTcLineContext(departmentKpiId, fiscalYearId);
  if (!ctx.ok) {
    return { ok: false, status: ctx.status, error: ctx.error };
  }
  const access = await resolveStandardsRegisterEditorAccess(ctx, userId, userRole);
  if (!access.allowed) {
    return { ok: false, status: access.status, error: access.error };
  }
  return { ok: true, assignmentId: access.assignmentId };
}

async function syncScorecardsFromRegister(
  tx: Prisma.TransactionClient,
  input: {
    departmentKpiId: string;
    fiscalYearId: string;
    kind: StandardsKpiKind;
    measure: Measure;
    fiscalYear: { year: number; startMonth: number; endMonth: number };
  }
): Promise<{ syncedScorecardIds: string[]; months: number[] }> {
  const [projects, deptKpi] = await Promise.all([
    tx.standardsProjectProgress.findMany({
      where: { departmentKpiId: input.departmentKpiId, fiscalYearId: input.fiscalYearId }
    }),
    tx.departmentKPICascaded.findUnique({
      where: { id: input.departmentKpiId },
      select: { standardsManualStageMonths: true }
    })
  ]);
  const manual = parseManualStageMonths(deptKpi?.standardsManualStageMonths);
  const months = manual
    ? scorecardMonthsFromManualMatrix(manual, input.kind, input.fiscalYear)
    : deriveStandardsMonths(projects, input.kind, input.fiscalYear);
  const assignments = await tx.individualKPICascaded.findMany({
    where: { departmentKpiId: input.departmentKpiId, fiscalYearId: input.fiscalYearId, isActive: true },
    include: { scorecards: true }
  });
  const syncedScorecardIds: string[] = [];
  for (const assignment of assignments) {
    const scorecard = assignment.scorecards[0];
    if (!scorecard || scorecard.status === "Locked") continue;
    const updated = await recalculateScorecardRow(
      scorecard.id,
      months,
      input.measure,
      scorecard.status,
      { client: tx }
    );
    syncedScorecardIds.push(updated.id);
  }
  return { syncedScorecardIds, months };
}

/** Re-derive months from the standards register and write to every assignee on the line. */
export async function syncDepartmentLineScorecardsFromStandardsRegister(
  departmentKpiId: string,
  fiscalYearId: string
): Promise<{ syncedScorecardIds: string[] } | null> {
  const ctx = await loadStandardsTcLineContext(departmentKpiId, fiscalYearId);
  if (!ctx.ok) {
    return null;
  }
  return prisma.$transaction(async (tx) => {
    const result = await syncScorecardsFromRegister(tx, {
      departmentKpiId,
      fiscalYearId,
      kind: ctx.corp.standardsKpiKind!,
      measure: ctx.corp.measure,
      fiscalYear: ctx.fiscalYear
    });
    return { syncedScorecardIds: result.syncedScorecardIds };
  });
}

export async function saveStandardsTcLineProgress(input: {
  departmentKpiId: string;
  fiscalYearId: string;
  enteredByUserId: string;
  projects: StandardsProgressProjectInput[];
  stageMonthCounts?: StageMonthCountInput[];
}) {
  const ctx = await loadStandardsTcLineContext(input.departmentKpiId, input.fiscalYearId);
  if (!ctx.ok) {
    return ctx;
  }
  const { corp, fiscalYear } = ctx;
  const kind = corp.standardsKpiKind!;
  const lineTechnicalCommitteeId = resolveStandardsLineTechnicalCommitteeId({
    initiativeTechnicalCommitteeId: ctx.departmentKpi.initiative?.technicalCommitteeId,
    corporateTechnicalCommitteeId: corp.technicalCommitteeId
  });

  for (const row of input.projects) {
    if (!standardsStageAllowedForKind(kind, row.proceduralStage)) {
      return {
        ok: false as const,
        status: 400 as const,
        error: `Stage ${row.proceduralStage} is not allowed for ${kind} standards KPIs`
      };
    }
  }

  const result = await prisma.$transaction(async (tx) => {
    await lockDepartmentKpiLineForUpdate(tx, input.departmentKpiId);

    if (input.stageMonthCounts !== undefined) {
      const manual = manualStageCountsFromInput(input.stageMonthCounts, kind);
      await tx.departmentKPICascaded.update({
        where: { id: input.departmentKpiId },
        data: { standardsManualStageMonths: manualCountsToJson(manual) }
      });
    }

    const existing = await tx.standardsProjectProgress.findMany({
      where: { departmentKpiId: input.departmentKpiId, fiscalYearId: input.fiscalYearId }
    });
    const existingByRef = new Map(existing.map((row) => [row.projectRef, row]));

    for (const row of input.projects) {
      const ref = row.projectRef.trim();
      if (!ref) {
        throw new Error("projectRef is required");
      }
      const prior = existingByRef.get(ref);
      if (row.delete) {
        if (prior) {
          await tx.standardsPublishedDocument.deleteMany({ where: { progressId: prior.id } });
          await tx.standardsStageEvent.deleteMany({ where: { progressId: prior.id } });
          await tx.standardsProjectProgress.delete({ where: { id: prior.id } });
        }
        continue;
      }
      const publishedAt =
        row.publishedAt != null && row.publishedAt !== ""
          ? new Date(row.publishedAt)
          : row.proceduralStage === StandardsStage.PublishedStandard
            ? defaultPublishedAtForFiscalYear(fiscalYear)
            : null;
      const data = {
        documentType: row.documentType.trim(),
        proceduralStage: row.proceduralStage,
        title: row.title?.trim() || row.titleEn?.trim() || null,
        titleEn: row.titleEn?.trim() || null,
        titleFr: row.titleFr?.trim() || null,
        technicalCommitteeId: row.technicalCommitteeId ?? lineTechnicalCommitteeId,
        sectorId: row.sectorId ?? null,
        fundingPartner: row.fundingPartner ?? null,
        studyStatus: row.studyStatus ?? null,
        publishedAt,
        enteredByUserId: input.enteredByUserId
      };
      if (prior) {
        const updated = await tx.standardsProjectProgress.update({
          where: { id: prior.id },
          data
        });
        if (prior.proceduralStage !== row.proceduralStage) {
          await tx.standardsStageEvent.create({
            data: {
              progressId: updated.id,
              fromStage: prior.proceduralStage,
              toStage: row.proceduralStage,
              changedByUserId: input.enteredByUserId,
              changedAt:
                row.proceduralStage === StandardsStage.PublishedStandard && publishedAt
                  ? publishedAt
                  : undefined
            }
          });
        }
      } else {
        const created = await tx.standardsProjectProgress.create({
          data: {
            projectRef: ref,
            fiscalYearId: input.fiscalYearId,
            departmentKpiId: input.departmentKpiId,
            ...data
          }
        });
        await tx.standardsStageEvent.create({
          data: {
            progressId: created.id,
            fromStage: null,
            toStage: row.proceduralStage,
            changedByUserId: input.enteredByUserId,
            changedAt:
              row.proceduralStage === StandardsStage.PublishedStandard && publishedAt
                ? publishedAt
                : undefined,
            note: "Initial registration"
          }
        });
      }
    }

    return syncScorecardsFromRegister(tx, {
      departmentKpiId: input.departmentKpiId,
      fiscalYearId: input.fiscalYearId,
      kind,
      measure: corp.measure,
      fiscalYear
    });
  });

  const refreshed = await loadStandardsTcLineContext(input.departmentKpiId, input.fiscalYearId);
  if (!refreshed.ok) {
    return refreshed;
  }

  return {
    ok: true as const,
    syncedScorecardIds: result.syncedScorecardIds,
    months: result.months,
    assigneeCount: refreshed.assignments.length,
    projects: refreshed.projects,
    lastUpdatedAt: refreshed.projects[0]?.updatedAt ?? null,
    lastUpdatedBy: refreshed.projects[0]?.enteredBy ?? null
  };
}

export async function buildTcLineMonthlyMatrices(
  ctx: Extract<StandardsTcLineContextResult, { ok: true }>
): Promise<{
  monthlyMatrix: StandardsMonthlyMatrixReport;
  monthlyMatrixByTechnicalCommittee: Record<string, StandardsMonthlyMatrixReport>;
  matrixSource: "manual" | "derived";
}> {
  const fiscalYear = {
    year: ctx.fiscalYear.year,
    startMonth: ctx.fiscalYear.startMonth,
    endMonth: ctx.fiscalYear.endMonth
  };
  const manual = parseManualStageMonths(ctx.departmentKpi.standardsManualStageMonths);
  if (manual) {
    const lineMatrix = buildMatrixFromManualCounts(manual, fiscalYear);
    return {
      monthlyMatrix: lineMatrix,
      monthlyMatrixByTechnicalCommittee: {},
      matrixSource: "manual"
    };
  }

  const projectIds = ctx.projects.map((project) => project.id);
  const stageEvents =
    projectIds.length > 0
      ? await prisma.standardsStageEvent.findMany({
          where: { progressId: { in: projectIds } },
          select: { toStage: true, changedAt: true, progressId: true }
        })
      : [];

  const buildFor = (subset: StandardsTcLineProject[]) =>
    buildStandardsMonthlyMatrixReport({
      fiscalYear,
      events: stageEvents,
      projects: subset,
      kinds: [ctx.corp.standardsKpiKind!],
      projectIds: new Set(subset.map((project) => project.id))
    });

  const byTc = new Map<string, StandardsTcLineProject[]>();
  for (const project of ctx.projects) {
    const key = project.technicalCommitteeId ?? "__none__";
    const bucket = byTc.get(key) ?? [];
    bucket.push(project);
    byTc.set(key, bucket);
  }

  const monthlyMatrixByTechnicalCommittee: Record<string, StandardsMonthlyMatrixReport> = {};
  for (const [tcId, subset] of byTc) {
    monthlyMatrixByTechnicalCommittee[tcId] = buildFor(subset);
  }

  return {
    monthlyMatrix: buildFor(ctx.projects),
    monthlyMatrixByTechnicalCommittee,
    matrixSource: "derived"
  };
}
