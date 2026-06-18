import type { Request } from "express";
import { prisma } from "./prisma.js";

/** Any signed-in user may view scorecard content (evidence, narratives, etc.). */
export const staffMayAccessScorecard = (req: Request, _ownerUserId: string) => !!req.user;

/** Only the scorecard owner may add/edit evidence and narrative. */
export const staffMayEditScorecardEvidence = (req: Request, ownerUserId: string) => {
  if (!req.user) {
    return false;
  }
  return req.user.id === ownerUserId;
};

export const loadScorecardWithOwner = async (scorecardId: string) =>
  prisma.individualScorecardSelfAssessment.findUnique({
    where: { id: scorecardId },
    include: { individualKpi: true }
  });
