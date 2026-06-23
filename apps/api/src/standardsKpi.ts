import { KpiAggregationMode, StandardsKpiKind } from "#prisma";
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
  await prisma.individualKPICascaded.updateMany({
    where: {
      departmentKpiId: input.departmentKpiId,
      fiscalYearId: input.fiscalYearId,
      isActive: true,
      isProcessOwner: true,
      id: { not: input.assignmentId }
    },
    data: { isProcessOwner: false }
  });
  await prisma.individualKPICascaded.update({
    where: { id: input.assignmentId },
    data: { isProcessOwner: true }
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
  return { ok: true };
}

/** Resolve the TC for a standards department KPI line (initiative TC takes precedence). */
export function resolveStandardsLineTechnicalCommitteeId(input: {
  initiativeTechnicalCommitteeId?: string | null;
  corporateTechnicalCommitteeId?: string | null;
}): string | null {
  return input.initiativeTechnicalCommitteeId ?? input.corporateTechnicalCommitteeId ?? null;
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
