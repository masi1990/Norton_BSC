import type { AppNotificationType, ScorecardSignatureScope, ScorecardStatus } from "#prisma";
import { prisma } from "./prisma.js";
import { isUserActiveForProcessing } from "./userAccount.js";
import { signatureScopeLabel } from "./signatureScope.js";

export type NotificationStage = "plan" | "do" | "check" | "act";

export type AppNotificationDto = {
  id: string;
  type: AppNotificationType;
  title: string;
  message: string;
  reviewId: string | null;
  scorecardId: string | null;
  departmentKpiId: string | null;
  individualCardSignatureId: string | null;
  corporateCardSignatureId: string | null;
  actPerformanceDecisionId: string | null;
  actorId: string | null;
  actorName: string | null;
  readAt: string | null;
  createdAt: string;
  kpiTitle: string | null;
  scorecardOwnerName: string | null;
  fiscalYearLabel: string | null;
  individualCardSignatureScope: ScorecardSignatureScope | null;
  stage: NotificationStage;
};

export const NOTIFICATION_STAGE_BY_TYPE: Record<AppNotificationType, NotificationStage> = {
  IndividualCardSigned: "plan",
  IndividualCardReturnedForAmendments: "plan",
  IndividualCardManagerApproved: "plan",
  IndividualCardCeoApproved: "plan",
  IndividualCardAmendmentsAddressed: "plan",
  CorporateCardSigned: "check",
  CorporateCardReturnedForAmendments: "check",
  CorporateCardManagerApproved: "check",
  CorporateCardCeoApproved: "check",
  CorporateCardAmendmentsAddressed: "check",
  ScorecardSubmitted: "do",
  ReviewSubmitted: "check",
  ReviewClosed: "check",
  ReviewReopened: "check",
  ReviewComment: "check",
  ReviewUpdated: "check",
  ScorecardModerated: "check",
  ScorecardApproved: "check",
  ActPerformanceManagerSubmitted: "act",
  ActPerformanceCeoApproved: "act",
  ActPerformanceReturnedForAmendments: "act",
  StandardsProgressUpdated: "do"
};

type ReviewContext = {
  reviewId: string;
  scorecardId: string;
  departmentKpiId: string | null;
  kpiTitle: string;
  ownerId: string;
  ownerName: string;
  authorId: string;
  authorName: string;
};

type SignatureContext = {
  signatureId: string;
  userId: string;
  employeeName: string;
  fiscalYearId: string;
  fiscalYear: number;
  departmentName: string | null;
  signatureScope: ScorecardSignatureScope;
  scopeLabel: string;
};

const cardKindPhrase = (scope: ScorecardSignatureScope) =>
  scope === "Plan" ? "individual plan card" : signatureScopeLabel(scope).toLowerCase();

type ScorecardContext = {
  scorecardId: string;
  departmentKpiId: string;
  kpiTitle: string;
  ownerId: string;
  ownerName: string;
};

const ELEVATED_ROLE_NAMES = ["Manager", "CEO", "SystemAdmin"] as const;
const CEO_ROLE_NAMES = ["CEO", "SystemAdmin"] as const;

const loadReviewContext = async (reviewId: string): Promise<ReviewContext | null> => {
  const review = await prisma.preliminaryReview.findUnique({
    where: { id: reviewId },
    include: {
      author: { select: { id: true, name: true } },
      scorecard: {
        include: {
          individualKpi: {
            include: {
              user: { select: { id: true, name: true } },
              departmentKpi: {
                include: { corporateKpi: true, initiative: true }
              }
            }
          }
        }
      }
    }
  });
  if (!review) return null;
  const deptKpi = review.scorecard.individualKpi.departmentKpi;
  const initiativeTitle = deptKpi.initiative?.title ?? null;
  const kpiTitle = initiativeTitle
    ? `${deptKpi.corporateKpi.title} — ${initiativeTitle}`
    : deptKpi.corporateKpi.title;
  return {
    reviewId: review.id,
    scorecardId: review.scorecardId,
    departmentKpiId: review.scorecard.individualKpi.departmentKpiId,
    kpiTitle,
    ownerId: review.scorecard.individualKpi.userId,
    ownerName: review.scorecard.individualKpi.user.name,
    authorId: review.author.id,
    authorName: review.author.name
  };
};

const loadSignatureContext = async (signatureId: string): Promise<SignatureContext | null> => {
  const row = await prisma.individualCardSignature.findUnique({
    where: { id: signatureId },
    include: {
      user: { select: { id: true, name: true } },
      fiscalYear: { select: { id: true, year: true } }
    }
  });
  if (!row) return null;
  return {
    signatureId: row.id,
    userId: row.userId,
    employeeName: row.user.name,
    fiscalYearId: row.fiscalYearId,
    fiscalYear: row.fiscalYear.year,
    departmentName: row.departmentName,
    signatureScope: row.signatureScope,
    scopeLabel: signatureScopeLabel(row.signatureScope)
  };
};

type CorporateSignatureContext = {
  signatureId: string;
  signedByUserId: string | null;
  preparerName: string;
  fiscalYearId: string;
  fiscalYear: number;
};

const loadCorporateSignatureContext = async (
  signatureId: string
): Promise<CorporateSignatureContext | null> => {
  const row = await prisma.corporateCardSignature.findUnique({
    where: { id: signatureId },
    include: {
      signedByUser: { select: { id: true, name: true } },
      fiscalYear: { select: { id: true, year: true } }
    }
  });
  if (!row) return null;
  return {
    signatureId: row.id,
    signedByUserId: row.signedByUserId,
    preparerName: row.signedByUser?.name ?? row.employeeSignedName ?? "Corporate preparer",
    fiscalYearId: row.fiscalYearId,
    fiscalYear: row.fiscalYear.year
  };
};

const loadScorecardContext = async (scorecardId: string): Promise<ScorecardContext | null> => {
  const scorecard = await prisma.individualScorecardSelfAssessment.findUnique({
    where: { id: scorecardId },
    include: {
      individualKpi: {
        include: {
          user: { select: { id: true, name: true } },
          departmentKpi: { include: { corporateKpi: true, initiative: true } }
        }
      }
    }
  });
  if (!scorecard) return null;
  const deptKpi = scorecard.individualKpi.departmentKpi;
  const initiativeTitle = deptKpi.initiative?.title ?? null;
  const kpiTitle = initiativeTitle
    ? `${deptKpi.corporateKpi.title} — ${initiativeTitle}`
    : deptKpi.corporateKpi.title;
  return {
    scorecardId: scorecard.id,
    departmentKpiId: scorecard.individualKpi.departmentKpiId,
    kpiTitle,
    ownerId: scorecard.individualKpi.userId,
    ownerName: scorecard.individualKpi.user.name
  };
};

const listActiveUserIdsByRoles = async (
  roleNames: readonly string[],
  excludeUserId?: string
): Promise<string[]> => {
  const roles = await prisma.role.findMany({
    where: { name: { in: [...roleNames] } },
    select: { id: true }
  });
  if (roles.length === 0) return [];
  const users = await prisma.user.findMany({
    where: {
      isActive: true,
      roleId: { in: roles.map((role) => role.id) },
      ...(excludeUserId ? { id: { not: excludeUserId } } : {})
    },
    select: { id: true }
  });
  return users.map((user) => user.id);
};

const notifyMany = async (
  userIds: string[],
  input: Omit<Parameters<typeof createAppNotification>[0], "userId">
) => {
  const uniqueIds = [...new Set(userIds)];
  await Promise.all(uniqueIds.map((userId) => createAppNotification({ ...input, userId })));
};

export const createAppNotification = async (input: {
  userId: string;
  type: AppNotificationType;
  title: string;
  message: string;
  reviewId?: string | null;
  scorecardId?: string | null;
  departmentKpiId?: string | null;
  individualCardSignatureId?: string | null;
  corporateCardSignatureId?: string | null;
  actPerformanceDecisionId?: string | null;
  actorId?: string | null;
}) => {
  if (input.actorId && input.actorId === input.userId) return null;
  if (!(await isUserActiveForProcessing(input.userId))) return null;
  return prisma.appNotification.create({
    data: {
      userId: input.userId,
      type: input.type,
      title: input.title,
      message: input.message,
      reviewId: input.reviewId ?? null,
      scorecardId: input.scorecardId ?? null,
      departmentKpiId: input.departmentKpiId ?? null,
      individualCardSignatureId: input.individualCardSignatureId ?? null,
      corporateCardSignatureId: input.corporateCardSignatureId ?? null,
      actPerformanceDecisionId: input.actPerformanceDecisionId ?? null,
      actorId: input.actorId ?? null
    }
  });
};

export const notifyReviewCreated = async (reviewId: string) => {
  const ctx = await loadReviewContext(reviewId);
  if (!ctx) return;
  if (!(await isUserActiveForProcessing(ctx.ownerId))) return;
  await createAppNotification({
    userId: ctx.ownerId,
    type: "ReviewSubmitted",
    title: "Preliminary review opened",
    message: `${ctx.authorName} opened a preliminary review on "${ctx.kpiTitle}".`,
    reviewId: ctx.reviewId,
    scorecardId: ctx.scorecardId,
    departmentKpiId: ctx.departmentKpiId,
    actorId: ctx.authorId
  });
};

export const notifyReviewStatusChanged = async (
  reviewId: string,
  status: "Open" | "Closed",
  actorId: string
) => {
  const ctx = await loadReviewContext(reviewId);
  if (!ctx) return;
  if (!(await isUserActiveForProcessing(ctx.ownerId))) return;
  const isClosed = status === "Closed";
  await createAppNotification({
    userId: ctx.ownerId,
    type: isClosed ? "ReviewClosed" : "ReviewReopened",
    title: isClosed ? "Preliminary review closed" : "Preliminary review reopened",
    message: isClosed
      ? `${ctx.authorName} closed the preliminary review on "${ctx.kpiTitle}".`
      : `${ctx.authorName} reopened the preliminary review on "${ctx.kpiTitle}".`,
    reviewId: ctx.reviewId,
    scorecardId: ctx.scorecardId,
    departmentKpiId: ctx.departmentKpiId,
    actorId
  });
};

export const notifyReviewUpdated = async (reviewId: string, actorId: string) => {
  const ctx = await loadReviewContext(reviewId);
  if (!ctx) return;
  if (!(await isUserActiveForProcessing(ctx.ownerId))) return;
  await createAppNotification({
    userId: ctx.ownerId,
    type: "ReviewUpdated",
    title: "Preliminary review updated",
    message: `${ctx.authorName} updated the preliminary review on "${ctx.kpiTitle}".`,
    reviewId: ctx.reviewId,
    scorecardId: ctx.scorecardId,
    departmentKpiId: ctx.departmentKpiId,
    actorId
  });
};

export const notifyReviewComment = async (reviewId: string, commentAuthorId: string) => {
  const ctx = await loadReviewContext(reviewId);
  if (!ctx) return;
  const recipientId = commentAuthorId === ctx.ownerId ? ctx.authorId : ctx.ownerId;
  if (!(await isUserActiveForProcessing(recipientId))) return;
  const commentAuthor =
    commentAuthorId === ctx.ownerId
      ? ctx.ownerName
      : commentAuthorId === ctx.authorId
        ? ctx.authorName
        : (
            await prisma.user.findUnique({
              where: { id: commentAuthorId },
              select: { name: true }
            })
          )?.name ?? "Someone";
  await createAppNotification({
    userId: recipientId,
    type: "ReviewComment",
    title: "New review comment",
    message: `${commentAuthor} commented on the preliminary review for "${ctx.kpiTitle}".`,
    reviewId: ctx.reviewId,
    scorecardId: ctx.scorecardId,
    departmentKpiId: ctx.departmentKpiId,
    actorId: commentAuthorId
  });
};

export const notifyIndividualCardSigned = async (
  signatureId: string,
  actorId: string,
  options: { wasAmendmentResign: boolean; amendmentRequestedById?: string | null }
) => {
  const ctx = await loadSignatureContext(signatureId);
  if (!ctx) return;
  if (!(await isUserActiveForProcessing(ctx.userId))) return;
  const fyLabel = `FY ${ctx.fiscalYear}`;
  if (options.wasAmendmentResign && options.amendmentRequestedById) {
    await createAppNotification({
      userId: options.amendmentRequestedById,
      type: "IndividualCardAmendmentsAddressed",
      title: ctx.signatureScope === "Plan" ? "Plan card amendments addressed" : "Moderated scorecard amendments addressed",
      message: `${ctx.employeeName} re-signed their ${cardKindPhrase(ctx.signatureScope)} for ${fyLabel} after your amendment request.`,
      individualCardSignatureId: ctx.signatureId,
      actorId
    });
    return;
  }

  const reviewerIds = await listActiveUserIdsByRoles(ELEVATED_ROLE_NAMES, ctx.userId);
  await notifyMany(reviewerIds, {
    type: "IndividualCardSigned",
    title: ctx.signatureScope === "Plan" ? "Individual plan card signed" : "Moderated scorecard signed",
    message: `${ctx.employeeName} signed their ${cardKindPhrase(ctx.signatureScope)} for ${fyLabel}${ctx.departmentName ? ` (${ctx.departmentName})` : ""}.`,
    individualCardSignatureId: ctx.signatureId,
    actorId
  });
};

export const notifyIndividualCardReturnedForAmendments = async (
  signatureId: string,
  actorId: string,
  comments: string
) => {
  const ctx = await loadSignatureContext(signatureId);
  if (!ctx) return;
  if (!(await isUserActiveForProcessing(ctx.userId))) return;
  const actor = await prisma.user.findUnique({ where: { id: actorId }, select: { name: true } });
  const actorName = actor?.name ?? "A reviewer";
  const preview =
    comments.length > 120 ? `${comments.slice(0, 117).trimEnd()}…` : comments.trim();
  await createAppNotification({
    userId: ctx.userId,
    type: "IndividualCardReturnedForAmendments",
    title: ctx.signatureScope === "Plan" ? "Plan card returned for amendments" : "Moderated scorecard returned for amendments",
    message: `${actorName} returned your ${cardKindPhrase(ctx.signatureScope)} for ${ctx.fiscalYear} with feedback: "${preview}"`,
    individualCardSignatureId: ctx.signatureId,
    actorId
  });
};

export const notifyIndividualCardManagerApproved = async (signatureId: string, actorId: string) => {
  const ctx = await loadSignatureContext(signatureId);
  if (!ctx) return;
  if (!(await isUserActiveForProcessing(ctx.userId))) return;
  const actor = await prisma.user.findUnique({ where: { id: actorId }, select: { name: true } });
  const actorName = actor?.name ?? "Your manager";
  const fyLabel = `FY ${ctx.fiscalYear}`;

  await createAppNotification({
    userId: ctx.userId,
    type: "IndividualCardManagerApproved",
    title: ctx.signatureScope === "Plan" ? "Manager approved your plan card" : "Manager approved your moderated scorecard",
    message: `${actorName} approved your ${cardKindPhrase(ctx.signatureScope)} for ${fyLabel}.`,
    individualCardSignatureId: ctx.signatureId,
    actorId
  });

  const ceoIds = await listActiveUserIdsByRoles(CEO_ROLE_NAMES, ctx.userId);
  await notifyMany(ceoIds, {
    type: "IndividualCardManagerApproved",
    title: ctx.signatureScope === "Plan" ? "Plan card ready for CEO approval" : "Moderated scorecard ready for CEO approval",
    message: `${actorName} approved ${ctx.employeeName}'s ${cardKindPhrase(ctx.signatureScope)} for ${fyLabel}. CEO sign-off is now required.`,
    individualCardSignatureId: ctx.signatureId,
    actorId
  });
};

export const notifyIndividualCardCeoApproved = async (signatureId: string, actorId: string) => {
  const ctx = await loadSignatureContext(signatureId);
  if (!ctx) return;
  if (!(await isUserActiveForProcessing(ctx.userId))) return;
  const actor = await prisma.user.findUnique({ where: { id: actorId }, select: { name: true } });
  const actorName = actor?.name ?? "The CEO";
  const fyLabel = `FY ${ctx.fiscalYear}`;

  await createAppNotification({
    userId: ctx.userId,
    type: "IndividualCardCeoApproved",
    title: ctx.signatureScope === "Plan" ? "CEO approved your plan card" : "CEO approved your moderated scorecard",
    message: `${actorName} gave final approval to your ${cardKindPhrase(ctx.signatureScope)} for ${fyLabel}.`,
    individualCardSignatureId: ctx.signatureId,
    actorId
  });
};

export const notifyCorporateCardSigned = async (
  signatureId: string,
  actorId: string,
  options: { wasAmendmentResign: boolean; amendmentRequestedById?: string | null }
) => {
  const ctx = await loadCorporateSignatureContext(signatureId);
  if (!ctx) return;
  const fyLabel = `FY ${ctx.fiscalYear}`;
  if (options.wasAmendmentResign && options.amendmentRequestedById) {
    await createAppNotification({
      userId: options.amendmentRequestedById,
      type: "CorporateCardAmendmentsAddressed",
      title: "Corporate card amendments addressed",
      message: `${ctx.preparerName} re-signed the moderated corporate card for ${fyLabel} after your amendment request.`,
      corporateCardSignatureId: ctx.signatureId,
      actorId
    });
    return;
  }

  const reviewerIds = await listActiveUserIdsByRoles(ELEVATED_ROLE_NAMES, ctx.signedByUserId ?? undefined);
  await notifyMany(reviewerIds, {
    type: "CorporateCardSigned",
    title: "Corporate card signed",
    message: `${ctx.preparerName} signed the moderated corporate card for ${fyLabel}.`,
    corporateCardSignatureId: ctx.signatureId,
    actorId
  });
};

export const notifyCorporateCardReturnedForAmendments = async (
  signatureId: string,
  actorId: string,
  comments: string
) => {
  const ctx = await loadCorporateSignatureContext(signatureId);
  if (!ctx || !ctx.signedByUserId) return;
  if (!(await isUserActiveForProcessing(ctx.signedByUserId))) return;
  const actor = await prisma.user.findUnique({ where: { id: actorId }, select: { name: true } });
  const actorName = actor?.name ?? "A reviewer";
  const preview =
    comments.length > 120 ? `${comments.slice(0, 117).trimEnd()}…` : comments.trim();
  await createAppNotification({
    userId: ctx.signedByUserId,
    type: "CorporateCardReturnedForAmendments",
    title: "Corporate card returned for amendments",
    message: `${actorName} returned the moderated corporate card for ${ctx.fiscalYear} with feedback: "${preview}"`,
    corporateCardSignatureId: ctx.signatureId,
    actorId
  });
};

export const notifyCorporateCardManagerApproved = async (signatureId: string, actorId: string) => {
  const ctx = await loadCorporateSignatureContext(signatureId);
  if (!ctx || !ctx.signedByUserId) return;
  if (!(await isUserActiveForProcessing(ctx.signedByUserId))) return;
  const actor = await prisma.user.findUnique({ where: { id: actorId }, select: { name: true } });
  const actorName = actor?.name ?? "Your manager";
  const fyLabel = `FY ${ctx.fiscalYear}`;

  await createAppNotification({
    userId: ctx.signedByUserId,
    type: "CorporateCardManagerApproved",
    title: "Manager approved corporate card",
    message: `${actorName} approved the moderated corporate card for ${fyLabel}.`,
    corporateCardSignatureId: ctx.signatureId,
    actorId
  });

  const ceoIds = await listActiveUserIdsByRoles(CEO_ROLE_NAMES, ctx.signedByUserId);
  await notifyMany(ceoIds, {
    type: "CorporateCardManagerApproved",
    title: "Corporate card ready for CEO approval",
    message: `${actorName} approved the moderated corporate card for ${fyLabel}. CEO sign-off is now required.`,
    corporateCardSignatureId: ctx.signatureId,
    actorId
  });
};

export const notifyCorporateCardCeoApproved = async (signatureId: string, actorId: string) => {
  const ctx = await loadCorporateSignatureContext(signatureId);
  if (!ctx || !ctx.signedByUserId) return;
  if (!(await isUserActiveForProcessing(ctx.signedByUserId))) return;
  const actor = await prisma.user.findUnique({ where: { id: actorId }, select: { name: true } });
  const actorName = actor?.name ?? "The CEO";
  const fyLabel = `FY ${ctx.fiscalYear}`;

  await createAppNotification({
    userId: ctx.signedByUserId,
    type: "CorporateCardCeoApproved",
    title: "CEO approved corporate card",
    message: `${actorName} gave final approval to the moderated corporate card for ${fyLabel}.`,
    corporateCardSignatureId: ctx.signatureId,
    actorId
  });
};

type ActDecisionContext = {
  decisionId: string;
  userId: string;
  employeeName: string;
  fiscalYearId: string;
  fiscalYear: number;
  decisionLabel: string;
};

const loadActDecisionContext = async (decisionId: string): Promise<ActDecisionContext | null> => {
  const row = await prisma.actPerformanceDecision.findUnique({
    where: { id: decisionId },
    include: {
      user: { select: { id: true, name: true } },
      fiscalYear: { select: { id: true, year: true } }
    }
  });
  if (!row || !row.managerDecision) return null;
  return {
    decisionId: row.id,
    userId: row.userId,
    employeeName: row.user.name,
    fiscalYearId: row.fiscalYearId,
    fiscalYear: row.fiscalYear.year,
    decisionLabel:
      row.managerDecision === "REWARD"
        ? "Reward"
        : row.managerDecision === "PIP"
          ? "Performance Improvement Plan (PIP)"
          : "Individual Development Plan (IDP)"
  };
};

export const notifyActPerformanceManagerSubmitted = async (decisionId: string, actorId: string) => {
  const ctx = await loadActDecisionContext(decisionId);
  if (!ctx) return;
  if (!(await isUserActiveForProcessing(ctx.userId))) return;
  const actor = await prisma.user.findUnique({ where: { id: actorId }, select: { name: true } });
  const actorName = actor?.name ?? "A manager";
  const fyLabel = `FY ${ctx.fiscalYear}`;

  const ceoIds = await listActiveUserIdsByRoles(CEO_ROLE_NAMES, ctx.userId);
  await notifyMany(ceoIds, {
    type: "ActPerformanceManagerSubmitted",
    title: "Performance decision awaiting CEO adoption",
    message: `${actorName} submitted a ${ctx.decisionLabel} recommendation for ${ctx.employeeName} (${fyLabel}).`,
    actPerformanceDecisionId: ctx.decisionId,
    actorId
  });
};

export const notifyActPerformanceCeoApproved = async (decisionId: string, actorId: string) => {
  const ctx = await loadActDecisionContext(decisionId);
  if (!ctx) return;
  if (!(await isUserActiveForProcessing(ctx.userId))) return;
  const actor = await prisma.user.findUnique({ where: { id: actorId }, select: { name: true } });
  const actorName = actor?.name ?? "The CEO";
  const fyLabel = `FY ${ctx.fiscalYear}`;

  await createAppNotification({
    userId: ctx.userId,
    type: "ActPerformanceCeoApproved",
    title: "CEO adopted your performance results",
    message: `${actorName} adopted your moderated results for ${fyLabel} with decision: ${ctx.decisionLabel}.`,
    actPerformanceDecisionId: ctx.decisionId,
    actorId
  });
};

export const notifyActPerformanceReturnedForAmendments = async (
  decisionId: string,
  actorId: string,
  comments: string
) => {
  const ctx = await loadActDecisionContext(decisionId);
  if (!ctx) return;
  if (!(await isUserActiveForProcessing(ctx.userId))) return;
  const actor = await prisma.user.findUnique({ where: { id: actorId }, select: { name: true } });
  const actorName = actor?.name ?? "The CEO";
  const fyLabel = `FY ${ctx.fiscalYear}`;

  const managerIds = await listActiveUserIdsByRoles(["Manager", "SystemAdmin"], ctx.userId);
  await notifyMany(managerIds, {
    type: "ActPerformanceReturnedForAmendments",
    title: "Performance decision returned for amendments",
    message: `${actorName} returned the ${ctx.decisionLabel} recommendation for ${ctx.employeeName} (${fyLabel}). Comments: ${comments}`,
    actPerformanceDecisionId: ctx.decisionId,
    actorId
  });
};

export const notifyStandardsProgressUpdated = async (input: {
  departmentKpiId: string;
  fiscalYearId: string;
  actorId: string;
  kpiTitle: string;
  assigneeCount: number;
}) => {
  const actor = await prisma.user.findUnique({
    where: { id: input.actorId },
    select: { name: true }
  });
  const actorName = actor?.name ?? "TC manager";
  const assignments = await prisma.individualKPICascaded.findMany({
    where: {
      departmentKpiId: input.departmentKpiId,
      fiscalYearId: input.fiscalYearId,
      isActive: true
    },
    select: { userId: true, isProcessOwner: true }
  });
  const recipientIds = assignments
    .filter((row) => row.userId !== input.actorId && !row.isProcessOwner)
    .map((row) => row.userId);
  if (recipientIds.length === 0) return;
  await notifyMany(recipientIds, {
    type: "StandardsProgressUpdated",
    title: "Standards progress synced",
    message: `${actorName} updated the standards register for "${input.kpiTitle}". Your scorecard months were synced (${input.assigneeCount} assignee${input.assigneeCount === 1 ? "" : "s"} on this line).`,
    departmentKpiId: input.departmentKpiId,
    actorId: input.actorId
  });
};

export const notifyScorecardStatusTransition = async (
  scorecardId: string,
  beforeStatus: ScorecardStatus,
  afterStatus: ScorecardStatus,
  actorId: string
) => {
  if (beforeStatus === afterStatus) return;
  const ctx = await loadScorecardContext(scorecardId);
  if (!ctx) return;
  if (!(await isUserActiveForProcessing(ctx.ownerId))) return;

  const actor = await prisma.user.findUnique({ where: { id: actorId }, select: { name: true } });
  const actorName = actor?.name ?? "Someone";

  if (beforeStatus === "Draft" && afterStatus === "Submitted") {
    const reviewerIds = await listActiveUserIdsByRoles(ELEVATED_ROLE_NAMES, ctx.ownerId);
    await notifyMany(reviewerIds, {
      type: "ScorecardSubmitted",
      title: "KPI scorecard submitted",
      message: `${ctx.ownerName} submitted self-evaluation for "${ctx.kpiTitle}".`,
      scorecardId: ctx.scorecardId,
      departmentKpiId: ctx.departmentKpiId,
      actorId
    });
    return;
  }

  if (beforeStatus !== "Moderated" && afterStatus === "Moderated") {
    await createAppNotification({
      userId: ctx.ownerId,
      type: "ScorecardModerated",
      title: "KPI scorecard moderated",
      message: `${actorName} moderated your scorecard for "${ctx.kpiTitle}".`,
      scorecardId: ctx.scorecardId,
      departmentKpiId: ctx.departmentKpiId,
      actorId
    });
    return;
  }

  if (afterStatus === "Approved" && beforeStatus !== "Approved") {
    await createAppNotification({
      userId: ctx.ownerId,
      type: "ScorecardApproved",
      title: "KPI scorecard approved",
      message: `${actorName} approved your scorecard for "${ctx.kpiTitle}".`,
      scorecardId: ctx.scorecardId,
      departmentKpiId: ctx.departmentKpiId,
      actorId
    });
  }
};

const enrichNotifications = async (
  rows: Awaited<ReturnType<typeof prisma.appNotification.findMany>>
): Promise<AppNotificationDto[]> => {
  const actorIds = [...new Set(rows.map((row) => row.actorId).filter((id): id is string => !!id))];
  const scorecardIds = [...new Set(rows.map((row) => row.scorecardId).filter((id): id is string => !!id))];
  const signatureIds = [
    ...new Set(rows.map((row) => row.individualCardSignatureId).filter((id): id is string => !!id))
  ];
  const corporateSignatureIds = [
    ...new Set(rows.map((row) => row.corporateCardSignatureId).filter((id): id is string => !!id))
  ];
  const actDecisionIds = [
    ...new Set(rows.map((row) => row.actPerformanceDecisionId).filter((id): id is string => !!id))
  ];
  const [actors, scorecards, signatures, corporateSignatures, actDecisions] = await Promise.all([
    actorIds.length
      ? prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true } })
      : Promise.resolve([]),
    scorecardIds.length
      ? prisma.individualScorecardSelfAssessment.findMany({
          where: { id: { in: scorecardIds } },
          include: {
            individualKpi: {
              include: {
                user: { select: { name: true } },
                departmentKpi: { include: { corporateKpi: true, initiative: true } }
              }
            }
          }
        })
      : Promise.resolve([]),
    signatureIds.length
      ? prisma.individualCardSignature.findMany({
          where: { id: { in: signatureIds } },
          include: {
            user: { select: { name: true } },
            fiscalYear: { select: { year: true } }
          }
        })
      : Promise.resolve([]),
    corporateSignatureIds.length
      ? prisma.corporateCardSignature.findMany({
          where: { id: { in: corporateSignatureIds } },
          include: {
            signedByUser: { select: { name: true } },
            fiscalYear: { select: { year: true } }
          }
        })
      : Promise.resolve([]),
    actDecisionIds.length
      ? prisma.actPerformanceDecision.findMany({
          where: { id: { in: actDecisionIds } },
          include: {
            user: { select: { name: true } },
            fiscalYear: { select: { year: true } }
          }
        })
      : Promise.resolve([])
  ]);
  const actorNameById = new Map(actors.map((actor) => [actor.id, actor.name]));
  const scorecardMeta = new Map(
    scorecards.map((scorecard) => {
      const deptKpi = scorecard.individualKpi.departmentKpi;
      const initiativeTitle = deptKpi.initiative?.title ?? null;
      const kpiTitle = initiativeTitle
        ? `${deptKpi.corporateKpi.title} — ${initiativeTitle}`
        : deptKpi.corporateKpi.title;
      return [
        scorecard.id,
        { kpiTitle, ownerName: scorecard.individualKpi.user.name }
      ] as const;
    })
  );
  const signatureMeta = new Map(
    signatures.map((signature) => [
      signature.id,
      {
        ownerName: signature.user.name,
        fiscalYearLabel: `FY ${signature.fiscalYear.year}`,
        signatureScope: signature.signatureScope
      }
    ] as const)
  );

  const corporateSignatureMeta = new Map(
    corporateSignatures.map((signature) => [
      signature.id,
      {
        ownerName: signature.signedByUser?.name ?? signature.employeeSignedName ?? "Corporate preparer",
        fiscalYearLabel: `FY ${signature.fiscalYear.year}`
      }
    ] as const)
  );

  const actDecisionMeta = new Map(
    actDecisions.map((decision) => [
      decision.id,
      {
        ownerName: decision.user.name,
        fiscalYearLabel: `FY ${decision.fiscalYear.year}`
      }
    ] as const)
  );

  return rows.map((row) => {
    const scorecard = row.scorecardId ? scorecardMeta.get(row.scorecardId) : undefined;
    const signature = row.individualCardSignatureId
      ? signatureMeta.get(row.individualCardSignatureId)
      : undefined;
    const corporateSignature = row.corporateCardSignatureId
      ? corporateSignatureMeta.get(row.corporateCardSignatureId)
      : undefined;
    const actDecision = row.actPerformanceDecisionId
      ? actDecisionMeta.get(row.actPerformanceDecisionId)
      : undefined;
    return {
      id: row.id,
      type: row.type,
      title: row.title,
      message: row.message,
      reviewId: row.reviewId,
      scorecardId: row.scorecardId,
      departmentKpiId: row.departmentKpiId,
      individualCardSignatureId: row.individualCardSignatureId,
      corporateCardSignatureId: row.corporateCardSignatureId,
      actPerformanceDecisionId: row.actPerformanceDecisionId,
      actorId: row.actorId,
      actorName: row.actorId ? actorNameById.get(row.actorId) ?? null : null,
      readAt: row.readAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      kpiTitle: scorecard?.kpiTitle ?? null,
      scorecardOwnerName:
        scorecard?.ownerName ??
        signature?.ownerName ??
        corporateSignature?.ownerName ??
        actDecision?.ownerName ??
        null,
      fiscalYearLabel:
        signature?.fiscalYearLabel ??
        corporateSignature?.fiscalYearLabel ??
        actDecision?.fiscalYearLabel ??
        null,
      individualCardSignatureScope: signature?.signatureScope ?? null,
      stage:
        signature?.signatureScope && signature.signatureScope !== "Plan"
          ? "check"
          : NOTIFICATION_STAGE_BY_TYPE[row.type]
    };
  });
};

export const listNotificationsForUser = async (input: {
  userId: string;
  unreadOnly?: boolean;
  limit?: number;
}) => {
  const rows = await prisma.appNotification.findMany({
    where: {
      userId: input.userId,
      ...(input.unreadOnly ? { readAt: null } : {})
    },
    orderBy: { createdAt: "desc" },
    take: input.limit ?? 100
  });
  return enrichNotifications(rows);
};

export const notificationSummaryForUser = async (input: {
  userId: string;
  fiscalYearId?: string;
}) => {
  const unread = await prisma.appNotification.findMany({
    where: { userId: input.userId, readAt: null },
    select: { scorecardId: true, departmentKpiId: true, individualCardSignatureId: true }
  });
  const byScorecard: Record<string, number> = {};
  const byDepartmentKpi: Record<string, number> = {};
  for (const row of unread) {
    if (row.scorecardId) {
      byScorecard[row.scorecardId] = (byScorecard[row.scorecardId] ?? 0) + 1;
    }
    if (row.departmentKpiId) {
      byDepartmentKpi[row.departmentKpiId] = (byDepartmentKpi[row.departmentKpiId] ?? 0) + 1;
    }
  }
  let fiscalYearScorecardIds: string[] | null = null;
  let fiscalYearSignatureIds: string[] | null = null;
  if (input.fiscalYearId) {
    const [scorecards, signatures] = await Promise.all([
      prisma.individualScorecardSelfAssessment.findMany({
        where: { individualKpi: { fiscalYearId: input.fiscalYearId } },
        select: { id: true }
      }),
      prisma.individualCardSignature.findMany({
        where: { fiscalYearId: input.fiscalYearId },
        select: { id: true }
      })
    ]);
    fiscalYearScorecardIds = scorecards.map((row) => row.id);
    fiscalYearSignatureIds = signatures.map((row) => row.id);
  }
  const unreadTotal = input.fiscalYearId
    ? unread.filter((row) => {
        const hasScorecard = Boolean(row.scorecardId);
        const hasSignature = Boolean(row.individualCardSignatureId);
        if (!hasScorecard && !hasSignature) return true;
        if (hasScorecard && !fiscalYearScorecardIds!.includes(row.scorecardId!)) return false;
        if (hasSignature && !fiscalYearSignatureIds!.includes(row.individualCardSignatureId!)) {
          return false;
        }
        return true;
      }).length
    : unread.length;
  return {
    unreadTotal,
    byScorecard,
    byDepartmentKpi
  };
};

export const markNotificationRead = async (notificationId: string, userId: string) => {
  const row = await prisma.appNotification.findFirst({
    where: { id: notificationId, userId }
  });
  if (!row) return null;
  if (row.readAt) return row;
  return prisma.appNotification.update({
    where: { id: notificationId },
    data: { readAt: new Date() }
  });
};

export const markAllNotificationsRead = async (userId: string) => {
  const result = await prisma.appNotification.updateMany({
    where: { userId, readAt: null },
    data: { readAt: new Date() }
  });
  return result.count;
};
