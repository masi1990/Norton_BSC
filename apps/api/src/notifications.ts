import type { AppNotificationType } from "@prisma/client";
import { prisma } from "./prisma.js";

export type AppNotificationDto = {
  id: string;
  type: AppNotificationType;
  title: string;
  message: string;
  reviewId: string | null;
  scorecardId: string | null;
  departmentKpiId: string | null;
  actorId: string | null;
  actorName: string | null;
  readAt: string | null;
  createdAt: string;
  kpiTitle: string | null;
  scorecardOwnerName: string | null;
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

export const createAppNotification = async (input: {
  userId: string;
  type: AppNotificationType;
  title: string;
  message: string;
  reviewId?: string | null;
  scorecardId?: string | null;
  departmentKpiId?: string | null;
  actorId?: string | null;
}) => {
  if (input.actorId && input.actorId === input.userId) return null;
  return prisma.appNotification.create({
    data: {
      userId: input.userId,
      type: input.type,
      title: input.title,
      message: input.message,
      reviewId: input.reviewId ?? null,
      scorecardId: input.scorecardId ?? null,
      departmentKpiId: input.departmentKpiId ?? null,
      actorId: input.actorId ?? null
    }
  });
};

export const notifyReviewCreated = async (reviewId: string) => {
  const ctx = await loadReviewContext(reviewId);
  if (!ctx) return;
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

const enrichNotifications = async (
  rows: Awaited<ReturnType<typeof prisma.appNotification.findMany>>
): Promise<AppNotificationDto[]> => {
  const actorIds = [...new Set(rows.map((row) => row.actorId).filter((id): id is string => !!id))];
  const scorecardIds = [...new Set(rows.map((row) => row.scorecardId).filter((id): id is string => !!id))];
  const [actors, scorecards] = await Promise.all([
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

  return rows.map((row) => {
    const meta = row.scorecardId ? scorecardMeta.get(row.scorecardId) : undefined;
    return {
      id: row.id,
      type: row.type,
      title: row.title,
      message: row.message,
      reviewId: row.reviewId,
      scorecardId: row.scorecardId,
      departmentKpiId: row.departmentKpiId,
      actorId: row.actorId,
      actorName: row.actorId ? actorNameById.get(row.actorId) ?? null : null,
      readAt: row.readAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      kpiTitle: meta?.kpiTitle ?? null,
      scorecardOwnerName: meta?.ownerName ?? null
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
    select: { scorecardId: true, departmentKpiId: true }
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
  if (input.fiscalYearId) {
    const scorecards = await prisma.individualScorecardSelfAssessment.findMany({
      where: { individualKpi: { fiscalYearId: input.fiscalYearId } },
      select: { id: true }
    });
    fiscalYearScorecardIds = scorecards.map((row) => row.id);
  }
  const unreadTotal = input.fiscalYearId
    ? unread.filter(
        (row) => !row.scorecardId || fiscalYearScorecardIds!.includes(row.scorecardId)
      ).length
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
