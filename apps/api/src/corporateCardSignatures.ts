import type { IndividualCardSignatureStatus, Prisma, ScorecardSignatureScope } from "#prisma";
import { prisma } from "./prisma.js";
import { normalizeRoleName } from "./auth.js";
import { isUserActiveForProcessing } from "./userAccount.js";
import {
  clearAmendmentCycleFields,
  isSignableCardStatus
} from "./individualCardSignatures.js";
import { reviewPhaseFromSignatureScope, signatureScopeLabel } from "./signatureScope.js";

export type CorporateCardSignatureDto = {
  id: string;
  fiscalYearId: string;
  signatureScope: ScorecardSignatureScope;
  signatureScopeLabel: string;
  reviewPhase: "MidYear" | "YearEnd" | null;
  signedByUserId: string | null;
  status: IndividualCardSignatureStatus;
  employeeSignedAt: string | null;
  employeeSignedName: string | null;
  signatureData: string | null;
  managerApprovedAt: string | null;
  managerApprovedBy: { id: string; name: string } | null;
  ceoApprovedAt: string | null;
  ceoApprovedBy: { id: string; name: string } | null;
  amendmentComments: string | null;
  amendmentRequestedAt: string | null;
  amendmentRequestedBy: { id: string; name: string } | null;
  amendmentReturnStatus: IndividualCardSignatureStatus | null;
  amendmentAddressedAt: string | null;
  signedByUser?: { id: string; name: string; email: string } | null;
  fiscalYear?: { id: string; year: number };
  canSign: boolean;
  canResubmit: boolean;
  canManagerApprove: boolean;
  canCeoApprove: boolean;
  canReturnForAmendments: boolean;
  canCloseAndApprove: boolean;
  preparerIsActive: boolean;
  processingFrozen: boolean;
};

export const corporateCardSignatureInclude = {
  signedByUser: {
    select: {
      id: true,
      email: true,
      name: true,
      isActive: true,
      role: true
    }
  },
  fiscalYear: true,
  managerApprovedBy: { select: { id: true, name: true } },
  ceoApprovedBy: { select: { id: true, name: true } },
  amendmentRequestedBy: { select: { id: true, name: true } }
} satisfies Prisma.CorporateCardSignatureInclude;

export type CorporateCardSignatureWithRelations = Prisma.CorporateCardSignatureGetPayload<{
  include: typeof corporateCardSignatureInclude;
}>;

const isManagerRole = (role: string) => {
  const normalized = normalizeRoleName(role);
  return normalized === "Manager" || normalized === "SystemAdmin";
};

const isCeoRole = (role: string) => {
  const normalized = normalizeRoleName(role);
  return normalized === "CEO" || normalized === "SystemAdmin";
};

const isManagerPlusRole = (role: string) => isManagerRole(role) || isCeoRole(role);

export const serializeCorporateCardSignature = (
  row: CorporateCardSignatureWithRelations,
  viewer: { id: string; role: string }
): CorporateCardSignatureDto => {
  const viewerRole = normalizeRoleName(viewer.role);
  const isSelf = row.signedByUserId === viewer.id;
  const amendmentsAddressed = row.amendmentAddressedAt != null;
  const preparerActive = row.signedByUser?.isActive !== false;
  const viewerIsManagerPlus = isManagerPlusRole(viewerRole);
  const canActAsPreparer =
    viewerIsManagerPlus &&
    preparerActive &&
    (!row.signedByUserId || isSelf) &&
    (row.status === "PendingEmployee" || row.status === "ReturnedForAmendments" || !row.signedByUserId);

  return {
    id: row.id,
    fiscalYearId: row.fiscalYearId,
    signatureScope: row.signatureScope,
    signatureScopeLabel: signatureScopeLabel(row.signatureScope),
    reviewPhase: reviewPhaseFromSignatureScope(row.signatureScope),
    signedByUserId: row.signedByUserId,
    status: row.status,
    employeeSignedAt: row.employeeSignedAt?.toISOString() ?? null,
    employeeSignedName: row.employeeSignedName,
    signatureData: row.signatureData,
    managerApprovedAt: row.managerApprovedAt?.toISOString() ?? null,
    managerApprovedBy: row.managerApprovedBy,
    ceoApprovedAt: row.ceoApprovedAt?.toISOString() ?? null,
    ceoApprovedBy: row.ceoApprovedBy,
    amendmentComments: row.amendmentComments,
    amendmentRequestedAt: row.amendmentRequestedAt?.toISOString() ?? null,
    amendmentRequestedBy: row.amendmentRequestedBy,
    amendmentReturnStatus: row.amendmentReturnStatus,
    amendmentAddressedAt: row.amendmentAddressedAt?.toISOString() ?? null,
    signedByUser: row.signedByUser
      ? { id: row.signedByUser.id, name: row.signedByUser.name, email: row.signedByUser.email }
      : null,
    fiscalYear: { id: row.fiscalYear.id, year: row.fiscalYear.year },
    canSign: canActAsPreparer && isSignableCardStatus(row.status),
    canResubmit:
      isSelf &&
      preparerActive &&
      viewerIsManagerPlus &&
      !isSignableCardStatus(row.status),
    canManagerApprove:
      preparerActive &&
      isManagerRole(viewerRole) &&
      row.status === "EmployeeSigned" &&
      !amendmentsAddressed &&
      row.signedByUserId !== viewer.id,
    canCeoApprove:
      preparerActive &&
      isCeoRole(viewerRole) &&
      row.status === "ManagerApproved" &&
      !amendmentsAddressed &&
      row.signedByUserId !== viewer.id,
    canReturnForAmendments:
      preparerActive &&
      row.signedByUserId !== viewer.id &&
      ((isManagerRole(viewerRole) && row.status === "EmployeeSigned") ||
        (isCeoRole(viewerRole) && row.status === "ManagerApproved")) &&
      !amendmentsAddressed,
    canCloseAndApprove:
      preparerActive &&
      row.signedByUserId !== viewer.id &&
      ((isManagerRole(viewerRole) && row.status === "EmployeeSigned" && amendmentsAddressed) ||
        (isCeoRole(viewerRole) && row.status === "ManagerApproved" && amendmentsAddressed)),
    preparerIsActive: preparerActive,
    processingFrozen: !preparerActive
  };
};

export const loadCorporateCardSignature = async (
  fiscalYearId: string,
  signatureScope: ScorecardSignatureScope = "YearEndModerated"
): Promise<CorporateCardSignatureWithRelations | null> =>
  prisma.corporateCardSignature.findUnique({
    where: { fiscalYearId_signatureScope: { fiscalYearId, signatureScope } },
    include: corporateCardSignatureInclude
  });

export const loadCorporateCardSignatureById = async (
  id: string
): Promise<CorporateCardSignatureWithRelations | null> =>
  prisma.corporateCardSignature.findUnique({
    where: { id },
    include: corporateCardSignatureInclude
  });

export const resetCorporateCardSignatureForResubmit = async (
  fiscalYearId: string,
  requesterId: string,
  signatureScope: ScorecardSignatureScope = "YearEndModerated"
): Promise<CorporateCardSignatureWithRelations | null> => {
  const existing = await loadCorporateCardSignature(fiscalYearId, signatureScope);
  if (!existing || existing.status === "PendingEmployee") {
    return existing;
  }
  if (existing.signedByUserId !== requesterId) {
    return existing;
  }

  return prisma.corporateCardSignature.update({
    where: { id: existing.id },
    data: {
      status: "PendingEmployee",
      employeeSignedAt: null,
      employeeSignedName: null,
      signatureData: null,
      managerApprovedAt: null,
      managerApprovedById: null,
      ceoApprovedAt: null,
      ceoApprovedById: null,
      amendmentComments: null,
      amendmentRequestedAt: null,
      amendmentRequestedById: null,
      amendmentReturnStatus: null,
      amendmentAddressedAt: null
    },
    include: corporateCardSignatureInclude
  });
};

export const returnCorporateCardForAmendments = async (
  signatureId: string,
  requesterId: string,
  comments: string
): Promise<
  | { row: CorporateCardSignatureWithRelations }
  | {
      error:
        | "not_found"
        | "forbidden"
        | "self_review"
        | "already_addressed"
        | "invalid_status"
        | "inactive_preparer";
    }
> => {
  const existing = await loadCorporateCardSignatureById(signatureId);
  if (!existing) return { error: "not_found" };
  if (existing.signedByUserId && !(await isUserActiveForProcessing(existing.signedByUserId))) {
    return { error: "inactive_preparer" };
  }

  const requester = await prisma.user.findUnique({
    where: { id: requesterId },
    include: { role: true }
  });
  if (!requester) return { error: "forbidden" };

  const role = normalizeRoleName(requester.role.name);
  const isManager = role === "Manager" || role === "SystemAdmin";
  const isCeo = role === "CEO" || role === "SystemAdmin";

  if (existing.signedByUserId === requesterId) {
    return { error: "self_review" };
  }
  if (existing.amendmentAddressedAt) {
    return { error: "already_addressed" };
  }

  let returnStatus: IndividualCardSignatureStatus | null = null;
  if (existing.status === "EmployeeSigned" && isManager) {
    returnStatus = "EmployeeSigned";
  } else if (existing.status === "ManagerApproved" && isCeo) {
    returnStatus = "ManagerApproved";
  } else {
    return { error: "invalid_status" };
  }

  const row = await prisma.corporateCardSignature.update({
    where: { id: existing.id },
    data: {
      status: "ReturnedForAmendments",
      amendmentComments: comments.trim(),
      amendmentRequestedAt: new Date(),
      amendmentRequestedById: requesterId,
      amendmentReturnStatus: returnStatus,
      amendmentAddressedAt: null,
      employeeSignedAt: null,
      employeeSignedName: null,
      signatureData: null
    },
    include: corporateCardSignatureInclude
  });

  return { row };
};

export const listCorporateCardSignaturesForReview = async (
  fiscalYearId: string,
  signatureScope?: ScorecardSignatureScope
): Promise<CorporateCardSignatureWithRelations[]> =>
  prisma.corporateCardSignature.findMany({
    where: {
      fiscalYearId,
      signatureScope: signatureScope ?? { in: ["MidYearModerated", "YearEndModerated"] },
      status: { in: ["EmployeeSigned", "ManagerApproved", "CeoApproved"] }
    },
    include: corporateCardSignatureInclude,
    orderBy: [{ signatureScope: "asc" }, { status: "asc" }, { employeeSignedAt: "desc" }]
  });

export const viewerMayAccessCorporateSignature = (viewer: { id: string; role: string }) =>
  isManagerPlusRole(viewer.role);

export const corporateSignWasReturned = (existing: CorporateCardSignatureWithRelations | null) =>
  existing?.status === "ReturnedForAmendments";

export const corporateAmendmentRequesterUserId = (
  existing: CorporateCardSignatureWithRelations | null
): string | null => {
  if (!existing || existing.status !== "ReturnedForAmendments") return null;
  return existing.amendmentRequestedBy?.id ?? null;
};

export const resolveStatusAfterCorporateSign = (
  existing: CorporateCardSignatureWithRelations | null
): IndividualCardSignatureStatus => {
  if (existing?.status === "ReturnedForAmendments") {
    return existing.amendmentReturnStatus ?? "EmployeeSigned";
  }
  return "EmployeeSigned";
};

export { clearAmendmentCycleFields };
