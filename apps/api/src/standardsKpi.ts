import { KpiAggregationMode, StandardsKpiKind } from "#prisma";
import { withLockedLineAssignments } from "./kpiResponsibility.js";
import { prisma } from "./prisma.js";

export async function tcManagerUserIdForCommittee(
  technicalCommitteeId: string | null | undefined
): Promise<string | null> {
  if (!technicalCommitteeId) return null;
  const tc = await prisma.technicalCommittee.findUnique({
    where: { id: technicalCommitteeId },
    select: { tcManagerUserId: true }
  });
  return tc?.tcManagerUserId ?? null;
}

/** Initiative owners for standards KPIs always include the TC manager configured in Setup. */
export async function enrichInitiativeResponsibleUserIds(
  initiativeId: string,
  userIds: string[]
): Promise<string[]> {
  const initiative = await prisma.corporateKpiInitiative.findUnique({
    where: { id: initiativeId },
    select: {
      technicalCommitteeId: true,
      corporateKpi: { select: { isStandardsKpi: true } },
      technicalCommittee: { select: { tcManagerUserId: true } }
    }
  });
  if (!initiative?.corporateKpi.isStandardsKpi || !initiative.technicalCommitteeId) {
    return userIds;
  }
  const managerId =
    initiative.technicalCommittee?.tcManagerUserId ??
    (await tcManagerUserIdForCommittee(initiative.technicalCommitteeId));
  if (!managerId) return userIds;
  return [...new Set([managerId, ...userIds])];
}

type StandardsLineTcSource = {
  technicalCommitteeId?: string | null;
  technicalCommittee?: { tcManagerUserId?: string | null } | null;
};

/** TC manager for a standards line (initiative TC wins over corporate TC). */
export function resolveStandardsLineTcManagerUserId(
  corp: StandardsLineTcSource,
  initiative?: StandardsLineTcSource | null
): string | null {
  const tc = initiative?.technicalCommittee ?? corp.technicalCommittee;
  return tc?.tcManagerUserId ?? null;
}

export function resolveStandardsLineTechnicalCommitteeId(input: {
  initiativeTechnicalCommitteeId?: string | null;
  corporateTechnicalCommitteeId?: string | null;
}): string | null {
  return input.initiativeTechnicalCommitteeId ?? input.corporateTechnicalCommitteeId ?? null;
}

/** Ensure TC managers are designated process owner on their standards SharedOutcome lines. */
export async function ensureStandardsProcessOwnerForUserAssignments(
  userId: string,
  fiscalYearId: string
): Promise<void> {
  const assignments = await prisma.individualKPICascaded.findMany({
    where: {
      userId,
      fiscalYearId,
      isActive: true,
      departmentKpi: {
        corporateKpi: {
          isStandardsKpi: true,
          aggregationMode: KpiAggregationMode.SharedOutcome
        }
      }
    },
    select: {
      id: true,
      departmentKpiId: true,
      userId: true,
      departmentKpi: {
        select: {
          initiative: {
            select: {
              technicalCommitteeId: true,
              technicalCommittee: { select: { tcManagerUserId: true } }
            }
          },
          corporateKpi: {
            select: {
              isStandardsKpi: true,
              aggregationMode: true,
              technicalCommitteeId: true,
              technicalCommittee: { select: { tcManagerUserId: true } }
            }
          }
        }
      }
    }
  });

  for (const assignment of assignments) {
    const corp = assignment.departmentKpi.corporateKpi;
    const initiative = assignment.departmentKpi.initiative;
    const technicalCommitteeId = resolveStandardsLineTechnicalCommitteeId({
      initiativeTechnicalCommitteeId: initiative?.technicalCommitteeId,
      corporateTechnicalCommitteeId: corp.technicalCommitteeId
    });
    await designateStandardsProcessOwnerForAssignment({
      departmentKpiId: assignment.departmentKpiId,
      fiscalYearId,
      assignmentId: assignment.id,
      userId: assignment.userId,
      technicalCommitteeId,
      isStandardsKpi: corp.isStandardsKpi,
      aggregationMode: corp.aggregationMode
    });
  }
}

export async function designateStandardsProcessOwnerForAssignment(input: {
  departmentKpiId: string;
  fiscalYearId: string;
  assignmentId: string;
  userId: string;
  technicalCommitteeId: string | null | undefined;
  isStandardsKpi: boolean;
  aggregationMode: KpiAggregationMode;
}): Promise<void> {
  if (!input.isStandardsKpi || input.aggregationMode !== KpiAggregationMode.SharedOutcome) {
    return;
  }
  const managerId = await tcManagerUserIdForCommittee(input.technicalCommitteeId);
  if (!managerId || managerId !== input.userId) {
    return;
  }
  // Two-step update inside a row lock — see syncProcessOwnerForDepartmentLine.
  await withLockedLineAssignments(input.departmentKpiId, input.fiscalYearId, async (tx) => {
    await tx.$executeRaw`
      UPDATE "IndividualKPICascaded"
      SET "isProcessOwner" = false
      WHERE "departmentKpiId" = ${input.departmentKpiId}
        AND "fiscalYearId" = ${input.fiscalYearId}
        AND "isActive" = true
    `;
    await tx.$executeRaw`
      UPDATE "IndividualKPICascaded"
      SET "isProcessOwner" = true
      WHERE "id" = ${input.assignmentId}
    `;
  });
}

export async function validateTechnicalCommitteeManager(
  tcManagerUserId: string | null | undefined
): Promise<{ ok: true } | { ok: false; error: string }> {
  if (tcManagerUserId == null || tcManagerUserId === "") {
    return { ok: true };
  }
  const manager = await prisma.user.findUnique({ where: { id: tcManagerUserId } });
  if (!manager) {
    return { ok: false, error: "TC manager not found" };
  }
  return { ok: true };
}

export async function validateStandardsKpiConfig(input: {
  isStandardsKpi?: boolean;
  standardsKpiKind?: StandardsKpiKind | null;
  technicalCommitteeId?: string | null;
  parentCorporateKpiId?: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!input.isStandardsKpi) {
    return { ok: true };
  }
  if (!input.standardsKpiKind) {
    return { ok: false, error: "standardsKpiKind is required when isStandardsKpi is true" };
  }
  if (input.technicalCommitteeId) {
    const tc = await prisma.technicalCommittee.findUnique({
      where: { id: input.technicalCommitteeId }
    });
    if (!tc) {
      return { ok: false, error: "Technical committee not found" };
    }
  }
  if (input.parentCorporateKpiId) {
    const parent = await prisma.corporateKPI.findUnique({
      where: { id: input.parentCorporateKpiId }
    });
    if (!parent) {
      return { ok: false, error: "Parent corporate KPI not found" };
    }
  }
  return { ok: true };
}

export async function validateStandardsInitiativeConfig(input: {
  corporateKpiId: string;
  technicalCommitteeId?: string | null;
  excludeInitiativeId?: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const corporate = await prisma.corporateKPI.findUnique({
    where: { id: input.corporateKpiId },
    select: { isStandardsKpi: true, standardsKpiKind: true }
  });
  if (!corporate?.isStandardsKpi) {
    return { ok: true };
  }
  if (!input.technicalCommitteeId) {
    return {
      ok: false,
      error: "technicalCommitteeId is required on initiatives for standards development KPIs"
    };
  }
  const tc = await prisma.technicalCommittee.findUnique({
    where: { id: input.technicalCommitteeId }
  });
  if (!tc) {
    return { ok: false, error: "Technical committee not found" };
  }
  const duplicate = await prisma.corporateKpiInitiative.findFirst({
    where: {
      corporateKpiId: input.corporateKpiId,
      technicalCommitteeId: input.technicalCommitteeId,
      ...(input.excludeInitiativeId ? { id: { not: input.excludeInitiativeId } } : {})
    },
    select: { title: true }
  });
  if (duplicate) {
    return {
      ok: false,
      error: `Technical committee ${tc.code} is already linked to initiative "${duplicate.title}".`
    };
  }
  return { ok: true };
}

/** Published (stage 7) counts belong on SectorDeliverables; pipeline stages 0–6 on PipelineStatus. */
export function standardsStageAllowedForKind(
  kind: StandardsKpiKind,
  stage: string
): boolean {
  if (kind === StandardsKpiKind.SectorDeliverables) {
    return stage === "PublishedStandard";
  }
  return stage !== "PublishedStandard";
}
