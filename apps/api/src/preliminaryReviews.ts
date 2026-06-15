import { prisma } from "./prisma.js";
import { normalizeRoleName } from "./auth.js";

export type PreliminaryReviewCommentDto = {
  id: string;
  comment: string;
  createdAt: string;
  author: { id: string; name: string; role: string | null };
};

export type PreliminaryReviewDto = {
  id: string;
  scorecardId: string;
  comment: string;
  status: "Open" | "Closed";
  createdAt: string;
  updatedAt: string;
  author: { id: string; name: string; role: string | null };
  /** Viewer may edit the comment / close the review (author only). */
  canEdit: boolean;
  /** Viewer may add follow-up comments. */
  canComment: boolean;
  scorecard: {
    ownerId: string;
    ownerName: string;
    department: string;
    kpiTitle: string;
    fiscalYearId: string;
  };
  comments: PreliminaryReviewCommentDto[];
};

export const isManagerPlusRole = (role: string) => {
  const normalized = normalizeRoleName(role);
  return normalized === "Manager" || normalized === "CEO" || normalized === "SystemAdmin";
};

const reviewInclude = {
  author: { include: { role: true } },
  comments: {
    orderBy: { createdAt: "asc" as const },
    include: { author: { include: { role: true } } }
  },
  scorecard: {
    include: {
      individualKpi: {
        include: {
          user: true,
          departmentKpi: {
            include: { department: true, initiative: true, corporateKpi: true }
          }
        }
      }
    }
  }
} as const;

type ReviewWithRelations = NonNullable<
  Awaited<ReturnType<typeof loadReviewWithRelations>>
>;

export const loadReviewWithRelations = async (id: string) =>
  prisma.preliminaryReview.findUnique({ where: { id }, include: reviewInclude });

const lineTitle = (corporateTitle: string, initiativeTitle?: string | null) =>
  initiativeTitle ? `${corporateTitle} — ${initiativeTitle}` : corporateTitle;

export const serializePreliminaryReview = (
  review: ReviewWithRelations,
  viewer: { id: string; role: string }
): PreliminaryReviewDto => {
  const ownerId = review.scorecard.individualKpi.userId;
  const viewerIsManagerPlus = isManagerPlusRole(viewer.role);
  return {
    id: review.id,
    scorecardId: review.scorecardId,
    comment: review.comment,
    status: review.status,
    createdAt: review.createdAt.toISOString(),
    updatedAt: review.updatedAt.toISOString(),
    author: {
      id: review.author.id,
      name: review.author.name,
      role: review.author.role?.name ?? null
    },
    canEdit: review.authorId === viewer.id,
    canComment: viewerIsManagerPlus || ownerId === viewer.id,
    scorecard: {
      ownerId,
      ownerName: review.scorecard.individualKpi.user.name,
      department: review.scorecard.individualKpi.departmentKpi.department.name,
      kpiTitle: lineTitle(
        review.scorecard.individualKpi.departmentKpi.corporateKpi.title,
        review.scorecard.individualKpi.departmentKpi.initiative?.title
      ),
      fiscalYearId: review.scorecard.individualKpi.fiscalYearId
    },
    comments: review.comments.map((entry) => ({
      id: entry.id,
      comment: entry.comment,
      createdAt: entry.createdAt.toISOString(),
      author: {
        id: entry.author.id,
        name: entry.author.name,
        role: entry.author.role?.name ?? null
      }
    }))
  };
};

/**
 * Visibility: Manager+ can view every preliminary review; an employee can only
 * view reviews placed on their own scorecards.
 */
export const viewerMaySeeReview = (
  review: ReviewWithRelations,
  viewer: { id: string; role: string }
) => isManagerPlusRole(viewer.role) || review.scorecard.individualKpi.userId === viewer.id;

export const listPreliminaryReviews = async (input: {
  viewer: { id: string; role: string };
  scorecardId?: string;
  fiscalYearId?: string;
}): Promise<PreliminaryReviewDto[]> => {
  const viewerIsManagerPlus = isManagerPlusRole(input.viewer.role);
  const individualKpiFilter: { fiscalYearId?: string; userId?: string } = {};
  if (input.fiscalYearId) individualKpiFilter.fiscalYearId = input.fiscalYearId;
  if (!viewerIsManagerPlus) individualKpiFilter.userId = input.viewer.id;
  const reviews = await prisma.preliminaryReview.findMany({
    where: {
      ...(input.scorecardId ? { scorecardId: input.scorecardId } : {}),
      ...(Object.keys(individualKpiFilter).length
        ? { scorecard: { individualKpi: individualKpiFilter } }
        : {})
    },
    include: reviewInclude,
    orderBy: { createdAt: "desc" }
  });
  return reviews.map((review) => serializePreliminaryReview(review, input.viewer));
};
