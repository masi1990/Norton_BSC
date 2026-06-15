import type { Request } from "express";
import { prisma } from "./prisma.js";
import { normalizeRoleName } from "./auth.js";

export const staffMayAccessScorecard = (req: Request, ownerUserId: string) => {
  if (!req.user) {
    return false;
  }
  if (normalizeRoleName(req.user.role) === "Employee") {
    return req.user.id === ownerUserId;
  }
  return true;
};

/** Only the scorecard owner (or SystemAdmin) may add/edit evidence and narrative. */
export const staffMayEditScorecardEvidence = (req: Request, ownerUserId: string) => {
  if (!req.user) {
    return false;
  }
  if (normalizeRoleName(req.user.role) === "SystemAdmin") {
    return true;
  }
  return req.user.id === ownerUserId;
};

export const loadScorecardWithOwner = async (scorecardId: string) =>
  prisma.individualScorecardSelfAssessment.findUnique({
    where: { id: scorecardId },
    include: { individualKpi: true }
  });
