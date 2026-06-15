import type { Request } from "express";
import { prisma } from "./prisma.js";
import { normalizeRoleName } from "./auth.js";
import { ensureViewerScorecardForKpiLine } from "./scorecardEnsure.js";

export type KpiLineEvidenceArtifact = {
  id: string;
  scorecardId: string;
  fileName: string;
  fileUrl: string;
  mimeType: string | null;
  confidence: number;
  valid: boolean;
  complete: boolean;
  createdAt: string;
  owner: { id: string; name: string };
  canEdit: boolean;
};

export type KpiLineNarrativeEntry = {
  scorecardId: string;
  summary: string;
  correctiveAction: string;
  timeline: string;
  updatedAt: string;
  owner: { id: string; name: string };
  canEdit: boolean;
};

export type KpiLineEvidenceResponse = {
  departmentKpiId: string;
  fiscalYearId: string;
  kpiTitle: string;
  initiativeTitle: string | null;
  scorecardId: string | null;
  locked: boolean;
  narrative: {
    summary: string;
    correctiveAction: string;
    timeline: string;
  } | null;
  narratives: KpiLineNarrativeEntry[];
  artifacts: KpiLineEvidenceArtifact[];
};

export const userMayAccessKpiLine = async (
  req: Request,
  departmentKpiId: string,
  fiscalYearId: string
): Promise<boolean> => {
  if (!req.user) return false;
  const role = normalizeRoleName(req.user.role);
  if (role !== "Employee") return true;
  const assignment = await prisma.individualKPICascaded.findFirst({
    where: { userId: req.user.id, departmentKpiId, fiscalYearId, isActive: true }
  });
  return !!assignment;
};

export const loadKpiLineEvidence = async (input: {
  departmentKpiId: string;
  fiscalYearId: string;
  viewerUserId: string;
}): Promise<KpiLineEvidenceResponse> => {
  const departmentKpi = await prisma.departmentKPICascaded.findUnique({
    where: { id: input.departmentKpiId },
    include: {
      corporateKpi: true,
      initiative: true
    }
  });
  if (!departmentKpi) {
    throw new Error("KPI line not found");
  }

  await ensureViewerScorecardForKpiLine(input);

  const refreshedAssignments = await prisma.individualKPICascaded.findMany({
    where: { departmentKpiId: input.departmentKpiId, fiscalYearId: input.fiscalYearId, isActive: true },
    include: {
      user: { select: { id: true, name: true } },
      scorecards: {
        include: {
          evidenceArtifacts: { orderBy: { createdAt: "desc" } },
          evidenceNarrative: true
        }
      }
    }
  });

  const viewerAssignment = refreshedAssignments.find((row) => row.userId === input.viewerUserId);
  const viewerScorecard = viewerAssignment?.scorecards[0] ?? null;

  const artifacts: KpiLineEvidenceArtifact[] = [];
  const narratives: KpiLineNarrativeEntry[] = [];
  for (const assignment of refreshedAssignments) {
    const scorecard = assignment.scorecards[0];
    if (!scorecard) continue;
    if (scorecard.evidenceNarrative) {
      narratives.push({
        scorecardId: scorecard.id,
        summary: scorecard.evidenceNarrative.summary,
        correctiveAction: scorecard.evidenceNarrative.correctiveAction,
        timeline: scorecard.evidenceNarrative.timeline,
        updatedAt: scorecard.evidenceNarrative.updatedAt.toISOString(),
        owner: { id: assignment.user.id, name: assignment.user.name },
        canEdit: assignment.userId === input.viewerUserId
      });
    }
    for (const artifact of scorecard.evidenceArtifacts) {
      artifacts.push({
        id: artifact.id,
        scorecardId: scorecard.id,
        fileName: artifact.fileName,
        fileUrl: artifact.fileUrl,
        mimeType: artifact.mimeType,
        confidence: artifact.confidence,
        valid: artifact.valid,
        complete: artifact.complete,
        createdAt: artifact.createdAt.toISOString(),
        owner: { id: assignment.user.id, name: assignment.user.name },
        canEdit: assignment.userId === input.viewerUserId
      });
    }
  }

  artifacts.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  narratives.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  const initiativeTitle = departmentKpi.initiative?.title ?? null;
  const kpiTitle = initiativeTitle
    ? `${departmentKpi.corporateKpi.title} — ${initiativeTitle}`
    : departmentKpi.corporateKpi.title;

  return {
    departmentKpiId: input.departmentKpiId,
    fiscalYearId: input.fiscalYearId,
    kpiTitle,
    initiativeTitle,
    scorecardId: viewerScorecard?.id ?? null,
    locked: viewerScorecard?.status === "Locked",
    narrative: viewerScorecard?.evidenceNarrative
      ? {
          summary: viewerScorecard.evidenceNarrative.summary,
          correctiveAction: viewerScorecard.evidenceNarrative.correctiveAction,
          timeline: viewerScorecard.evidenceNarrative.timeline
        }
      : null,
    narratives,
    artifacts
  };
};

export const loadCorporateInitiativeEvidence = async (input: {
  corporateKpiId: string;
  /** Omit for standalone KPI lines without child initiatives: evidence is gathered across the whole KPI line. */
  initiativeId?: string | null;
  fiscalYearId: string;
  viewerUserId: string;
}): Promise<KpiLineEvidenceResponse> => {
  const corporateKpi = await prisma.corporateKPI.findUnique({
    where: { id: input.corporateKpiId },
    include: { initiatives: true }
  });
  if (!corporateKpi) {
    throw new Error("Corporate KPI not found");
  }

  const departmentKpis = await prisma.departmentKPICascaded.findMany({
    where: {
      corporateKpiId: input.corporateKpiId,
      ...(input.initiativeId ? { corporateKpiInitiativeId: input.initiativeId } : {}),
      corporateKpi: { fiscalYearId: input.fiscalYearId }
    },
    select: { id: true }
  });

  const initiative = input.initiativeId
    ? corporateKpi.initiatives.find((row) => row.id === input.initiativeId) ?? null
    : null;
  const initiativeTitle = initiative?.title ?? null;
  const kpiTitle = initiativeTitle
    ? `${corporateKpi.title} — ${initiativeTitle}`
    : corporateKpi.title;

  const artifacts: KpiLineEvidenceArtifact[] = [];
  const narratives: KpiLineNarrativeEntry[] = [];
  let viewerScorecardId: string | null = null;
  let viewerDepartmentKpiId = "";
  let locked = false;
  let narrative: KpiLineEvidenceResponse["narrative"] = null;

  for (const departmentKpi of departmentKpis) {
    const bundle = await loadKpiLineEvidence({
      departmentKpiId: departmentKpi.id,
      fiscalYearId: input.fiscalYearId,
      viewerUserId: input.viewerUserId
    });
    if (!viewerScorecardId && bundle.scorecardId) {
      viewerScorecardId = bundle.scorecardId;
      viewerDepartmentKpiId = departmentKpi.id;
      locked = bundle.locked;
      narrative = bundle.narrative;
    }
    artifacts.push(...bundle.artifacts);
    narratives.push(...bundle.narratives);
  }

  artifacts.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  narratives.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return {
    departmentKpiId: viewerDepartmentKpiId || departmentKpis[0]?.id || "",
    fiscalYearId: input.fiscalYearId,
    kpiTitle,
    initiativeTitle,
    scorecardId: viewerScorecardId,
    locked,
    narrative,
    narratives,
    artifacts
  };
};

export const resolveDepartmentKpiId = async (input: {
  corporateKpiId: string;
  initiativeId: string;
  departmentId: string;
  fiscalYearId: string;
}): Promise<string | null> => {
  const row = await prisma.departmentKPICascaded.findFirst({
    where: {
      corporateKpiId: input.corporateKpiId,
      departmentId: input.departmentId,
      corporateKpiInitiativeId: input.initiativeId,
      corporateKpi: { fiscalYearId: input.fiscalYearId }
    },
    select: { id: true }
  });
  return row?.id ?? null;
};

export const assertEvidenceOwner = async (artifactId: string, userId: string) => {
  const artifact = await prisma.evidenceArtifact.findUnique({
    where: { id: artifactId },
    include: {
      scorecard: {
        include: { individualKpi: true }
      }
    }
  });
  if (!artifact) {
    return { ok: false as const, status: 404, error: "Evidence not found" };
  }
  if (artifact.scorecard.individualKpi.userId !== userId) {
    return { ok: false as const, status: 403, error: "You can only edit your own evidence" };
  }
  if (artifact.scorecard.status === "Locked") {
    return { ok: false as const, status: 409, error: "Locked scorecards cannot be edited" };
  }
  return { ok: true as const, artifact, scorecard: artifact.scorecard };
};
