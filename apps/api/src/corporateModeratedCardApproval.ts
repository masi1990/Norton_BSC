import type { CorporateModeratedCardStatus, Prisma } from "@prisma/client";
import { prisma } from "./prisma.js";
import { normalizeRoleName } from "./auth.js";
import {
  loadCorporateModeratedScorecardGrid,
  type CorporateModeratedScorecardResponse
} from "./scorecardGrid.js";

export type CorporateModeratedCardSnapshot = CorporateModeratedScorecardResponse & {
  capturedAt: string;
  fiscalYear: number;
};

export type CorporateModeratedCardApprovalDto = {
  id: string;
  fiscalYearId: string;
  status: CorporateModeratedCardStatus;
  managerApprovedAt: string | null;
  managerApprovedBy: { id: string; name: string } | null;
  ceoApprovedAt: string | null;
  ceoApprovedBy: { id: string; name: string } | null;
  fiscalYear: { id: string; year: number };
  canManagerApprove: boolean;
  canCeoApprove: boolean;
  snapshot: CorporateModeratedCardSnapshot | null;
};

const approvalInclude = {
  fiscalYear: true,
  managerApprovedBy: { select: { id: true, name: true } },
  ceoApprovedBy: { select: { id: true, name: true } }
} satisfies Prisma.CorporateModeratedCardApprovalInclude;

export type CorporateModeratedCardApprovalRow = Prisma.CorporateModeratedCardApprovalGetPayload<{
  include: typeof approvalInclude;
}>;

const isManagerRole = (role: string) => {
  const normalized = normalizeRoleName(role);
  return normalized === "Manager" || normalized === "SystemAdmin";
};

const isCeoRole = (role: string) => {
  const normalized = normalizeRoleName(role);
  return normalized === "CEO" || normalized === "SystemAdmin";
};

const parseSnapshot = (json: string | null | undefined): CorporateModeratedCardSnapshot | null => {
  if (!json) return null;
  try {
    return JSON.parse(json) as CorporateModeratedCardSnapshot;
  } catch {
    return null;
  }
};

const buildSnapshot = async (fiscalYearId: string): Promise<CorporateModeratedCardSnapshot> => {
  const fiscalYear = await prisma.fiscalYear.findUnique({ where: { id: fiscalYearId } });
  if (!fiscalYear) {
    throw new Error("Fiscal year not found");
  }
  const grid = await loadCorporateModeratedScorecardGrid(fiscalYearId, { varianceView: "cumulative" });
  return {
    ...grid,
    fiscalYear: fiscalYear.year,
    capturedAt: new Date().toISOString()
  };
};

export const serializeCorporateModeratedCardApproval = (
  row: CorporateModeratedCardApprovalRow,
  viewer: { id: string; role: string }
): CorporateModeratedCardApprovalDto => {
  const viewerRole = normalizeRoleName(viewer.role);
  return {
    id: row.id,
    fiscalYearId: row.fiscalYearId,
    status: row.status,
    managerApprovedAt: row.managerApprovedAt?.toISOString() ?? null,
    managerApprovedBy: row.managerApprovedBy,
    ceoApprovedAt: row.ceoApprovedAt?.toISOString() ?? null,
    ceoApprovedBy: row.ceoApprovedBy,
    fiscalYear: { id: row.fiscalYear.id, year: row.fiscalYear.year },
    canManagerApprove: isManagerRole(viewerRole) && row.status === "PendingManager",
    canCeoApprove: isCeoRole(viewerRole) && row.status === "ManagerApproved",
    snapshot: parseSnapshot(row.snapshotJson)
  };
};

export const ensureCorporateModeratedCardApproval = async (
  fiscalYearId: string
): Promise<CorporateModeratedCardApprovalRow> => {
  const existing = await prisma.corporateModeratedCardApproval.findUnique({
    where: { fiscalYearId },
    include: approvalInclude
  });
  if (existing) return existing;

  return prisma.corporateModeratedCardApproval.create({
    data: { fiscalYearId },
    include: approvalInclude
  });
};

export const loadCorporateModeratedCardApproval = async (
  fiscalYearId: string
): Promise<CorporateModeratedCardApprovalRow | null> =>
  prisma.corporateModeratedCardApproval.findUnique({
    where: { fiscalYearId },
    include: approvalInclude
  });

export const loadCorporateModeratedCardApprovalById = async (
  id: string
): Promise<CorporateModeratedCardApprovalRow | null> =>
  prisma.corporateModeratedCardApproval.findUnique({
    where: { id },
    include: approvalInclude
  });

export const listCorporateModeratedCardApprovalsForReview = async (
  fiscalYearId: string
): Promise<CorporateModeratedCardApprovalRow[]> => {
  const row = await ensureCorporateModeratedCardApproval(fiscalYearId);
  return [row];
};

export const approveCorporateModeratedCard = async (
  id: string,
  approver: { id: string; role: string }
): Promise<
  | { row: CorporateModeratedCardApprovalRow }
  | { error: "not_found" | "invalid_status" }
> => {
  const existing = await loadCorporateModeratedCardApprovalById(id);
  if (!existing) return { error: "not_found" };

  const role = normalizeRoleName(approver.role);
  const isManager = isManagerRole(role);
  const isCeo = isCeoRole(role);
  const approvedAt = new Date();
  const snapshot = await buildSnapshot(existing.fiscalYearId);

  if (existing.status === "PendingManager" && isManager) {
    const row = await prisma.corporateModeratedCardApproval.update({
      where: { id: existing.id },
      data: {
        status: "ManagerApproved",
        managerApprovedAt: approvedAt,
        managerApprovedById: approver.id,
        snapshotJson: JSON.stringify(snapshot)
      },
      include: approvalInclude
    });
    return { row };
  }

  if (existing.status === "ManagerApproved" && isCeo) {
    const row = await prisma.corporateModeratedCardApproval.update({
      where: { id: existing.id },
      data: {
        status: "CeoApproved",
        ceoApprovedAt: approvedAt,
        ceoApprovedById: approver.id,
        snapshotJson: JSON.stringify(snapshot)
      },
      include: approvalInclude
    });
    return { row };
  }

  return { error: "invalid_status" };
};

export const loadAdoptedCorporateModeratedCard = async (
  fiscalYearId: string
): Promise<{
  adopted: boolean;
  approval: CorporateModeratedCardApprovalRow | null;
  snapshot: CorporateModeratedCardSnapshot | null;
}> => {
  const approval = await loadCorporateModeratedCardApproval(fiscalYearId);
  if (!approval || approval.status !== "CeoApproved") {
    return { adopted: false, approval, snapshot: null };
  }
  return {
    adopted: true,
    approval,
    snapshot: parseSnapshot(approval.snapshotJson)
  };
};
