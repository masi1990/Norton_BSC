import type { IndividualCardSignatureStatus, Prisma, ScorecardSignatureScope } from "#prisma";
import { prisma } from "./prisma.js";
import { normalizeRoleName } from "./auth.js";
import { isUserActiveForProcessing } from "./userAccount.js";
import { reviewPhaseFromSignatureScope, signatureScopeLabel } from "./signatureScope.js";

export type IndividualCardSignatureDto = {
  id: string;
  userId: string;
  fiscalYearId: string;
  signatureScope: ScorecardSignatureScope;
  signatureScopeLabel: string;
  reviewPhase: "MidYear" | "YearEnd" | null;
  status: IndividualCardSignatureStatus;
  employeeSignedAt: string | null;
  employeeSignedName: string | null;
  departmentName: string | null;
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
  user?: { id: string; name: string; email: string; department: string | null };
  fiscalYear?: { id: string; year: number };
  canSign: boolean;
  canResubmit: boolean;
  canManagerApprove: boolean;
  canCeoApprove: boolean;
  canReturnForAmendments: boolean;
  canCloseAndApprove: boolean;
  ownerIsActive: boolean;
  processingFrozen: boolean;
};

export const individualCardSignatureInclude = {
  user: {
    select: {
      id: true,
      email: true,
      name: true,
      isActive: true,
      department: true,
      role: true
    }
  },
  fiscalYear: true,
  managerApprovedBy: { select: { id: true, name: true } },
  ceoApprovedBy: { select: { id: true, name: true } },
  amendmentRequestedBy: { select: { id: true, name: true } }
} satisfies Prisma.IndividualCardSignatureInclude;

export type IndividualCardSignatureWithRelations = Prisma.IndividualCardSignatureGetPayload<{
  include: typeof individualCardSignatureInclude;
}>;

const signatureInclude = individualCardSignatureInclude;

const SIGNABLE_STATUSES = new Set<IndividualCardSignatureStatus>([
  "PendingEmployee",
  "ReturnedForAmendments"
]);

export const isSignableCardStatus = (status: IndividualCardSignatureStatus) =>
  SIGNABLE_STATUSES.has(status);

export const employeeSignWasReturned = (
  existing: IndividualCardSignatureWithRelations | null
) => existing?.status === "ReturnedForAmendments";

/** User id of whoever returned the card for amendments, when re-signing after a return. */
export const amendmentRequesterUserId = (
  existing: IndividualCardSignatureWithRelations | null
): string | null => {
  if (existing?.status !== "ReturnedForAmendments") return null;
  return existing.amendmentRequestedBy?.id ?? null;
};

export const resolveStatusAfterEmployeeSign = (
  existing: IndividualCardSignatureWithRelations | null
): IndividualCardSignatureStatus => {
  if (existing?.status === "ReturnedForAmendments") {
    return existing.amendmentReturnStatus ?? "EmployeeSigned";
  }
  return "EmployeeSigned";
};

/** Whether the employee has re-signed after a return-for-amendments request. */
export const hasAmendmentCycleBeenAddressed = (
  row: IndividualCardSignatureWithRelations | null | undefined
): boolean => {
  if (!row) return false;
  return row.amendmentAddressedAt != null;
};

const isManagerRole = (role: string) => {
  const normalized = normalizeRoleName(role);
  return normalized === "Manager" || normalized === "SystemAdmin";
};

const isCeoRole = (role: string) => {
  const normalized = normalizeRoleName(role);
  return normalized === "CEO" || normalized === "SystemAdmin";
};

const isElevatedRole = (role: string) => isManagerRole(role) || isCeoRole(role);

export const serializeIndividualCardSignature = (
  row: IndividualCardSignatureWithRelations,
  viewer: { id: string; role: string }
): IndividualCardSignatureDto => {
  const viewerRole = normalizeRoleName(viewer.role);
  const isSelf = viewer.id === row.userId;
  const amendmentsAddressed = row.amendmentAddressedAt != null;
  const ownerActive = row.user.isActive !== false;

  return {
    id: row.id,
    userId: row.userId,
    fiscalYearId: row.fiscalYearId,
    signatureScope: row.signatureScope,
    signatureScopeLabel: signatureScopeLabel(row.signatureScope),
    reviewPhase: reviewPhaseFromSignatureScope(row.signatureScope),
    status: row.status,
    employeeSignedAt: row.employeeSignedAt?.toISOString() ?? null,
    employeeSignedName: row.employeeSignedName,
    departmentName: row.departmentName,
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
    user: {
      id: row.user.id,
      name: row.user.name,
      email: row.user.email,
      department: row.user.department?.name ?? null
    },
    fiscalYear: { id: row.fiscalYear.id, year: row.fiscalYear.year },
    canSign: isSelf && ownerActive && SIGNABLE_STATUSES.has(row.status),
    canResubmit: isSelf && ownerActive && !SIGNABLE_STATUSES.has(row.status),
    canManagerApprove:
      ownerActive &&
      isManagerRole(viewerRole) &&
      row.status === "EmployeeSigned" &&
      !amendmentsAddressed &&
      viewer.id !== row.userId,
    canCeoApprove:
      ownerActive &&
      isCeoRole(viewerRole) &&
      row.status === "ManagerApproved" &&
      !amendmentsAddressed &&
      viewer.id !== row.userId,
    canReturnForAmendments:
      ownerActive &&
      ((isManagerRole(viewerRole) && row.status === "EmployeeSigned") ||
        (isCeoRole(viewerRole) && row.status === "ManagerApproved")) &&
      !amendmentsAddressed &&
      viewer.id !== row.userId,
    canCloseAndApprove:
      ownerActive &&
      ((isManagerRole(viewerRole) &&
        row.status === "EmployeeSigned" &&
        amendmentsAddressed) ||
        (isCeoRole(viewerRole) &&
          row.status === "ManagerApproved" &&
          amendmentsAddressed)) &&
      viewer.id !== row.userId,
    ownerIsActive: ownerActive,
    processingFrozen: !ownerActive
  };
};

export const loadIndividualCardSignature = async (
  userId: string,
  fiscalYearId: string,
  signatureScope: ScorecardSignatureScope = "Plan"
): Promise<IndividualCardSignatureWithRelations | null> =>
  prisma.individualCardSignature.findUnique({
    where: { userId_fiscalYearId_signatureScope: { userId, fiscalYearId, signatureScope } },
    include: signatureInclude
  });

export const loadIndividualCardSignatureById = async (
  id: string
): Promise<IndividualCardSignatureWithRelations | null> =>
  prisma.individualCardSignature.findUnique({
    where: { id },
    include: signatureInclude
  });

/** Clears employee/manager/CEO sign-off so the owner can edit weights and sign again. */
export const resetIndividualCardSignatureForResubmit = async (
  userId: string,
  fiscalYearId: string,
  signatureScope: ScorecardSignatureScope = "Plan"
): Promise<IndividualCardSignatureWithRelations | null> => {
  const existing = await loadIndividualCardSignature(userId, fiscalYearId, signatureScope);
  if (!existing || existing.status === "PendingEmployee") {
    return existing;
  }

  return prisma.individualCardSignature.update({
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
    include: signatureInclude
  });
};

export const returnIndividualCardForAmendments = async (
  signatureId: string,
  requesterId: string,
  comments: string
): Promise<
  | { row: IndividualCardSignatureWithRelations }
  | { error: "not_found" | "forbidden" | "self_review" | "already_addressed" | "invalid_status" | "inactive_employee" }
> => {
  const existing = await loadIndividualCardSignatureById(signatureId);
  if (!existing) return { error: "not_found" };
  if (!(await isUserActiveForProcessing(existing.userId))) return { error: "inactive_employee" };

  const requester = await prisma.user.findUnique({
    where: { id: requesterId },
    include: { role: true }
  });
  if (!requester) return { error: "forbidden" };

  const role = normalizeRoleName(requester.role.name);
  const isManager = role === "Manager" || role === "SystemAdmin";
  const isCeo = role === "CEO" || role === "SystemAdmin";

  if (existing.userId === requesterId) {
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

  const row = await prisma.individualCardSignature.update({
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
    include: signatureInclude
  });

  return { row };
};

export const clearAmendmentCycleFields = () => ({
  amendmentAddressedAt: null,
  amendmentReturnStatus: null
});

export const listIndividualCardSignaturesForReview = async (
  fiscalYearId: string,
  viewerRole: string,
  signatureScope?: ScorecardSignatureScope
): Promise<IndividualCardSignatureWithRelations[]> => {
  const normalized = normalizeRoleName(viewerRole);
  const statuses: IndividualCardSignatureStatus[] =
    normalized === "CEO"
      ? ["EmployeeSigned", "ManagerApproved", "CeoApproved"]
      : ["EmployeeSigned", "ManagerApproved", "CeoApproved"];

  return prisma.individualCardSignature.findMany({
    where: {
      fiscalYearId,
      signatureScope: signatureScope ?? { in: ["Plan", "MidYearModerated", "YearEndModerated"] },
      status: { in: statuses }
    },
    include: signatureInclude,
    orderBy: [{ signatureScope: "asc" }, { status: "asc" }, { employeeSignedAt: "desc" }]
  });
};

export const viewerMayAccessSignature = (
  viewer: { id: string; role: string },
  signature: { userId: string }
) => {
  if (viewer.id === signature.userId) return true;
  return isElevatedRole(viewer.role);
};
