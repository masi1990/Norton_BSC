export type ResponsibilityUser = { id: string; name: string; email?: string };

export type ResolvedResponsibility = {
  owner: ResponsibilityUser | null;
  supervisor: ResponsibilityUser | null;
  assignees: ResponsibilityUser[];
};

type ResponsibilityEntity = {
  ownerUserId?: string | null;
  supervisorUserId?: string | null;
  owner?: ResponsibilityUser | null;
  supervisor?: ResponsibilityUser | null;
  responsibleUsers?: { user: ResponsibilityUser }[];
};

export function teamFromResponsibilityRow(row: ResponsibilityEntity): {
  ownerUserId: string;
  supervisorUserId: string;
  assigneeUserIds: string[];
} {
  const ownerUserId = row.ownerUserId ?? row.owner?.id ?? "";
  const supervisorUserId = row.supervisorUserId ?? row.supervisor?.id ?? "";
  const fromJoin = (row.responsibleUsers ?? []).map((join) => join.user.id);
  const assigneeUserIds = ownerUserId
    ? fromJoin.filter((id) => id !== ownerUserId && id !== supervisorUserId)
    : fromJoin.length > 0
      ? fromJoin.slice(1).filter((id) => id !== supervisorUserId)
      : [];
  const blocked = new Set([ownerUserId, supervisorUserId].filter(Boolean));
  return {
    ownerUserId,
    supervisorUserId,
    assigneeUserIds: [...new Set(assigneeUserIds)].filter((id) => !blocked.has(id))
  };
}

export function resolveResponsibility(
  row: ResponsibilityEntity,
  users: ResponsibilityUser[] = []
): ResolvedResponsibility {
  const team = teamFromResponsibilityRow(row);
  const userById = new Map(users.map((user) => [user.id, user]));
  const joinById = new Map((row.responsibleUsers ?? []).map((join) => [join.user.id, join.user]));

  const resolveUser = (id: string) =>
    joinById.get(id) ??
    userById.get(id) ??
    (row.owner?.id === id ? row.owner : row.supervisor?.id === id ? row.supervisor : null);

  const owner = row.owner ?? (team.ownerUserId ? resolveUser(team.ownerUserId) ?? null : null);
  const supervisor =
    row.supervisor ?? (team.supervisorUserId ? resolveUser(team.supervisorUserId) ?? null : null);
  const assignees = team.assigneeUserIds
    .map((id) => resolveUser(id))
    .filter((user): user is ResponsibilityUser => Boolean(user));

  return { owner, supervisor, assignees };
}

export function resolveResponsibilityFromTeam(
  team: { ownerUserId: string; supervisorUserId: string; assigneeUserIds: string[] },
  users: ResponsibilityUser[] = []
): ResolvedResponsibility {
  const userById = new Map(users.map((user) => [user.id, user]));
  const owner = team.ownerUserId ? userById.get(team.ownerUserId) ?? null : null;
  const supervisor = team.supervisorUserId ? userById.get(team.supervisorUserId) ?? null : null;
  const assignees = team.assigneeUserIds
    .map((id) => userById.get(id))
    .filter((user): user is ResponsibilityUser => Boolean(user));
  return { owner, supervisor, assignees };
}

export function ResponsibilitySummary({
  responsibility,
  className = "",
  compact = false
}: {
  responsibility: ResolvedResponsibility;
  className?: string;
  compact?: boolean;
}) {
  const { owner, supervisor, assignees } = responsibility;
  if (!owner && assignees.length === 0 && !supervisor) {
    return <span className={`text-slate-400 ${className}`.trim()}>—</span>;
  }
  if (compact && owner && assignees.length === 0 && !supervisor) {
    return <span className={`text-slate-900 ${className}`.trim()}>{owner.name}</span>;
  }
  return (
    <div className={`space-y-0.5 text-xs leading-snug ${className}`.trim()}>
      {owner ? (
        <p>
          <span className="font-medium text-slate-500">Owner:</span>{" "}
          <span className="font-medium text-slate-900">{owner.name}</span>
        </p>
      ) : null}
      {assignees.length > 0 ? (
        <p>
          <span className="font-medium text-slate-500">Assignees:</span>{" "}
          <span className="text-slate-700">{assignees.map((user) => user.name).join(", ")}</span>
        </p>
      ) : null}
      {supervisor ? (
        <p>
          <span className="font-medium text-slate-500">Supervisor:</span>{" "}
          <span className="text-slate-600">{supervisor.name}</span>
        </p>
      ) : null}
    </div>
  );
}

export function responsibilityForAssignment(row: {
  ownerUserId?: string | null;
  supervisorUserId?: string | null;
  owner?: ResponsibilityUser | null;
  supervisor?: ResponsibilityUser | null;
  responsibleUsers?: { user: ResponsibilityUser }[];
  initiative?: {
    ownerUserId?: string | null;
    supervisorUserId?: string | null;
    owner?: ResponsibilityUser | null;
    supervisor?: ResponsibilityUser | null;
    responsibleUsers?: { user: ResponsibilityUser }[];
  } | null;
}): ResolvedResponsibility {
  const source = row.initiative ?? row;
  return resolveResponsibility({
    ownerUserId: source.ownerUserId ?? row.ownerUserId,
    supervisorUserId: source.supervisorUserId ?? row.supervisorUserId,
    owner: source.owner ?? row.owner,
    supervisor: source.supervisor ?? row.supervisor,
    responsibleUsers: source.responsibleUsers ?? row.responsibleUsers
  });
}
