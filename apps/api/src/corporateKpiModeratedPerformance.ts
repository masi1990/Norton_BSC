import type { BalancedScorecardPerspective, Measure, Prisma } from "@prisma/client";
import { prisma } from "./prisma.js";
import { realInitiativesForCorporate } from "./kpiScope.js";
import {
  recalculateModeratedScorecardRow,
  rollupModeratedIndividualMonths
} from "./sharedKpiPerformance.js";
import {
  CORPORATE_MODERATED_PERSPECTIVE_TARGETS,
  redistributePerspectiveWeights
} from "./scorecardGrid.js";
import { assertScorecardOwnerActiveForProcessing } from "./userAccount.js";
import { writeAudit } from "./audit.js";
import { notifyScorecardStatusTransition } from "./notifications.js";

const lineTitle = (corporateTitle: string, initiativeTitle?: string | null) =>
  initiativeTitle ? `${corporateTitle} — ${initiativeTitle}` : corporateTitle;

export type CorporatePerformanceLineDto = {
  id: string | null;
  lineKey: string;
  rowType: "parent" | "child";
  corporateKpiId: string;
  initiativeId: string | null;
  no: number;
  kpiTitle: string;
  initiativeTitle: string | null;
  perspective: BalancedScorecardPerspective;
  measure: Measure;
  targetOutput: number;
  weight: number;
  rollupMonths: number[];
  standardMonths: number[];
  employeeCount: number;
  canApply: boolean;
  moderatedAt: string | null;
  moderatedBy: { id: string; name: string } | null;
  lastAppliedAt: string | null;
  lastAppliedBy: { id: string; name: string } | null;
};

export type CorporatePerformanceModerationResponse = {
  fiscalYearId: string;
  fiscalYear: number;
  lines: CorporatePerformanceLineDto[];
};

const STANDARD_MONTH_FIELDS = [
  "month1", "month2", "month3", "month4", "month5", "month6",
  "month7", "month8", "month9", "month10", "month11", "month12"
] as const;

const monthsFromRecord = (row: {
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
}): number[] =>
  STANDARD_MONTH_FIELDS.map((key) => Number(row[key] ?? 0));

const initiativeKeyFor = (initiativeId: string | null) => initiativeId ?? "";

const departmentKpiWhereForLine = (
  corporateKpiId: string,
  initiativeId: string | null
): Prisma.DepartmentKPICascadedWhereInput =>
  initiativeId
    ? { corporateKpiId, corporateKpiInitiativeId: initiativeId }
    : { corporateKpiId };

async function countEligibleScorecards(
  fiscalYearId: string,
  corporateKpiId: string,
  initiativeId: string | null
): Promise<number> {
  const rows = await prisma.individualScorecardSelfAssessment.findMany({
    where: {
      individualKpi: {
        fiscalYearId,
        isActive: true,
        departmentKpi: departmentKpiWhereForLine(corporateKpiId, initiativeId)
      },
      status: { in: ["Submitted", "Moderated", "Approved"] }
    },
    select: { id: true, individualKpi: { select: { userId: true } } }
  });
  let count = 0;
  for (const row of rows) {
    const ownerCheck = await assertScorecardOwnerActiveForProcessing(row.id);
    if (ownerCheck.ok) count += 1;
  }
  return count;
}

async function findEligibleScorecards(
  fiscalYearId: string,
  corporateKpiId: string,
  initiativeId: string | null
) {
  const rows = await prisma.individualScorecardSelfAssessment.findMany({
    where: {
      individualKpi: {
        fiscalYearId,
        isActive: true,
        departmentKpi: departmentKpiWhereForLine(corporateKpiId, initiativeId)
      },
      status: { in: ["Submitted", "Moderated", "Approved"] }
    },
    include: {
      individualKpi: {
        include: {
          departmentKpi: { include: { corporateKpi: true } }
        }
      }
    }
  });
  const eligible = [];
  for (const row of rows) {
    const ownerCheck = await assertScorecardOwnerActiveForProcessing(row.id);
    if (ownerCheck.ok) eligible.push(row);
  }
  return eligible;
}

export async function loadCorporatePerformanceModeration(
  fiscalYearId: string
): Promise<CorporatePerformanceModerationResponse> {
  const fiscalYear = await prisma.fiscalYear.findUnique({ where: { id: fiscalYearId } });
  if (!fiscalYear) {
    throw new Error("Fiscal year not found");
  }

  const allKpis = await prisma.corporateKPI.findMany({
    where: { fiscalYearId },
    include: {
      owningDepartment: true,
      initiatives: { orderBy: { sortOrder: "asc" } },
      applicableDepartments: true
    },
    orderBy: { no: "asc" }
  });

  const saved = await prisma.corporateKpiModeratedPerformance.findMany({
    where: { fiscalYearId },
    include: {
      moderatedBy: { select: { id: true, name: true } },
      lastAppliedBy: { select: { id: true, name: true } }
    }
  });
  const savedByKey = new Map(
    saved.map((row) => [`${row.corporateKpiId}:${row.initiativeKey}`, row])
  );

  const weightByKpiId = redistributePerspectiveWeights(
    allKpis.map((k) => ({ id: k.id, perspective: k.perspective, weight: k.weight })),
    CORPORATE_MODERATED_PERSPECTIVE_TARGETS
  );

  const lines: CorporatePerformanceLineDto[] = [];

  for (const corp of allKpis) {
    const weight = weightByKpiId[corp.id] ?? corp.weight;
    const displayInitiatives = realInitiativesForCorporate(corp, corp.initiatives);
    const hasInitiatives = displayInitiatives.length > 0;

    if (!hasInitiatives) {
      const rollupMonths = await rollupModeratedIndividualMonths(
        fiscalYearId,
        { corporateKpiId: corp.id },
        corp.measure
      );
      const key = `${corp.id}:`;
      const record = savedByKey.get(key);
      const employeeCount = await countEligibleScorecards(fiscalYearId, corp.id, null);
      lines.push({
        id: record?.id ?? null,
        lineKey: key,
        rowType: "parent",
        corporateKpiId: corp.id,
        initiativeId: null,
        no: corp.no,
        kpiTitle: corp.title,
        initiativeTitle: null,
        perspective: corp.perspective,
        measure: corp.measure,
        targetOutput: corp.targetOutput,
        weight,
        rollupMonths,
        standardMonths: record ? monthsFromRecord(record) : rollupMonths,
        employeeCount,
        canApply: employeeCount > 0,
        moderatedAt: record?.moderatedAt?.toISOString() ?? null,
        moderatedBy: record?.moderatedBy ?? null,
        lastAppliedAt: record?.lastAppliedAt?.toISOString() ?? null,
        lastAppliedBy: record?.lastAppliedBy ?? null
      });
      continue;
    }

    const parentKey = `${corp.id}:`;
    const parentRecord = savedByKey.get(parentKey);
    const parentRollup = await rollupModeratedIndividualMonths(
      fiscalYearId,
      { corporateKpiId: corp.id },
      corp.measure
    );
    lines.push({
      id: parentRecord?.id ?? null,
      lineKey: parentKey,
      rowType: "parent",
      corporateKpiId: corp.id,
      initiativeId: null,
      no: corp.no,
      kpiTitle: corp.title,
      initiativeTitle: null,
      perspective: corp.perspective,
      measure: corp.measure,
      targetOutput: corp.targetOutput,
      weight,
      rollupMonths: parentRollup,
      standardMonths: parentRecord ? monthsFromRecord(parentRecord) : parentRollup,
      employeeCount: 0,
      canApply: false,
      moderatedAt: parentRecord?.moderatedAt?.toISOString() ?? null,
      moderatedBy: parentRecord?.moderatedBy ?? null,
      lastAppliedAt: parentRecord?.lastAppliedAt?.toISOString() ?? null,
      lastAppliedBy: parentRecord?.lastAppliedBy ?? null
    });

    for (const initiative of displayInitiatives) {
      const initiativeWeight =
        displayInitiatives.length > 0 ? weight / displayInitiatives.length : weight;
      const rollupMonths = await rollupModeratedIndividualMonths(
        fiscalYearId,
        { corporateKpiId: corp.id, corporateKpiInitiativeId: initiative.id },
        corp.measure
      );
      const key = `${corp.id}:${initiative.id}`;
      const record = savedByKey.get(key);
      const employeeCount = await countEligibleScorecards(fiscalYearId, corp.id, initiative.id);
      lines.push({
        id: record?.id ?? null,
        lineKey: key,
        rowType: "child",
        corporateKpiId: corp.id,
        initiativeId: initiative.id,
        no: corp.no,
        kpiTitle: lineTitle(corp.title, initiative.title),
        initiativeTitle: initiative.title,
        perspective: corp.perspective,
        measure: corp.measure,
        targetOutput: initiative.targetOutput,
        weight: initiativeWeight,
        rollupMonths,
        standardMonths: record ? monthsFromRecord(record) : rollupMonths,
        employeeCount,
        canApply: employeeCount > 0,
        moderatedAt: record?.moderatedAt?.toISOString() ?? null,
        moderatedBy: record?.moderatedBy ?? null,
        lastAppliedAt: record?.lastAppliedAt?.toISOString() ?? null,
        lastAppliedBy: record?.lastAppliedBy ?? null
      });
    }
  }

  return { fiscalYearId, fiscalYear: fiscalYear.year, lines };
}

export async function saveCorporatePerformanceStandard(input: {
  fiscalYearId: string;
  corporateKpiId: string;
  initiativeId: string | null;
  months: number[];
  actorId: string;
}) {
  const initiativeKey = initiativeKeyFor(input.initiativeId);
  const data = Object.fromEntries(
    STANDARD_MONTH_FIELDS.map((key, index) => [key, Number(input.months[index] ?? 0)])
  ) as Record<(typeof STANDARD_MONTH_FIELDS)[number], number>;

  const row = await prisma.corporateKpiModeratedPerformance.upsert({
    where: {
      fiscalYearId_corporateKpiId_initiativeKey: {
        fiscalYearId: input.fiscalYearId,
        corporateKpiId: input.corporateKpiId,
        initiativeKey
      }
    },
    create: {
      fiscalYearId: input.fiscalYearId,
      corporateKpiId: input.corporateKpiId,
      initiativeKey,
      ...data,
      moderatedById: input.actorId,
      moderatedAt: new Date()
    },
    update: {
      ...data,
      moderatedById: input.actorId,
      moderatedAt: new Date()
    },
    include: {
      moderatedBy: { select: { id: true, name: true } },
      lastAppliedBy: { select: { id: true, name: true } }
    }
  });

  return row;
}

export async function applyCorporatePerformanceStandard(input: {
  fiscalYearId: string;
  corporateKpiId: string;
  initiativeId: string | null;
  actorId: string;
  source?: string;
}): Promise<{ applied: number; failed: number; errors: string[] }> {
  const initiativeKey = initiativeKeyFor(input.initiativeId);
  const standard = await prisma.corporateKpiModeratedPerformance.findUnique({
    where: {
      fiscalYearId_corporateKpiId_initiativeKey: {
        fiscalYearId: input.fiscalYearId,
        corporateKpiId: input.corporateKpiId,
        initiativeKey
      }
    }
  });
  if (!standard) {
    throw new Error("Save a corporate performance standard for this KPI line before applying.");
  }

  const months = monthsFromRecord(standard);
  const scorecards = await findEligibleScorecards(
    input.fiscalYearId,
    input.corporateKpiId,
    input.initiativeId
  );

  let applied = 0;
  let failed = 0;
  const errors: string[] = [];

  for (const before of scorecards) {
    try {
      const measure = before.individualKpi.departmentKpi.corporateKpi.measure;
      const calculated = await recalculateModeratedScorecardRow(
        before.id,
        months,
        measure,
        before.status
      );
      const updated = await prisma.individualScorecardSelfAssessment.update({
        where: { id: calculated.id },
        data: {
          moderatedById: input.actorId,
          moderatedAt: new Date()
        }
      });
      await writeAudit({
        prisma,
        actorId: input.actorId,
        action: "apply_corporate_performance_standard",
        entityType: "IndividualScorecardSelfAssessment",
        entityId: updated.id,
        before,
        after: updated,
        source: input.source ?? "/api/moderation/corporate-performance/apply"
      });
      await notifyScorecardStatusTransition(
        updated.id,
        before.status,
        calculated.status,
        input.actorId
      );
      applied += 1;
    } catch (e) {
      failed += 1;
      errors.push(e instanceof Error ? e.message : "Failed");
    }
  }

  await prisma.corporateKpiModeratedPerformance.update({
    where: { id: standard.id },
    data: {
      lastAppliedAt: new Date(),
      lastAppliedById: input.actorId
    }
  });

  return { applied, failed, errors };
}

export async function applyAllCorporatePerformanceStandards(input: {
  fiscalYearId: string;
  actorId: string;
  source?: string;
}) {
  const { lines } = await loadCorporatePerformanceModeration(input.fiscalYearId);
  const applicable = lines.filter((line) => line.canApply && line.id);
  let applied = 0;
  let failed = 0;
  const errors: string[] = [];

  for (const line of applicable) {
    const result = await applyCorporatePerformanceStandard({
      fiscalYearId: input.fiscalYearId,
      corporateKpiId: line.corporateKpiId,
      initiativeId: line.initiativeId,
      actorId: input.actorId,
      source: input.source
    });
    applied += result.applied;
    failed += result.failed;
    errors.push(...result.errors);
  }

  return { lines: applicable.length, applied, failed, errors };
}
