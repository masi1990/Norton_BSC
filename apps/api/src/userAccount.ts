import type { StaffScorecardTier } from "#prisma";
import { prisma } from "./prisma.js";
import { normalizeRoleName } from "./auth.js";

/** Explicit user shape for ref/admin APIs (avoids stale Prisma inference when schema adds fields). */
export type RefUserRow = {
  id: string;
  email: string;
  name: string;
  roleId: string;
  staffScorecardTier: StaffScorecardTier;
  departmentId: string | null;
  reportingManagerUserId: string | null;
  isActive: boolean;
  role: { id: string; name: string };
  department: { id: string; name: string } | null;
  reportingManager: { id: string; name: string } | null;
};

export type AuthMeRow = {
  id: string;
  email: string;
  name: string;
  staffScorecardTier: StaffScorecardTier;
  isActive: boolean;
  role: { name: string };
};

export type UserOptionRow = {
  id: string;
  name: string;
  email: string;
  departmentId: string | null;
  department: { id: string; name: string } | null;
  role: { name: string };
  staffScorecardTier: StaffScorecardTier;
  reportingManagerUserId: string | null;
};

const refUserInclude = {
  role: true,
  department: true,
  reportingManager: { select: { id: true, name: true } }
} as const;

export function serializeRefUser(user: RefUserRow) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    roleId: user.roleId,
    role: user.role.name,
    staffScorecardTier: user.staffScorecardTier,
    isActive: user.isActive,
    departmentId: user.departmentId,
    department: user.department
      ? { id: user.department.id, name: user.department.name }
      : null,
    reportingManagerUserId: user.reportingManagerUserId,
    reportingManager: user.reportingManager
      ? { id: user.reportingManager.id, name: user.reportingManager.name }
      : null
  };
}

export function serializeAuthMeUser(user: AuthMeRow) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: normalizeRoleName(user.role.name),
    staffScorecardTier: user.staffScorecardTier,
    isActive: user.isActive
  };
}

export function serializeUserOption(row: UserOptionRow) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    departmentId: row.departmentId,
    department: row.department,
    role: normalizeRoleName(row.role.name),
    staffScorecardTier: row.staffScorecardTier,
    reportingManagerUserId: row.reportingManagerUserId
  };
}

export async function findRefUserById(id: string): Promise<RefUserRow | null> {
  const row = await prisma.user.findUnique({
    where: { id },
    include: refUserInclude
  });
  return row as RefUserRow | null;
}

export async function findAuthMeUser(id: string): Promise<AuthMeRow | null> {
  const row = await prisma.user.findUnique({
    where: { id },
    include: { role: true }
  });
  return row as AuthMeRow | null;
}

export async function listRefUsers(): Promise<RefUserRow[]> {
  const rows = await prisma.user.findMany({
    orderBy: { email: "asc" },
    include: refUserInclude
  });
  return rows as RefUserRow[];
}

export const INACTIVE_SCORECARD_FROZEN_ERROR =
  "This employee's account is inactive. Their scorecard is frozen at the current stage and cannot be processed further.";

export async function isUserActiveForProcessing(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { isActive: true }
  });
  return user?.isActive !== false;
}

export async function activeStatusByUserIds(userIds: string[]): Promise<Map<string, boolean>> {
  const uniqueIds = [...new Set(userIds)];
  if (uniqueIds.length === 0) return new Map();
  const rows = await prisma.user.findMany({
    where: { id: { in: uniqueIds } },
    select: { id: true, isActive: true }
  });
  return new Map(rows.map((row) => [row.id, row.isActive !== false] as const));
}

export async function assertUserActiveForProcessing(
  userId: string
): Promise<{ ok: true } | { ok: false; status: 403; error: string }> {
  if (await isUserActiveForProcessing(userId)) return { ok: true };
  return { ok: false, status: 403, error: INACTIVE_SCORECARD_FROZEN_ERROR };
}

export async function assertScorecardOwnerActiveForProcessing(scorecardId: string): Promise<
  | { ok: true; ownerId: string }
  | { ok: false; status: number; error: string }
> {
  const scorecard = await prisma.individualScorecardSelfAssessment.findUnique({
    where: { id: scorecardId },
    select: { individualKpi: { select: { userId: true } } }
  });
  if (!scorecard) {
    return { ok: false, status: 404, error: "Scorecard not found" };
  }
  const ownerId = scorecard.individualKpi.userId;
  const activeCheck = await assertUserActiveForProcessing(ownerId);
  if (!activeCheck.ok) {
    return { ok: false, status: activeCheck.status, error: activeCheck.error };
  }
  return { ok: true, ownerId };
}

export async function listActiveUserOptions(): Promise<UserOptionRow[]> {
  const rows = await prisma.user.findMany({
    where: { isActive: true } as { isActive: boolean },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      email: true,
      departmentId: true,
      department: { select: { id: true, name: true } },
      role: { select: { name: true } },
      staffScorecardTier: true,
      reportingManagerUserId: true
    }
  });
  return rows as UserOptionRow[];
}
