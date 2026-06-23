import { StandardsKpiKind } from "@prisma/client";
import { prisma } from "./prisma.js";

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
  if (input.standardsKpiKind === StandardsKpiKind.PipelineStatus && !input.technicalCommitteeId) {
    return {
      ok: false,
      error: "technicalCommitteeId is required for pipeline (i(b)) standards KPIs"
    };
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
