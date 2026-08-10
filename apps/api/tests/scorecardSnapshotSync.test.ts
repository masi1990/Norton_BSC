import { describe, expect, it, vi } from "vitest";
import { ScorecardStatus } from "#prisma";
import {
  cleanScorecardPerformanceFields,
  ensureCleanMigrationScorecard
} from "../src/scorecardSnapshotSync.js";

describe("ensureCleanMigrationScorecard", () => {
  it("creates a Draft scorecard with zeroed performance fields", async () => {
    const create = vi.fn().mockResolvedValue({});
    const client = {
      individualScorecardSelfAssessment: {
        findUnique: vi.fn().mockResolvedValue(null),
        create,
        update: vi.fn()
      },
      evidenceArtifact: { deleteMany: vi.fn() },
      evidenceNarrative: { deleteMany: vi.fn() },
      preliminaryReview: { findMany: vi.fn(), deleteMany: vi.fn() },
      preliminaryReviewComment: { deleteMany: vi.fn() }
    };

    await ensureCleanMigrationScorecard(client as never, {
      individualKpiId: "assign-1",
      targetOutput: 100,
      weight: 10
    });

    expect(create).toHaveBeenCalledWith({
      data: {
        individualKpiId: "assign-1",
        targetOutput: 100,
        weight: 10,
        ...cleanScorecardPerformanceFields
      }
    });
    expect(create.mock.calls[0]?.[0]?.data.status).toBe(ScorecardStatus.Draft);
    expect(create.mock.calls[0]?.[0]?.data.month1).toBe(0);
    expect(create.mock.calls[0]?.[0]?.data.narrative).toBeNull();
  });

  it("purges evidence and reviews when resetting an existing Draft scorecard", async () => {
    const update = vi.fn().mockResolvedValue({});
    const deleteEvidence = vi.fn().mockResolvedValue({ count: 1 });
    const deleteNarrative = vi.fn().mockResolvedValue({ count: 1 });
    const deleteReviewComments = vi.fn().mockResolvedValue({ count: 1 });
    const deleteReviews = vi.fn().mockResolvedValue({ count: 1 });
    const client = {
      individualScorecardSelfAssessment: {
        findUnique: vi.fn().mockResolvedValue({ id: "score-1", status: ScorecardStatus.Draft }),
        create: vi.fn(),
        update
      },
      evidenceArtifact: { deleteMany: deleteEvidence },
      evidenceNarrative: { deleteMany: deleteNarrative },
      preliminaryReview: {
        findMany: vi.fn().mockResolvedValue([{ id: "review-1" }]),
        deleteMany: deleteReviews
      },
      preliminaryReviewComment: { deleteMany: deleteReviewComments }
    };

    await ensureCleanMigrationScorecard(client as never, {
      individualKpiId: "assign-1",
      targetOutput: 50,
      weight: 5
    });

    expect(deleteEvidence).toHaveBeenCalledWith({ where: { scorecardId: "score-1" } });
    expect(deleteNarrative).toHaveBeenCalledWith({ where: { scorecardId: "score-1" } });
    expect(deleteReviewComments).toHaveBeenCalledWith({ where: { reviewId: { in: ["review-1"] } } });
    expect(deleteReviews).toHaveBeenCalledWith({ where: { scorecardId: "score-1" } });
    expect(update).toHaveBeenCalled();
  });
});
