import type { IndividualScorecardSelfAssessment, KpiApplicabilityScope } from "#prisma";
import { prisma } from "./prisma.js";
import { syncIndividualTargetsFromCorporateKpi } from "./corporateTargetCascade.js";

const SCORECARD_MONTH_FIELDS = [
  "month1",
  "month2",
  "month3",
  "month4",
  "month5",
  "month6",
  "month7",
  "month8",
  "month9",
  "month10",
  "month11",
  "month12"
] as const satisfies ReadonlyArray<keyof IndividualScorecardSelfAssessment>;

const scorecardHasNonZeroMonths = (scorecard: IndividualScorecardSelfAssessment): boolean =>
  SCORECARD_MONTH_FIELDS.some((field) => Number(scorecard[field] ?? 0) !== 0);

export type CorporateKpiForScope = {
  id: string;
  applicabilityScope: KpiApplicabilityScope;
  applicableDepartments: { departmentId: string }[];
};

export async function listDepartmentIdsForAll(): Promise<string[]> {
  const rows = await prisma.department.findMany({ select: { id: true } });
  return rows.map((r) => r.id);
}

export function isLineInitiativeTitle(
  corporate: { title: string; specificObjective: string | null },
  initiativeTitle: string
) {
  return initiativeTitle === corporate.specificObjective || initiativeTitle === corporate.title;
}

/** Real child initiatives only — empty when the KPI is a standalone line (placeholder initiative). */
export function realInitiativesForCorporate<
  T extends { title: string }
>(corporate: { title: string; specificObjective: string | null }, initiatives: T[]): T[] {
  const real = initiatives.filter((row) => !isLineInitiativeTitle(corporate, row.title));
  return real.length > 0 ? real : [];
}

/** Removes duplicate auto-created line initiatives left by concurrent cascade calls. */
async function dedupeStandaloneLineInitiatives(
  corporate: { id: string; title: string; specificObjective: string },
  initiatives: Array<{ id: string; title: string }>
) {
  const lineRows = initiatives.filter((row) => isLineInitiativeTitle(corporate, row.title));
  if (lineRows.length <= 1) return;
  for (const dup of lineRows.slice(1)) {
    await deleteInitiativeCascadeRecords(dup.id);
    await prisma.corporateKpiInitiative.delete({ where: { id: dup.id } });
  }
}

/** Serial cleanup for standalone KPI lines — call once before parallel user cascades. */
export async function dedupeCorporateKpiLineInitiatives(corporateKpiId: string): Promise<void> {
  const corporate = await prisma.corporateKPI.findUnique({
    where: { id: corporateKpiId },
    include: { initiatives: { orderBy: { sortOrder: "asc" } } }
  });
  if (!corporate) return;
  await dedupeStandaloneLineInitiatives(corporate, corporate.initiatives);
}

/**
 * KPI lines without child initiatives still need one initiative row for department/individual
 * cascades (schema requires corporateKpiInitiativeId on DepartmentKPICascaded).
 */
export async function ensureLineInitiativeForCorporateKpi(corporateKpiId: string) {
  const corporate = await prisma.corporateKPI.findUnique({
    where: { id: corporateKpiId },
    include: { initiatives: { orderBy: { sortOrder: "asc" } } }
  });
  if (!corporate) {
    return null;
  }
  if (corporate.initiatives.length > 0) {
    return corporate.initiatives[0];
  }

  const created = await prisma.corporateKpiInitiative.create({
    data: {
      corporateKpiId: corporate.id,
      title: corporate.specificObjective || corporate.title,
      targetOutput: corporate.targetOutput,
      departmentId: corporate.owningDepartmentId ?? null,
      sortOrder: Math.max(1, Math.round(Number(corporate.weight || 0))) || 1
    }
  });

  const parentResponsible = await prisma.corporateKpiResponsibleUser.findMany({
    where: { corporateKpiId: corporate.id },
    select: { userId: true }
  });
  if (parentResponsible.length > 0) {
    await prisma.corporateKpiInitiativeResponsibleUser.createMany({
      data: parentResponsible.map((row) => ({
        corporateKpiInitiativeId: created.id,
        userId: row.userId
      })),
      skipDuplicates: true
    });
  }

  await materializeDepartmentKpiCascades(corporate.id);
  return created;
}

/**
 * Resolves which department IDs should get cascaded DepartmentKPICascaded rows
 * for a corporate KPI with the given scope.
 */
export function resolveDepartmentsForCascade(
  scope: KpiApplicabilityScope,
  applicableDepartmentIds: string[],
  allDepartmentIds: string[]
): string[] {
  if (scope === "AllDepartments" || scope === "OrganizationWide") {
    return [...allDepartmentIds];
  }
  return applicableDepartmentIds.filter((id) => allDepartmentIds.includes(id));
}

export function corporateKpiAppliesToDepartment(
  kpi: CorporateKpiForScope,
  departmentId: string,
  allDepartmentIds: string[]
): boolean {
  if (kpi.applicabilityScope === "AllDepartments" || kpi.applicabilityScope === "OrganizationWide") {
    return allDepartmentIds.includes(departmentId);
  }
  return kpi.applicableDepartments.some((a) => a.departmentId === departmentId);
}

/**
 * Creates or updates `DepartmentKPICascaded` rows for every department in the KPI's scope
 * (same rules as the expand-departments API). Returns how many department rows were touched.
 */
export async function materializeDepartmentKpiCascades(corporateKpiId: string): Promise<number> {
  const corporate = await prisma.corporateKPI.findUnique({
    where: { id: corporateKpiId },
    include: { applicableDepartments: true, initiatives: { orderBy: { sortOrder: "asc" } } }
  });
  if (!corporate) {
    return 0;
  }
  const allDeptIds = await listDepartmentIdsForAll();
  const deptIds = resolveDepartmentsForCascade(
    corporate.applicabilityScope,
    corporate.applicableDepartments.map((a) => a.departmentId),
    allDeptIds
  );
  if (corporate.initiatives.length === 0) {
    return 0;
  }
  const lineInitiatives = corporate.initiatives;
  const initiativeIds = lineInitiatives.map((x) => x.id);
  let touched = 0;

  for (const departmentId of deptIds) {
    for (const initiative of lineInitiatives) {
      // Per-initiative target lives on the initiative itself. The corporate KPI's
      // targetOutput is the rolled-up sum across initiatives, so don't use it here.
      const initiativeTarget = Number(initiative.targetOutput ?? 0);
      await prisma.departmentKPICascaded.upsert({
        where: {
          corporateKpiId_departmentId_corporateKpiInitiativeId: {
            corporateKpiId,
            departmentId,
            corporateKpiInitiativeId: initiative.id
          }
        },
        create: {
          corporateKpiId,
          departmentId,
          corporateKpiInitiativeId: initiative.id,
          targetOutput: initiativeTarget,
          weight: corporate.weight
        },
        update: { targetOutput: initiativeTarget, weight: corporate.weight }
      });
      touched += 1;
    }
  }

  // Remove rows that are out-of-scope after applicability/initiative changes.
  const orphanConditions = [
    ...(deptIds.length > 0 ? [{ departmentId: { notIn: deptIds } }] : []),
    ...(initiativeIds.length > 0 ? [{ corporateKpiInitiativeId: { notIn: initiativeIds } }] : [])
  ];
  if (orphanConditions.length > 0) {
    const orphanedDepartmentKpis = await prisma.departmentKPICascaded.findMany({
      where: { corporateKpiId, OR: orphanConditions },
      select: { id: true }
    });
    if (orphanedDepartmentKpis.length > 0) {
      await deleteDepartmentKpiCascadeRecords(orphanedDepartmentKpis.map((row) => row.id));
    }
  }

  await syncIndividualTargetsFromCorporateKpi(corporateKpiId);

  return touched;
}

async function deleteDepartmentKpiCascadeRecords(departmentKpiIds: string[]): Promise<void> {
  if (departmentKpiIds.length === 0) return;

  const individualKpis = await prisma.individualKPICascaded.findMany({
    where: { departmentKpiId: { in: departmentKpiIds } },
    select: { id: true }
  });
  const individualKpiIds = individualKpis.map((row) => row.id);

  if (individualKpiIds.length > 0) {
    // Scorecards reference individual KPI rows with ON DELETE RESTRICT — remove them first.
    await prisma.individualScorecardSelfAssessment.deleteMany({
      where: { individualKpiId: { in: individualKpiIds } }
    });
    await prisma.individualKPICascaded.deleteMany({
      where: { id: { in: individualKpiIds } }
    });
  }
  await prisma.departmentKPICascaded.deleteMany({
    where: { id: { in: departmentKpiIds } }
  });
}

/** True when any staff scorecard linked to this corporate KPI has a non-zero monthly value. */
export async function corporateKpiHasRecordedPerformance(corporateKpiId: string): Promise<boolean> {
  const departmentKpis = await prisma.departmentKPICascaded.findMany({
    where: { corporateKpiId },
    include: {
      individualKpis: {
        include: { scorecards: true }
      }
    }
  });

  for (const departmentKpi of departmentKpis) {
    for (const individualKpi of departmentKpi.individualKpis) {
      for (const scorecard of individualKpi.scorecards) {
        if (scorecardHasNonZeroMonths(scorecard)) {
          return true;
        }
      }
    }
  }
  return false;
}

/** Removes cascaded department/individual/scorecard rows so a corporate KPI can be deleted. */
export async function deleteCorporateKpiCascadeRecords(corporateKpiId: string): Promise<void> {
  const departmentKpis = await prisma.departmentKPICascaded.findMany({
    where: { corporateKpiId },
    select: { id: true }
  });
  await deleteDepartmentKpiCascadeRecords(departmentKpis.map((row) => row.id));
}

/** Removes cascaded rows tied to one initiative before the initiative row is deleted. */
export async function deleteInitiativeCascadeRecords(initiativeId: string): Promise<void> {
  const departmentKpis = await prisma.departmentKPICascaded.findMany({
    where: { corporateKpiInitiativeId: initiativeId },
    select: { id: true }
  });
  await deleteDepartmentKpiCascadeRecords(departmentKpis.map((row) => row.id));
}
