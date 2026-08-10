import type { Prisma } from "#prisma";
import { prisma } from "./prisma.js";

export type KpiTeamInput = {
  ownerUserId?: string | null;
  supervisorUserId?: string | null;
  assigneeUserIds?: string[];
  responsibleUserIds?: string[];
};

export type NormalizedKpiTeam = {
  ownerUserId: string | null;
  supervisorUserId: string | null;
  assigneeUserIds: string[];
};

const userSelect = { id: true, name: true, email: true } as const;

export const kpiTeamUserInclude = {
  owner: { select: userSelect },
  supervisor: { select: userSelect },
  responsibleUsers: {
    where: { isAssignee: true },
    include: { user: { select: userSelect } }
  }
} as const;

export function normalizeKpiTeamInput(input: KpiTeamInput): NormalizedKpiTeam {
  if (input.ownerUserId) {
    const assignees = [...new Set(input.assigneeUserIds ?? [])].filter(
      (id) => id !== input.ownerUserId && id !== input.supervisorUserId
    );
    return {
      ownerUserId: input.ownerUserId,
      supervisorUserId: input.supervisorUserId ?? null,
      assigneeUserIds: assignees
    };
  }
  const legacy = input.responsibleUserIds ?? [];
  if (legacy.length > 0) {
    const [ownerUserId, ...rest] = legacy;
    const assignees = rest.filter((id) => id !== input.supervisorUserId);
    return {
      ownerUserId,
      supervisorUserId: input.supervisorUserId ?? null,
      assigneeUserIds: assignees
    };
  }
  if (input.assigneeUserIds !== undefined) {
    const assignees = [...new Set(input.assigneeUserIds)].filter((id) => id !== input.supervisorUserId);
    return {
      ownerUserId: null,
      supervisorUserId: input.supervisorUserId ?? null,
      assigneeUserIds: assignees
    };
  }
  return {
    ownerUserId: null,
    supervisorUserId: input.supervisorUserId ?? null,
    assigneeUserIds: []
  };
}

export function validateKpiTeam(team: NormalizedKpiTeam): { ok: true } | { ok: false; error: string } {
  if (team.ownerUserId && team.supervisorUserId && team.ownerUserId === team.supervisorUserId) {
    return { ok: false, error: "KPI owner and supervisor cannot be the same person on one line." };
  }
  if (team.ownerUserId && team.assigneeUserIds.includes(team.ownerUserId)) {
    return { ok: false, error: "KPI owner cannot also be listed as an assignee." };
  }
  if (team.supervisorUserId && team.assigneeUserIds.includes(team.supervisorUserId)) {
    return { ok: false, error: "KPI supervisor cannot also be listed as an assignee." };
  }
  if (new Set(team.assigneeUserIds).size !== team.assigneeUserIds.length) {
    return { ok: false, error: "Assignees cannot include the same person twice." };
  }
  return { ok: true };
}

export async function resolveEffectiveSupervisorUserId(
  ownerUserId: string | null,
  supervisorUserId: string | null
): Promise<string | null> {
  if (supervisorUserId) return supervisorUserId;
  if (!ownerUserId) return null;
  const owner = await prisma.user.findUnique({
    where: { id: ownerUserId },
    select: { reportingManagerUserId: true }
  });
  const fallback = owner?.reportingManagerUserId ?? null;
  if (fallback && fallback === ownerUserId) return null;
  return fallback;
}

/** Persist the owner's reporting manager as supervisor when none was chosen explicitly. */
export async function teamWithPersistedSupervisor(team: NormalizedKpiTeam): Promise<NormalizedKpiTeam> {
  const supervisorUserId = await resolveEffectiveSupervisorUserId(
    team.ownerUserId,
    team.supervisorUserId
  );
  return { ...team, supervisorUserId };
}

const reportingManagerSupervisorFallback = (userId: string): Prisma.CorporateKPIWhereInput[] => [
  {
    supervisorUserId: null,
    ownerUserId: { not: null },
    owner: { reportingManagerUserId: userId }
  },
  {
    initiatives: {
      some: {
        OR: [
          {
            supervisorUserId: null,
            ownerUserId: { not: null },
            owner: { reportingManagerUserId: userId }
          },
          {
            supervisorUserId: null,
            ownerUserId: null,
            corporateKpi: {
              supervisorUserId: null,
              ownerUserId: { not: null },
              owner: { reportingManagerUserId: userId }
            }
          }
        ]
      }
    }
  }
];

/** Prisma filter for corporate KPIs a user belongs to as owner, assignee, or supervisor. */
export function corporateKpiTeamMembershipWhere(userId: string): Prisma.CorporateKPIWhereInput {
  return {
    OR: [
      { ownerUserId: userId },
      { supervisorUserId: userId },
      { responsibleUsers: { some: { userId, isAssignee: true } } },
      {
        initiatives: {
          some: {
            OR: [
              { ownerUserId: userId },
              { supervisorUserId: userId },
              { responsibleUsers: { some: { userId, isAssignee: true } } }
            ]
          }
        }
      },
      ...reportingManagerSupervisorFallback(userId)
    ]
  };
}

type InitiativeTeamRef = {
  id: string;
  ownerUserId: string | null;
  supervisorUserId: string | null;
  responsibleUsers: Array<{ userId: string; isAssignee?: boolean }>;
};

type CorporateTeamRef = {
  ownerUserId: string | null;
  supervisorUserId: string | null;
  responsibleUsers: Array<{ userId: string; isAssignee?: boolean }>;
  initiatives?: InitiativeTeamRef[];
};

export type LineResponsibilityDto = {
  owner: { id: string; name: string } | null;
  supervisor: { id: string; name: string } | null;
  assignees: Array<{ id: string; name: string }>;
};

type ResponsibilityUserRow = { id: string; name: string };

type CorpLineRef = CorporateTeamRef & {
  owner?: ResponsibilityUserRow | null;
  supervisor?: ResponsibilityUserRow | null;
  responsibleUsers: Array<{ userId: string; isAssignee?: boolean; user?: ResponsibilityUserRow }>;
};

type InitiativeLineRef = InitiativeTeamRef & {
  owner?: ResponsibilityUserRow | null;
  supervisor?: ResponsibilityUserRow | null;
  responsibleUsers: Array<{ userId: string; isAssignee?: boolean; user?: ResponsibilityUserRow }>;
};

/** Owner, assignees, and effective supervisor for one cascaded KPI line. */
export function lineResponsibilityDto(
  corp: CorpLineRef,
  initiative: InitiativeLineRef,
  supervisor: ResponsibilityUserRow | null
): LineResponsibilityDto {
  const owner = initiative.owner ?? corp.owner ?? null;
  const assigneeSource =
    initiative.responsibleUsers.length > 0 ? initiative.responsibleUsers : corp.responsibleUsers;
  const assignees = assigneeSource
    .filter((row) => row.isAssignee !== false)
    .map((row) => {
      const join = row as { userId: string; user?: ResponsibilityUserRow };
      return {
        id: join.user?.id ?? join.userId,
        name: join.user?.name ?? "Unknown"
      };
    });

  return {
    owner: owner ? { id: owner.id, name: owner.name } : null,
    supervisor: supervisor ? { id: supervisor.id, name: supervisor.name } : null,
    assignees
  };
}

export function assigneeUserIdsFromCorp(corp: CorporateTeamRef): string[] {
  return corp.responsibleUsers.filter((row) => row.isAssignee !== false).map((row) => row.userId);
}

export function assigneeUserIdsFromInitiative(
  initiative: InitiativeTeamRef
): string[] {
  return (initiative.responsibleUsers ?? [])
    .filter((row) => row.isAssignee !== false)
    .map((row) => row.userId);
}

export function userIsOnInitiativeTeam(
  userId: string,
  initiative: InitiativeTeamRef,
  effectiveSupervisorUserId: string | null
): boolean {
  return (
    initiative.ownerUserId === userId ||
    effectiveSupervisorUserId === userId ||
    assigneeUserIdsFromInitiative(initiative).includes(userId)
  );
}

export function userIsOnStandaloneCorpTeam(
  userId: string,
  corp: CorporateTeamRef,
  effectiveSupervisorUserId: string | null
): boolean {
  return (
    corp.ownerUserId === userId ||
    effectiveSupervisorUserId === userId ||
    assigneeUserIdsFromCorp(corp).includes(userId)
  );
}

export async function withLockedLineAssignments<T>(
  departmentKpiId: string,
  fiscalYearId: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`
      SELECT pg_advisory_xact_lock(
        hashtext(${departmentKpiId}),
        hashtext(${fiscalYearId})
      )
    `;
    return fn(tx);
  });
}

export async function syncProcessOwnerForDepartmentLine(
  departmentKpiId: string,
  fiscalYearId: string,
  ownerUserId: string | null
): Promise<void> {
  // Two-step update inside a row lock: the partial unique index on
  // (departmentKpiId, fiscalYearId) allows only one active process owner, and
  // concurrent callers otherwise race between clear and set steps.
  await withLockedLineAssignments(departmentKpiId, fiscalYearId, async (tx) => {
    await tx.$executeRaw`
      UPDATE "IndividualKPICascaded"
      SET "isProcessOwner" = false
      WHERE "departmentKpiId" = ${departmentKpiId}
        AND "fiscalYearId" = ${fiscalYearId}
        AND "isActive" = true
    `;
    if (ownerUserId) {
      await tx.$executeRaw`
        UPDATE "IndividualKPICascaded"
        SET "isProcessOwner" = true
        WHERE "departmentKpiId" = ${departmentKpiId}
          AND "fiscalYearId" = ${fiscalYearId}
          AND "userId" = ${ownerUserId}
          AND "isActive" = true
      `;
    }
  });
}

export async function resolveLineSupervisorUserId(departmentKpiId: string): Promise<string | null> {
  const row = await prisma.departmentKPICascaded.findUnique({
    where: { id: departmentKpiId },
    include: {
      corporateKpi: { select: { ownerUserId: true, supervisorUserId: true } },
      initiative: { select: { ownerUserId: true, supervisorUserId: true } }
    }
  });
  if (!row) return null;
  const ownerUserId = row.initiative.ownerUserId ?? row.corporateKpi.ownerUserId;
  const supervisorUserId = row.initiative.supervisorUserId ?? row.corporateKpi.supervisorUserId;
  return resolveEffectiveSupervisorUserId(ownerUserId, supervisorUserId);
}

export async function resolveLineOwnerUserId(departmentKpiId: string): Promise<string | null> {
  const row = await prisma.departmentKPICascaded.findUnique({
    where: { id: departmentKpiId },
    include: {
      corporateKpi: { select: { ownerUserId: true } },
      initiative: { select: { ownerUserId: true } }
    }
  });
  if (!row) return null;
  return row.initiative.ownerUserId ?? row.corporateKpi.ownerUserId;
}

export async function syncCorporateKpiAssignees(
  corporateKpiId: string,
  assigneeUserIds: string[],
  ownerUserId: string | null,
  supervisorUserId: string | null
): Promise<void> {
  const blocked = new Set([ownerUserId, supervisorUserId].filter(Boolean) as string[]);
  const validIds = [...new Set(assigneeUserIds)].filter((id) => !blocked.has(id));
  const existing = new Set(
    (
      await prisma.user.findMany({
        where: { id: { in: validIds } },
        select: { id: true }
      })
    ).map((u) => u.id)
  );
  const valid = validIds.filter((id) => existing.has(id));

  await prisma.corporateKpiResponsibleUser.deleteMany({ where: { corporateKpiId } });
  if (valid.length > 0) {
    await prisma.corporateKpiResponsibleUser.createMany({
      data: valid.map((userId) => ({ corporateKpiId, userId, isAssignee: true })),
      skipDuplicates: true
    });
  }
}

export async function syncInitiativeAssignees(
  initiativeId: string,
  assigneeUserIds: string[],
  ownerUserId: string | null,
  supervisorUserId: string | null
): Promise<void> {
  const blocked = new Set([ownerUserId, supervisorUserId].filter(Boolean) as string[]);
  const validIds = [...new Set(assigneeUserIds)].filter((id) => !blocked.has(id));
  const existing = new Set(
    (
      await prisma.user.findMany({
        where: { id: { in: validIds } },
        select: { id: true }
      })
    ).map((u) => u.id)
  );
  const valid = validIds.filter((id) => existing.has(id));

  await prisma.corporateKpiInitiativeResponsibleUser.deleteMany({
    where: { corporateKpiInitiativeId: initiativeId }
  });
  if (valid.length > 0) {
    await prisma.corporateKpiInitiativeResponsibleUser.createMany({
      data: valid.map((userId) => ({ corporateKpiInitiativeId: initiativeId, userId, isAssignee: true })),
      skipDuplicates: true
    });
  }
}

import { KpiAggregationMode } from "#prisma";

export function teamUserIdsForCascade(
  ownerUserId: string | null,
  supervisorUserId: string | null,
  assigneeUserIds: string[],
  aggregationMode?: KpiAggregationMode | null
): string[] {
  if (aggregationMode === KpiAggregationMode.IndependentWeighted) {
    return [...new Set(assigneeUserIds)];
  }
  return [...new Set([ownerUserId, supervisorUserId, ...assigneeUserIds].filter(Boolean) as string[])];
}

export function materializeUserIdsForInitiative(
  initiative: InitiativeTeamRef,
  aggregationMode?: KpiAggregationMode | null
): string[] {
  return teamUserIdsForCascade(
    initiative.ownerUserId,
    initiative.supervisorUserId,
    assigneeUserIdsFromInitiative(initiative),
    aggregationMode
  );
}

export function materializeUserIdsForCorporate(
  corp: CorporateTeamRef,
  aggregationMode?: KpiAggregationMode | null
): string[] {
  return teamUserIdsForCascade(
    corp.ownerUserId,
    corp.supervisorUserId,
    assigneeUserIdsFromCorp(corp),
    aggregationMode
  );
}

export type ManagerSupervisedKpiLineDto = {
  departmentKpiId: string;
  departmentId: string;
  departmentName: string;
  kpiNo: number;
  kpiTitle: string;
  initiativeTitle: string | null;
  perspective: string;
  owner: { id: string; name: string } | null;
  supervisorUserId: string | null;
  assignees: Array<{ id: string; name: string }>;
};

const elevatedKpiManagerRoles = new Set(["SystemAdmin", "CEO", "PMChampion"]);

export async function listManagerSupervisedKpiLines(
  viewerId: string,
  viewerRole: string,
  fiscalYearId: string
): Promise<ManagerSupervisedKpiLineDto[]> {
  const lines = await prisma.departmentKPICascaded.findMany({
    where: { corporateKpi: { fiscalYearId } },
    include: {
      department: { select: { id: true, name: true } },
      corporateKpi: {
        select: {
          no: true,
          title: true,
          perspective: true,
          ownerUserId: true,
          supervisorUserId: true,
          owner: { select: userSelect },
          responsibleUsers: {
            where: { isAssignee: true },
            include: { user: { select: userSelect } }
          }
        }
      },
      initiative: {
        select: {
          title: true,
          ownerUserId: true,
          supervisorUserId: true,
          owner: { select: userSelect },
          responsibleUsers: {
            where: { isAssignee: true },
            include: { user: { select: userSelect } }
          }
        }
      }
    },
    orderBy: [{ corporateKpi: { no: "asc" } }, { department: { name: "asc" } }]
  });

  const elevated = elevatedKpiManagerRoles.has(viewerRole);
  const ownerManagerCache = new Map<string, string | null>();
  const result: ManagerSupervisedKpiLineDto[] = [];

  for (const line of lines) {
    const supervisorUserId = await resolveLineSupervisorUserId(line.id);
    const ownerUserId = line.initiative.ownerUserId ?? line.corporateKpi.ownerUserId;
    let canManage = elevated || supervisorUserId === viewerId;
    if (!canManage && ownerUserId) {
      let ownerManagerId = ownerManagerCache.get(ownerUserId);
      if (ownerManagerId === undefined) {
        const ownerUser = await prisma.user.findUnique({
          where: { id: ownerUserId },
          select: { reportingManagerUserId: true }
        });
        ownerManagerId = ownerUser?.reportingManagerUserId ?? null;
        ownerManagerCache.set(ownerUserId, ownerManagerId);
      }
      canManage = ownerManagerId === viewerId;
    }
    if (!canManage) continue;

    const assignees = line.initiative.responsibleUsers.map((row) => ({
      id: row.user.id,
      name: row.user.name
    }));
    const owner = line.initiative.owner ?? line.corporateKpi.owner;

    result.push({
      departmentKpiId: line.id,
      departmentId: line.department.id,
      departmentName: line.department.name,
      kpiNo: line.corporateKpi.no,
      kpiTitle: line.corporateKpi.title,
      initiativeTitle: line.initiative.title,
      perspective: line.corporateKpi.perspective,
      owner: owner ? { id: owner.id, name: owner.name } : null,
      supervisorUserId,
      assignees
    });
  }

  return result;
}
