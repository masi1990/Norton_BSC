"use client";

import { FormEvent, Fragment, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  LayoutGrid,
  List,
  Loader2,
  Plus,
  Search,
  X
} from "lucide-react";
import { apiJson, apiUrl, authJsonHeaders } from "@/lib/api";
import { roleHasAtLeast } from "@/lib/app-roles";
import { CanonicalFinancialMonthsEditor } from "@/components/CanonicalFinancialMonthsEditor";
import { CascadeHelpCallout } from "@/components/CascadeHelpCallout";
import { CascadeLineIndicators } from "@/components/CascadeIndicators";
import { ScorecardWorkspaceNav } from "@/components/ScorecardWorkspaceNav";
import { EvidenceModal } from "@/components/EvidenceModal";
import { useIsReadOnlySession } from "@/lib/session";
import {
  aggregationModeHelp,
  aggregationModeLabel,
  KPI_AGGREGATION_MODES,
  type KpiAggregationMode
} from "@/lib/kpiAggregationMode";
import {
  capTargetOutputForMeasure,
  clampPercentageMeasureValue,
  isPercentageMeasure,
  MAX_PERCENTAGE_MEASURE_VALUE,
  rollupInitiativeTargets
} from "@/lib/percentageMeasure";
import { teamFromResponsibilityRow } from "@/lib/kpiResponsibility";
import {
  initiativeMatchesSearch,
  resolveInitiativeTcCode,
  sortInitiativesForDisplay
} from "@/lib/initiativeDisplaySort";
import { compareSrNoThenNo } from "@/lib/srNoSort";

async function apiDelete(path: string): Promise<void> {
  const res = await fetch(apiUrl(path), { method: "DELETE", headers: authJsonHeaders() });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `Request failed: ${res.status}`);
  }
}

type FiscalYear = { id: string; year: number; isActive?: boolean };
type Goal = { id: string; title?: string; fiscalYearId: string };
type StrategicObjective = { id: string; title: string; goalId: string };
type StrategicOutcomeRef = { id: string; title: string; strategicObjectiveId: string };
type KeyStrategicActionRef = { id: string; title: string; strategicOutcomeId: string };
type Department = { id: string; name: string };
type TechnicalCommittee = {
  id: string;
  code: string;
  name: string;
  tcManagerUserId?: string | null;
  tcManager?: { id: string; name: string; email?: string } | null;
};
type UserOption = {
  id: string;
  name: string;
  email?: string;
  department?: { id: string; name: string } | null;
  reportingManagerUserId?: string | null;
};
type Me = { id: string; role: string };
type InitiativeResponsibleUserJoin = { user: { id: string; name: string; email?: string } };
type Initiative = {
  id: string;
  title: string;
  details?: string | null;
  targetOutput?: number;
  departmentId?: string | null;
  department?: { id: string; name: string } | null;
  ownerUserId?: string | null;
  supervisorUserId?: string | null;
  owner?: { id: string; name: string; email?: string } | null;
  supervisor?: { id: string; name: string; email?: string } | null;
  technicalCommitteeId?: string | null;
  technicalCommittee?: {
    id: string;
    code: string;
    name: string;
    tcManagerUserId?: string | null;
    tcManager?: { id: string; name: string; email?: string } | null;
  } | null;
  responsibleUsers?: InitiativeResponsibleUserJoin[];
  sortOrder?: number;
};
type FlatInitiativeLine = {
  key: string;
  corporateKpiId: string;
  initiativeId: string;
  title: string;
  targetOutput: number;
  parentLabel: string;
  departmentName: string;
  isStandardsKpi: boolean;
  measure: CorporateKpiRow["measure"];
  tcCode: string;
  initiative: Initiative;
  parentRow: CorporateKpiRow;
};
type ResponsibleUserJoin = { user: { id: string; name: string; email?: string } };
type CorporateKpiRow = {
  id: string;
  no: number;
  srNo?: string | null;
  title?: string;
  goal?: string | null;
  strategicObjective: string;
  strategicOutcome?: string | null;
  keyStrategicAction?: string | null;
  specificObjective: string;
  perspective: "Financial" | "Customer" | "InternalProcess" | "LearningAndGrowth";
  weight: number;
  measure: "Number" | "Percentage" | "Currency";
  targetOutput: number;
  applicabilityScope?: "SelectedDepartments" | "AllDepartments" | "OrganizationWide";
  owningDepartment?: { id: string; name: string } | null;
  applicableDepartments?: { departmentId: string; department: { id: string; name: string } }[];
  ownerUserId?: string | null;
  supervisorUserId?: string | null;
  owner?: { id: string; name: string; email?: string } | null;
  supervisor?: { id: string; name: string; email?: string } | null;
  responsibleUsers?: ResponsibleUserJoin[];
  initiatives?: Initiative[];
  fiscalYearId: string;
  useCanonicalFinancialValues?: boolean;
  aggregationMode?: KpiAggregationMode;
  isStandardsKpi?: boolean;
  standardsKpiKind?: "SectorDeliverables" | "PipelineStatus" | null;
  technicalCommitteeId?: string | null;
  technicalCommittee?: { id: string; code: string; name: string } | null;
};

type Perspective = "Financial" | "Customer" | "InternalProcess" | "LearningAndGrowth";
type Measure = "Number" | "Percentage" | "Currency";

type KpiTeamFields = {
  ownerUserId: string;
  supervisorUserId: string;
  assigneeUserIds: string[];
};

type KpiFormShape = KpiTeamFields & {
  srNo: string;
  fiscalYearId: string;
  perspective: Perspective | "";
  strategicObjectiveId: string;
  specificObjective: string;
  weight: string;
  measure: Measure | "";
  departmentId: string;
  targetOutput: string;
  aggregationMode: KpiAggregationMode;
  useCanonicalFinancialValues: boolean;
  isStandardsKpi: boolean;
  standardsKpiKind: "" | "SectorDeliverables" | "PipelineStatus";
  technicalCommitteeId: string;
};

type NewKpiForm = KpiFormShape;

const defaultTeamFields = (): KpiTeamFields => ({
  ownerUserId: "",
  supervisorUserId: "",
  assigneeUserIds: []
});

const defaultForm = (): NewKpiForm => ({
  ...defaultTeamFields(),
  srNo: "",
  fiscalYearId: "",
  perspective: "",
  strategicObjectiveId: "",
  specificObjective: "",
  weight: "",
  measure: "",
  departmentId: "",
  targetOutput: "",
  aggregationMode: "IndependentWeighted",
  useCanonicalFinancialValues: false,
  isStandardsKpi: false,
  standardsKpiKind: "",
  technicalCommitteeId: ""
});

type InitiativeDraft = KpiTeamFields & {
  id: string;
  title: string;
  details: string;
  targetOutput: string;
  technicalCommitteeId: string;
};

const emptyInitiativeForm = (): InitiativeDraft => ({
  ...defaultTeamFields(),
  id: "",
  title: "",
  details: "",
  targetOutput: "",
  technicalCommitteeId: ""
});

function teamPayload(team: KpiTeamFields) {
  const sanitized = sanitizeKpiTeam(team);
  return {
    ownerUserId: sanitized.ownerUserId || null,
    supervisorUserId: sanitized.supervisorUserId || null,
    assigneeUserIds: sanitized.assigneeUserIds
  };
}

function emptyTeamPayload() {
  return {
    ownerUserId: null,
    supervisorUserId: null,
    assigneeUserIds: [] as string[]
  };
}

function sanitizeKpiTeam<T extends KpiTeamFields>(team: T): T {
  const blocked = new Set([team.ownerUserId, team.supervisorUserId].filter(Boolean));
  return {
    ...team,
    assigneeUserIds: [...new Set(team.assigneeUserIds)].filter((id) => !blocked.has(id))
  };
}

function teamFromRow(row: Parameters<typeof teamFromResponsibilityRow>[0]): KpiTeamFields {
  return teamFromResponsibilityRow(row);
}

type ResponsibilityEntity = {
  owner?: { id: string; name: string; email?: string } | null;
  supervisor?: { id: string; name: string; email?: string } | null;
  responsibleUsers?: { user: { id: string; name: string; email?: string } }[];
};

type ResolvedResponsibility = {
  owner: { id: string; name: string; email?: string } | null;
  supervisor: { id: string; name: string; email?: string } | null;
  assignees: { id: string; name: string; email?: string }[];
};

function resolveResponsibilityFromTeam(team: KpiTeamFields, users: UserOption[] = []): ResolvedResponsibility {
  const userById = new Map(users.map((user) => [user.id, user]));
  const owner = team.ownerUserId ? userById.get(team.ownerUserId) ?? null : null;
  const supervisor = team.supervisorUserId ? userById.get(team.supervisorUserId) ?? null : null;
  const assignees = team.assigneeUserIds
    .map((id) => userById.get(id))
    .filter((user): user is UserOption => Boolean(user));
  return { owner, supervisor, assignees };
}

function resolveResponsibility(
  row: ResponsibilityEntity,
  users: UserOption[] = []
): ResolvedResponsibility {
  const team = teamFromRow(row);
  const userById = new Map(users.map((user) => [user.id, user]));
  const joinById = new Map((row.responsibleUsers ?? []).map((join) => [join.user.id, join.user]));

  const resolveUser = (id: string) =>
    joinById.get(id) ?? userById.get(id) ?? (row.owner?.id === id ? row.owner : row.supervisor?.id === id ? row.supervisor : null);

  const owner =
    row.owner ??
    (team.ownerUserId ? resolveUser(team.ownerUserId) ?? null : null);
  const supervisor =
    row.supervisor ??
    (team.supervisorUserId ? resolveUser(team.supervisorUserId) ?? null : null);
  const assignees = team.assigneeUserIds
    .map((id) => resolveUser(id))
    .filter((user): user is { id: string; name: string; email?: string } => Boolean(user));

  return { owner, supervisor, assignees };
}

type ResponsibilityScope = {
  scope: string;
  responsibility: ResolvedResponsibility;
};

function responsibilityScopesForKpi(row: CorporateKpiRow, users: UserOption[] = []): ResponsibilityScope[] {
  const initiatives = realInitiativesFor(row);
  if (initiatives.length > 0) {
    return initiatives.map((initiative) => ({
      scope: initiative.title,
      responsibility: resolveResponsibility(initiative, users)
    }));
  }
  return [{ scope: "KPI line", responsibility: resolveResponsibility(row, users) }];
}

function ResponsibilitySummary({
  responsibility,
  className = ""
}: {
  responsibility: ResolvedResponsibility;
  className?: string;
}) {
  const { owner, supervisor, assignees } = responsibility;
  if (!owner && assignees.length === 0 && !supervisor) {
    return <span className={`text-slate-400 ${className}`.trim()}>—</span>;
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

const perspectiveLabels: Record<Perspective, string> = {
  Financial: "Financial Perspective",
  Customer: "Customer Perspective",
  InternalProcess: "Internal Business Processes",
  LearningAndGrowth: "Learning and Growth"
};

const perspectiveShortLabels: Record<Perspective, string> = {
  Financial: "Financial",
  Customer: "Customer",
  InternalProcess: "Internal process",
  LearningAndGrowth: "Learning & growth"
};

const perspectiveTargetWeights: Record<Perspective, number> = {
  Financial: 15,
  Customer: 15,
  InternalProcess: 60,
  LearningAndGrowth: 10
};

const perspectiveAccent: Record<Perspective, string> = {
  Financial: "border-l-emerald-500",
  Customer: "border-l-sky-500",
  InternalProcess: "border-l-violet-500",
  LearningAndGrowth: "border-l-amber-500"
};

function isLineInitiativeTitle(row: CorporateKpiRow, initiativeTitle: string) {
  return initiativeTitle === row.specificObjective || initiativeTitle === row.title;
}

/**
 * Standalone KPI lines get one auto-created placeholder initiative (same title as the KPI)
 * on the backend so cascades and evidence work. It is hidden in the UI: such KPIs are
 * presented as standalone, without child initiatives.
 */
function lineInitiativeFor(row: CorporateKpiRow): Initiative | null {
  const list = row.initiatives ?? [];
  return list.find((initiative) => isLineInitiativeTitle(row, initiative.title)) ?? null;
}

function realInitiativesFor(row: CorporateKpiRow): Initiative[] {
  const list = row.initiatives ?? [];
  const real = list.filter((initiative) => !isLineInitiativeTitle(row, initiative.title));
  return real.length > 0 ? real : [];
}

type InitiativeEditDraft = KpiTeamFields & {
  title: string;
  details: string;
  targetOutput: string;
  technicalCommitteeId: string;
};

function initiativeEditsFromRow(row: CorporateKpiRow): Record<string, InitiativeEditDraft> {
  return realInitiativesFor(row).reduce<Record<string, InitiativeEditDraft>>((acc, initiative) => {
    const team = teamFromRow(initiative);
    acc[initiative.id] = {
      ...team,
      title: initiative.title,
      details: initiative.details ?? "",
      targetOutput: String(initiative.targetOutput ?? 0),
      technicalCommitteeId: initiative.technicalCommitteeId ?? initiative.technicalCommittee?.id ?? ""
    };
    return acc;
  }, {});
}

function resolveFormWeight(weight: string): number {
  const n = Number(weight);
  if (!Number.isFinite(n) || n <= 0) return 1;
  return n;
}

function sortedIdsEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const left = [...a].sort();
  const right = [...b].sort();
  return left.every((value, index) => value === right[index]);
}

function initiativeEditDraftsEqual(a: InitiativeEditDraft, b: InitiativeEditDraft): boolean {
  return (
    a.title.trim() === b.title.trim() &&
    (a.details.trim() || "") === (b.details.trim() || "") &&
    String(a.targetOutput ?? "").trim() === String(b.targetOutput ?? "").trim() &&
    (a.technicalCommitteeId || "") === (b.technicalCommitteeId || "") &&
    (a.ownerUserId ?? null) === (b.ownerUserId ?? null) &&
    (a.supervisorUserId ?? null) === (b.supervisorUserId ?? null) &&
    sortedIdsEqual(a.assigneeUserIds, b.assigneeUserIds)
  );
}

function buildInitiativeBatchPayload(
  item: Initiative,
  draft: InitiativeEditDraft,
  departmentId: string | null,
  isStandardsKpi: boolean,
  measure: CorporateKpiRow["measure"],
  committees: TechnicalCommittee[]
) {
  const title =
    isStandardsKpi && draft.technicalCommitteeId
      ? standardsInitiativeTitle(draft.technicalCommitteeId, committees, draft.title.trim())
      : draft.title.trim();
  let team = sanitizeKpiTeam(draft);
  if (isStandardsKpi && draft.technicalCommitteeId && !team.ownerUserId) {
    team = sanitizeKpiTeam({
      ...team,
      ...tcManagerOwnerPatch(draft.technicalCommitteeId, committees)
    });
  }
  const trimmedDetails = draft.details.trim();
  return {
    id: item.id,
    title,
    ...(trimmedDetails ? { details: trimmedDetails } : { details: null }),
    targetOutput: capTargetOutputForMeasure(measure, Number(draft.targetOutput || 0)),
    departmentId,
    technicalCommitteeId: draft.technicalCommitteeId || null,
    ...teamPayload(team)
  };
}

function mergeInitiativeEditDraft(
  item: Initiative,
  prev: InitiativeEditDraft | undefined,
  patch: Partial<InitiativeEditDraft>
): InitiativeEditDraft {
  const baseTeam = teamFromRow(item);
  return {
    title: patch.title ?? prev?.title ?? item.title,
    details: patch.details ?? prev?.details ?? item.details ?? "",
    targetOutput: patch.targetOutput ?? prev?.targetOutput ?? String(item.targetOutput ?? 0),
    technicalCommitteeId:
      patch.technicalCommitteeId ??
      prev?.technicalCommitteeId ??
      item.technicalCommitteeId ??
      item.technicalCommittee?.id ??
      "",
    ownerUserId: patch.ownerUserId ?? prev?.ownerUserId ?? baseTeam.ownerUserId,
    supervisorUserId: patch.supervisorUserId ?? prev?.supervisorUserId ?? baseTeam.supervisorUserId,
    assigneeUserIds: patch.assigneeUserIds ?? prev?.assigneeUserIds ?? baseTeam.assigneeUserIds
  };
}

function resolveInitiativeTitle(
  form: Pick<InitiativeDraft, "title" | "technicalCommitteeId">,
  committees: TechnicalCommittee[],
  options?: { isStandardsKpi?: boolean }
): string {
  if (options?.isStandardsKpi && form.technicalCommitteeId) {
    const tc = committees.find((row) => row.id === form.technicalCommitteeId);
    if (tc) return tcInitiativeTitle(tc);
  }
  const trimmed = form.title.trim();
  if (trimmed) return trimmed;
  if (!form.technicalCommitteeId) return "";
  const tc = committees.find((row) => row.id === form.technicalCommitteeId);
  return tc ? tcInitiativeTitle(tc) : "";
}

function initiativeDraftFromForm(
  form: InitiativeDraft,
  committees: TechnicalCommittee[],
  options?: { id?: string; isStandardsKpi?: boolean }
): InitiativeDraft | null {
  const title = resolveInitiativeTitle(form, committees, { isStandardsKpi: options?.isStandardsKpi });
  if (!title) return null;
  return sanitizeKpiTeam({
    id: options?.id ?? `initiative-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title,
    details: form.details?.trim() ?? "",
    targetOutput: form.targetOutput.trim() || "0",
    technicalCommitteeId: form.technicalCommitteeId?.trim() ?? "",
    ownerUserId: form.ownerUserId,
    supervisorUserId: form.supervisorUserId,
    assigneeUserIds: form.assigneeUserIds
  });
}

function duplicateTechnicalCommitteeMessage(
  tcId: string,
  committees: TechnicalCommittee[]
): string {
  const tc = committees.find((row) => row.id === tcId);
  return `${tc?.code ?? "This technical committee"} is already added as an initiative.`;
}

function hasDuplicateTechnicalCommittees(tcIds: string[]): boolean {
  const used = tcIds.filter(Boolean);
  return new Set(used).size !== used.length;
}

function usedEditTechnicalCommitteeIds(
  initiatives: Initiative[],
  edits: Record<string, InitiativeEditDraft>,
  excludeInitiativeId?: string
): Set<string> {
  return new Set(
    initiatives
      .filter((item) => item.id !== excludeInitiativeId)
      .map(
        (item) =>
          edits[item.id]?.technicalCommitteeId ??
          item.technicalCommitteeId ??
          item.technicalCommittee?.id ??
          ""
      )
      .filter(Boolean)
  );
}

function standardsInitiativeTitle(
  technicalCommitteeId: string,
  committees: TechnicalCommittee[],
  fallback = ""
): string {
  const tc = committees.find((row) => row.id === technicalCommitteeId);
  return tc ? tcInitiativeTitle(tc) : fallback;
}

function tcInitiativeTitle(tc: TechnicalCommittee) {
  return `${tc.code} — ${tc.name}`;
}

function tcManagerUserId(tc: TechnicalCommittee | null | undefined): string | null {
  return tc?.tcManagerUserId ?? tc?.tcManager?.id ?? null;
}

function tcManagerOwnerPatch(
  tcId: string,
  committees: TechnicalCommittee[]
): Pick<KpiTeamFields, "ownerUserId"> | Record<string, never> {
  const tc = committees.find((row) => row.id === tcId);
  const managerId = tcManagerUserId(tc);
  if (!managerId) return {};
  return { ownerUserId: managerId };
}

function tcManagerSetupLabel(tc: TechnicalCommittee | null | undefined): string | null {
  if (!tc) return null;
  if (tc.tcManager?.name) {
    return tc.tcManager.email ? `${tc.tcManager.name} (${tc.tcManager.email})` : tc.tcManager.name;
  }
  return tcManagerUserId(tc) ? "Assigned in Setup" : null;
}

function resolvedAggregationMode(input: {
  useCanonicalFinancialValues: boolean;
  isStandardsKpi: boolean;
  aggregationMode: KpiAggregationMode;
  hasInitiatives: boolean;
}): KpiAggregationMode {
  if (input.isStandardsKpi) return "SharedOutcome";
  if (input.useCanonicalFinancialValues) {
    return input.hasInitiatives ? "DecomposedSum" : "SharedOutcome";
  }
  return input.aggregationMode;
}

function preventImplicitSubmit(e: React.KeyboardEvent<HTMLFormElement>) {
  if (e.key !== "Enter") return;
  const target = e.target as HTMLElement;
  if (target.tagName === "TEXTAREA") return;
  if (target.tagName === "BUTTON" && (target as HTMLButtonElement).type === "submit") return;
  if (target.tagName === "INPUT" || target.tagName === "SELECT") {
    e.preventDefault();
  }
}

function FieldLabel({ children, required }: { children: ReactNode; required?: boolean }) {
  return (
    <span className="mb-1 block text-slate-700">
      {children}
      {required ? <span className="text-rose-600" aria-hidden="true"> *</span> : null}
    </span>
  );
}

const formFieldClass = "w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm";

function FormSection({
  step,
  title,
  description,
  children
}: {
  step: number;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-4 flex items-start gap-3 border-b border-slate-100 pb-3">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-900 text-xs font-semibold text-white">
          {step}
        </span>
        <div className="min-w-0">
          <h4 className="text-sm font-semibold text-slate-900">{title}</h4>
          {description ? <p className="mt-0.5 text-xs text-slate-600">{description}</p> : null}
        </div>
      </div>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

function ResponsibleUsersEditor({
  ids,
  users,
  onChange,
  onOpenPicker,
  emptyLabel = "No owners assigned yet.",
  addLabel = "Add owner"
}: {
  ids: string[];
  users: UserOption[];
  onChange: (ids: string[]) => void;
  onOpenPicker?: () => void;
  emptyLabel?: string;
  addLabel?: string;
}) {
  const removeUser = (userId: string) => {
    onChange(ids.filter((id) => id !== userId));
  };

  if (users.length === 0) {
    return <p className="text-xs text-slate-500">No users available.</p>;
  }

  return (
    <div className="space-y-3">
      {ids.length === 0 ? (
        <p className="text-xs text-slate-500">{emptyLabel}</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {ids.map((id) => {
            const user = users.find((row) => row.id === id);
            if (!user) return null;
            return (
              <li
                key={id}
                className="inline-flex max-w-full items-center gap-1 rounded-full border border-slate-200 bg-slate-50 py-1 pl-2.5 pr-1 text-sm text-slate-800"
              >
                <span className="truncate">
                  {user.name}
                  {user.department ? (
                    <span className="text-slate-500"> · {user.department.name}</span>
                  ) : null}
                </span>
                <button
                  type="button"
                  className="rounded-full p-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-800"
                  onClick={() => removeUser(id)}
                  aria-label={`Remove ${user.name}`}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {onOpenPicker ? (
        <button
          type="button"
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 hover:bg-slate-50"
          onClick={onOpenPicker}
        >
          {addLabel}
        </button>
      ) : null}
    </div>
  );
}

function SingleUserSelect({
  label,
  required,
  value,
  users,
  onChange,
  placeholder,
  excludeUserIds = []
}: {
  label: string;
  required?: boolean;
  value: string;
  users: UserOption[];
  onChange: (userId: string) => void;
  placeholder?: string;
  excludeUserIds?: string[];
}) {
  const options = users.filter((user) => !excludeUserIds.includes(user.id) || user.id === value);
  return (
    <label className="text-sm">
      <FieldLabel required={required}>{label}</FieldLabel>
      <select
        className={formFieldClass}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{placeholder ?? "Select user"}</option>
        {options.map((user) => (
          <option key={user.id} value={user.id}>
            {user.name}
            {user.department ? ` · ${user.department.name}` : ""}
          </option>
        ))}
      </select>
    </label>
  );
}

function supervisorDefaultForOwner(ownerUserId: string, users: UserOption[]): string {
  if (!ownerUserId) return "";
  const owner = users.find((user) => user.id === ownerUserId);
  return owner?.reportingManagerUserId ?? "";
}

function KpiTeamFieldsEditor({
  team,
  users,
  onChange,
  onOpenAssigneePicker,
  variant = "line",
  assigneesOnly = false
}: {
  team: KpiTeamFields;
  users: UserOption[];
  onChange: (patch: Partial<KpiTeamFields>) => void;
  onOpenAssigneePicker?: () => void;
  variant?: "line" | "initiative";
  assigneesOnly?: boolean;
}) {
  const excludeForAssignees = assigneesOnly
    ? []
    : ([team.ownerUserId, team.supervisorUserId].filter(Boolean) as string[]);
  const ownerRequired = variant === "line" && !assigneesOnly;
  const patchTeam = (patch: Partial<KpiTeamFields>) => {
    const merged = { ...team, ...patch };
    if (patch.ownerUserId !== undefined && !patch.supervisorUserId) {
      const defaultSupervisor = supervisorDefaultForOwner(merged.ownerUserId, users);
      if (defaultSupervisor && defaultSupervisor !== merged.ownerUserId) {
        merged.supervisorUserId = defaultSupervisor;
      }
    }
    const next = sanitizeKpiTeam(merged);
    onChange({
      ownerUserId: next.ownerUserId,
      supervisorUserId: next.supervisorUserId,
      assigneeUserIds: next.assigneeUserIds
    });
  };
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {!assigneesOnly ? (
        <>
          <SingleUserSelect
            label={variant === "initiative" ? "Initiative owner" : "KPI owner"}
            required={ownerRequired}
            value={team.ownerUserId}
            users={users}
            excludeUserIds={[team.supervisorUserId].filter(Boolean)}
            placeholder="Who enters monthly performance"
            onChange={(ownerUserId) => patchTeam({ ownerUserId })}
          />
          <SingleUserSelect
            label="Supervisor"
            value={team.supervisorUserId}
            users={users}
            excludeUserIds={[team.ownerUserId].filter(Boolean)}
            placeholder="Defaults to owner's manager if blank"
            onChange={(supervisorUserId) => patchTeam({ supervisorUserId })}
          />
        </>
      ) : null}
      <div className={assigneesOnly ? "lg:col-span-2" : "lg:col-span-2"}>
        <p className="mb-1 text-sm text-slate-700">Assignees</p>
        <p className="mb-2 text-xs text-slate-600">
          {assigneesOnly
            ? "Each assignee enters their own monthly performance. Manager and CEO cards show the average across assignees."
            : "Contributors on this line — they do not override the owner's official actuals."}
        </p>
        <ResponsibleUsersEditor
          ids={team.assigneeUserIds}
          users={users.filter((user) => !excludeForAssignees.includes(user.id))}
          onChange={(assigneeUserIds) => patchTeam({ assigneeUserIds })}
          onOpenPicker={onOpenAssigneePicker}
          emptyLabel="No assignees yet."
          addLabel="Add assignee"
        />
      </div>
    </div>
  );
}

type CrudStatus =
  | { kind: "idle" }
  | { kind: "loading"; message: string }
  | { kind: "success"; message: string }
  | { kind: "error"; message: string };

const corporateKpiListPath = (includeInactive: boolean) =>
  `/api/kpis/corporate${includeInactive ? "?includeInactive=1" : ""}`;

function InitiativesViewToolbar(props: {
  viewMode: "cards" | "lines";
  onViewModeChange: (mode: "cards" | "lines") => void;
  searchDraft: string;
  onSearchDraftChange: (value: string) => void;
  onSearch: () => void;
  onClearSearch: () => void;
  appliedSearch: string;
  className?: string;
}) {
  return (
    <div
      className={`flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between ${props.className ?? ""}`}
    >
      <div className="inline-flex rounded-md border border-slate-300 bg-white p-0.5 text-sm">
        <button
          type="button"
          className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 ${
            props.viewMode === "cards" ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-50"
          }`}
          onClick={() => props.onViewModeChange("cards")}
        >
          <LayoutGrid className="h-3.5 w-3.5" />
          Cards
        </button>
        <button
          type="button"
          className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 ${
            props.viewMode === "lines" ? "bg-slate-900 text-white" : "text-slate-700 hover:bg-slate-50"
          }`}
          onClick={() => props.onViewModeChange("lines")}
        >
          <List className="h-3.5 w-3.5" />
          Lines
        </button>
      </div>
      <div className="flex min-w-0 flex-1 flex-wrap items-end gap-2 sm:justify-end">
        <label className="min-w-[12rem] flex-1 text-sm sm:max-w-xs">
          <span className="mb-1 block font-medium text-slate-700">Search initiatives</span>
          <input
            className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm"
            value={props.searchDraft}
            onChange={(event) => props.onSearchDraftChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                props.onSearch();
              }
            }}
            placeholder="Title, TC code, parent KPI…"
          />
        </label>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
          onClick={props.onSearch}
        >
          <Search className="h-3.5 w-3.5" />
          Search
        </button>
        {props.appliedSearch.trim() ? (
          <button
            type="button"
            className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            onClick={props.onClearSearch}
          >
            Clear
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function CorporateCardKpisClient() {
  const searchParams = useSearchParams();
  const fiscalYearIdFromQuery = searchParams.get("fiscalYearId") ?? "";

  const [fiscalYears, setFiscalYears] = useState<FiscalYear[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [objectives, setObjectives] = useState<StrategicObjective[]>([]);
  const [strategicOutcomes, setStrategicOutcomes] = useState<StrategicOutcomeRef[]>([]);
  const [keyStrategicActions, setKeyStrategicActions] = useState<KeyStrategicActionRef[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [technicalCommittees, setTechnicalCommittees] = useState<TechnicalCommittee[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [rows, setRows] = useState<CorporateKpiRow[]>([]);
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});
  const [pageInitiativesViewMode, setPageInitiativesViewMode] = useState<"cards" | "lines">("cards");
  const [pageInitiativeSearchDraft, setPageInitiativeSearchDraft] = useState("");
  const [pageInitiativeSearchApplied, setPageInitiativeSearchApplied] = useState("");
  const [createInitiativesViewMode, setCreateInitiativesViewMode] = useState<"cards" | "lines">("lines");
  const [createInitiativeSearchDraft, setCreateInitiativeSearchDraft] = useState("");
  const [createInitiativeSearchApplied, setCreateInitiativeSearchApplied] = useState("");
  const [linesInlineDrafts, setLinesInlineDrafts] = useState<
    Record<string, { title: string; targetOutput: string }>
  >({});
  const [savingLinesKey, setSavingLinesKey] = useState<string | null>(null);
  const [form, setForm] = useState<NewKpiForm>(() => defaultForm());
  const [initiativeForm, setInitiativeForm] = useState(emptyInitiativeForm);
  const [initiativeDrafts, setInitiativeDrafts] = useState<InitiativeDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [editingRowId, setEditingRowId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<KpiFormShape>(() => defaultForm());
  const [editInitiatives, setEditInitiatives] = useState<Initiative[]>([]);
  const [editNewInitiative, setEditNewInitiative] = useState(emptyInitiativeForm);
  const [initiativeEdits, setInitiativeEdits] = useState<Record<string, InitiativeEditDraft>>({});
  const [baselineInitiativeEdits, setBaselineInitiativeEdits] = useState<Record<string, InitiativeEditDraft>>({});
  const [editInitiativesViewMode, setEditInitiativesViewMode] = useState<"cards" | "lines">("cards");
  const [editInitiativeSearchDraft, setEditInitiativeSearchDraft] = useState("");
  const [editInitiativeSearchApplied, setEditInitiativeSearchApplied] = useState("");
  const [savingInitiativeId, setSavingInitiativeId] = useState<string | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [deletingRow, setDeletingRow] = useState<CorporateKpiRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [objectiveDetailsRow, setObjectiveDetailsRow] = useState<CorporateKpiRow | null>(null);
  const [responsibilityDetailsRow, setResponsibilityDetailsRow] = useState<CorporateKpiRow | null>(null);
  const readOnlySession = useIsReadOnlySession();
  const [canManageKpis, setCanManageKpis] = useState(false);
  const [canViewInactiveKpis, setCanViewInactiveKpis] = useState(false);
  const [viewFiscalYearId, setViewFiscalYearId] = useState("");
  const [evidenceModal, setEvidenceModal] = useState<{
    corporateKpiId: string;
    initiativeId: string | null;
    fiscalYearId: string;
    kpiTitle: string;
  } | null>(null);
  const [userPicker, setUserPicker] = useState<{
    title: string;
    draftIds: string[];
    onSave: (ids: string[]) => void;
  } | null>(null);
  const [userPickerSearch, setUserPickerSearch] = useState("");
  const [crudStatus, setCrudStatus] = useState<CrudStatus>({ kind: "idle" });
  const [createFormOpen, setCreateFormOpen] = useState(false);
  const statusTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setStatus = useCallback((next: CrudStatus, autoDismissMs = 4000) => {
    if (statusTimeoutRef.current) {
      clearTimeout(statusTimeoutRef.current);
      statusTimeoutRef.current = null;
    }
    setCrudStatus(next);
    if (next.kind === "success" || next.kind === "error") {
      statusTimeoutRef.current = setTimeout(() => {
        setCrudStatus({ kind: "idle" });
        statusTimeoutRef.current = null;
      }, autoDismissMs);
    }
  }, []);

  useEffect(
    () => () => {
      if (statusTimeoutRef.current) clearTimeout(statusTimeoutRef.current);
    },
    []
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const me = await apiJson<Me>("/api/auth/me");
      const elevated = roleHasAtLeast(me.role, "Manager");
      const inactiveQ = elevated ? "?includeInactive=1" : "";
      const [fy, g, so, outcomes, actions, d, tcs, us, kpis] = await Promise.all([
        apiJson<FiscalYear[]>("/api/ref/fiscal-years"),
        apiJson<Goal[]>(`/api/ref/goals${inactiveQ}`),
        apiJson<StrategicObjective[]>(`/api/ref/strategic-objectives${inactiveQ}`),
        apiJson<StrategicOutcomeRef[]>(`/api/ref/strategic-outcomes${inactiveQ}`),
        apiJson<KeyStrategicActionRef[]>(`/api/ref/key-strategic-actions${inactiveQ}`),
        apiJson<Department[]>("/api/ref/departments"),
        apiJson<TechnicalCommittee[]>("/api/ref/technical-committees").catch(() => [] as TechnicalCommittee[]),
        elevated ? apiJson<UserOption[]>("/api/ref/user-options").catch(() => [] as UserOption[]) : Promise.resolve([] as UserOption[]),
        apiJson<CorporateKpiRow[]>(corporateKpiListPath(elevated))
      ]);
      setFiscalYears(fy);
      setGoals(g);
      setObjectives(so);
      setStrategicOutcomes(outcomes);
      setKeyStrategicActions(actions);
      setDepartments(d);
      setTechnicalCommittees(tcs);
      setUsers(us);
      setRows(kpis);
      setCanManageKpis(elevated && !readOnlySession);
      setCanViewInactiveKpis(elevated);
      const activeFy = fy.find((f) => f.isActive) ?? fy[0];
      const queryFyId =
        fiscalYearIdFromQuery && fy.some((f) => f.id === fiscalYearIdFromQuery) ? fiscalYearIdFromQuery : "";
      const defaultFyId = queryFyId || activeFy?.id || "";
      setViewFiscalYearId((prev) => (prev && fy.some((f) => f.id === prev) ? prev : defaultFyId));
      setForm((prev) => ({
        ...prev,
        fiscalYearId: prev.fiscalYearId || defaultFyId
      }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [fiscalYearIdFromQuery, readOnlySession]);

  const refreshCorporateRows = useCallback(async () => {
    const refreshed = await apiJson<CorporateKpiRow[]>(corporateKpiListPath(canViewInactiveKpis));
    setRows(refreshed);
    return refreshed;
  }, [canViewInactiveKpis]);

  useEffect(() => {
    queueMicrotask(() => {
      void loadAll();
    });
  }, [loadAll]);

  useEffect(() => {
    if (!fiscalYearIdFromQuery || fiscalYears.length === 0) return;
    if (fiscalYears.some((fy) => fy.id === fiscalYearIdFromQuery)) {
      setViewFiscalYearId(fiscalYearIdFromQuery);
    }
  }, [fiscalYearIdFromQuery, fiscalYears]);

  const objectiveYearMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const objective of objectives) {
      const goal = goals.find((g) => g.id === objective.goalId);
      if (goal?.fiscalYearId) {
        m.set(objective.id, goal.fiscalYearId);
      }
    }
    return m;
  }, [goals, objectives]);

  const objectivesInSelectedYear = useMemo(() => {
    if (!form.fiscalYearId) return [] as StrategicObjective[];
    return objectives.filter((o) => objectiveYearMap.get(o.id) === form.fiscalYearId);
  }, [objectives, objectiveYearMap, form.fiscalYearId]);

  const filteredRows = useMemo(() => {
    const list = !viewFiscalYearId ? rows : rows.filter((r) => r.fiscalYearId === viewFiscalYearId);
    return [...list].sort(compareSrNoThenNo);
  }, [rows, viewFiscalYearId]);
  const filteredRowsByPerspective = useMemo(() => {
    const grouped = new Map<Perspective, CorporateKpiRow[]>();
    for (const perspective of Object.keys(perspectiveLabels) as Perspective[]) {
      grouped.set(perspective, []);
    }
    for (const row of filteredRows) {
      grouped.set(row.perspective, [...(grouped.get(row.perspective) ?? []), row]);
    }
    return grouped;
  }, [filteredRows]);

  const flatInitiativeLines = useMemo(() => {
    const lines: FlatInitiativeLine[] = [];
    for (const row of filteredRows) {
      for (const initiative of realInitiativesFor(row)) {
        lines.push({
          key: `${row.id}:${initiative.id}`,
          corporateKpiId: row.id,
          initiativeId: initiative.id,
          title: initiative.title,
          targetOutput: Number(initiative.targetOutput ?? 0),
          parentLabel: row.specificObjective || row.strategicObjective,
          departmentName:
            initiative.department?.name ??
            row.owningDepartment?.name ??
            row.applicableDepartments?.[0]?.department.name ??
            "—",
          isStandardsKpi: Boolean(row.isStandardsKpi),
          measure: row.measure,
          tcCode: resolveInitiativeTcCode(initiative, technicalCommittees),
          initiative,
          parentRow: row
        });
      }
    }
    return sortInitiativesForDisplay(
      lines.map((line) => ({
        ...line,
        technicalCommittee: line.tcCode ? { code: line.tcCode } : null,
        technicalCommitteeId: line.initiative.technicalCommitteeId ?? null
      })),
      { mode: "flat", technicalCommittees }
    ).filter((line) =>
      initiativeMatchesSearch(
        [line.title, line.tcCode, line.parentLabel],
        pageInitiativeSearchApplied
      )
    );
  }, [filteredRows, technicalCommittees, pageInitiativeSearchApplied]);

  const workspaceTotals = useMemo(() => {
    const totalWeight = filteredRows.reduce((sum, row) => sum + row.weight, 0);
    const initiatives = filteredRows.reduce((sum, row) => sum + realInitiativesFor(row).length, 0);
    return { lines: filteredRows.length, totalWeight, initiatives };
  }, [filteredRows]);

  const perspectiveWeightSummary = useMemo(() => {
    return (Object.keys(perspectiveLabels) as Perspective[]).map((perspective) => {
      const rowsForPerspective = filteredRowsByPerspective.get(perspective) ?? [];
      const actual = rowsForPerspective.reduce((sum, row) => sum + row.weight, 0);
      return {
        perspective,
        target: perspectiveTargetWeights[perspective],
        actual,
        lines: rowsForPerspective.length
      };
    });
  }, [filteredRowsByPerspective]);

  const selectedObjective = useMemo(
    () => objectives.find((o) => o.id === form.strategicObjectiveId) ?? null,
    [objectives, form.strategicObjectiveId]
  );
  const objectiveDetails = useMemo(() => {
    if (!objectiveDetailsRow) return null;
    const objective = objectives.find(
      (o) => o.title.trim().toLowerCase() === objectiveDetailsRow.strategicObjective.trim().toLowerCase()
    );
    const relatedOutcomes = objective ? strategicOutcomes.filter((o) => o.strategicObjectiveId === objective.id) : [];
    const selectedOutcome =
      relatedOutcomes.find(
        (o) => o.title.trim().toLowerCase() === (objectiveDetailsRow.strategicOutcome ?? "").trim().toLowerCase()
      ) ?? relatedOutcomes[0];
    const relatedActions = selectedOutcome
      ? keyStrategicActions.filter((a) => a.strategicOutcomeId === selectedOutcome.id)
      : [];
    const selectedAction =
      relatedActions.find(
        (a) => a.title.trim().toLowerCase() === (objectiveDetailsRow.keyStrategicAction ?? "").trim().toLowerCase()
      ) ?? relatedActions[0];

    return {
      goal:
        objectiveDetailsRow.goal ||
        (objective ? goals.find((g) => g.id === objective.goalId)?.title : undefined) ||
        "Not specified",
      strategicObjective: objectiveDetailsRow.strategicObjective || objective?.title || "Not specified",
      strategicOutcome: objectiveDetailsRow.strategicOutcome || selectedOutcome?.title || "Not specified",
      keyStrategicAction: objectiveDetailsRow.keyStrategicAction || selectedAction?.title || "Not specified",
      kpi: objectiveDetailsRow.specificObjective || "Not specified"
    };
  }, [objectiveDetailsRow, goals, objectives, strategicOutcomes, keyStrategicActions]);
  const responsibilityDetails = useMemo(() => {
    if (!responsibilityDetailsRow) return [] as ResponsibilityScope[];
    return responsibilityScopesForKpi(responsibilityDetailsRow, users);
  }, [responsibilityDetailsRow, users]);

  const createInitiativesToSave = initiativeDrafts;
  const sortedCreateInitiatives = useMemo(
    () =>
      sortInitiativesForDisplay(createInitiativesToSave, {
        isStandardsKpi: form.isStandardsKpi,
        technicalCommittees
      }),
    [createInitiativesToSave, form.isStandardsKpi, technicalCommittees]
  );
  const visibleCreateInitiatives = useMemo(
    () =>
      sortedCreateInitiatives.filter((item) =>
        initiativeMatchesSearch(
          [
            item.title,
            resolveInitiativeTcCode(item, technicalCommittees),
            technicalCommittees.find((tc) => tc.id === item.technicalCommitteeId)?.code
          ],
          createInitiativeSearchApplied
        )
      ),
    [sortedCreateInitiatives, technicalCommittees, createInitiativeSearchApplied]
  );

  const initiativesTargetOutputSum = useMemo(() => {
    return rollupInitiativeTargets(
      form.measure,
      createInitiativesToSave.map((item) => item.targetOutput)
    );
  }, [createInitiativesToSave, form.measure]);

  const hasCreateInitiatives = createInitiativesToSave.length > 0;
  const displayedCreateTargetOutput = hasCreateInitiatives
    ? String(initiativesTargetOutputSum)
    : form.targetOutput;

  const usedCreateTcIds = useMemo(
    () => new Set(initiativeDrafts.map((row) => row.technicalCommitteeId).filter(Boolean)),
    [initiativeDrafts]
  );

  const addInitiativeDraft = () => {
    const draft = initiativeDraftFromForm(initiativeForm, technicalCommittees, {
      isStandardsKpi: form.isStandardsKpi
    });
    if (!draft) {
      const message = form.isStandardsKpi
        ? "Select a technical committee or enter an initiative title."
        : "Enter an initiative title.";
      setError(message);
      setStatus({ kind: "error", message });
      return;
    }
    if (form.isStandardsKpi && !draft.technicalCommitteeId) {
      const message = "Select a technical committee for each initiative.";
      setError(message);
      setStatus({ kind: "error", message });
      return;
    }
    if (form.isStandardsKpi && draft.technicalCommitteeId) {
      if (initiativeDrafts.some((row) => row.technicalCommitteeId === draft.technicalCommitteeId)) {
        const message = duplicateTechnicalCommitteeMessage(draft.technicalCommitteeId, technicalCommittees);
        setError(message);
        setStatus({ kind: "error", message });
        return;
      }
    }
    if (!draft.ownerUserId) {
      const independentWeighted =
        !form.isStandardsKpi &&
        resolvedAggregationMode({
          useCanonicalFinancialValues: form.useCanonicalFinancialValues,
          isStandardsKpi: form.isStandardsKpi,
          aggregationMode: form.aggregationMode,
          hasInitiatives: true
        }) === "IndependentWeighted";
      if (independentWeighted) {
        if (draft.assigneeUserIds.length === 0) {
          const message = "Add at least one assignee for this initiative.";
          setError(message);
          setStatus({ kind: "error", message });
          return;
        }
      } else {
        const message = "Select an initiative owner.";
        setError(message);
        setStatus({ kind: "error", message });
        return;
      }
    }
    setError(null);
    setInitiativeDrafts((prev) => {
      const next = [...prev, draft];
      const rolledUp = rollupInitiativeTargets(
        form.measure,
        next.map((item) => item.targetOutput)
      );
      setForm((formPrev) => ({
        ...formPrev,
        targetOutput: String(rolledUp),
        ...defaultTeamFields()
      }));
      return next;
    });
    setInitiativeForm(emptyInitiativeForm());
    setStatus({ kind: "success", message: `Initiative "${draft.title}" added.` });
  };

  const addAllTechnicalCommitteeInitiatives = () => {
    const usedTcIds = new Set(initiativeDrafts.map((row) => row.technicalCommitteeId).filter(Boolean));
    const remaining = technicalCommittees.filter((tc) => !usedTcIds.has(tc.id));
    if (remaining.length === 0) {
      const message = "All technical committees are already added as initiatives.";
      setStatus({ kind: "error", message });
      return;
    }
    const next = [
      ...initiativeDrafts,
          ...remaining.map((tc) => ({
          id: `initiative-${tc.id}-${Date.now()}`,
          title: tcInitiativeTitle(tc),
          details: "",
          targetOutput: "0",
          technicalCommitteeId: tc.id,
          ...defaultTeamFields(),
          ...tcManagerOwnerPatch(tc.id, technicalCommittees)
        }))
    ];
    const rolledUp = rollupInitiativeTargets(
      form.measure,
      next.map((item) => item.targetOutput)
    );
    setInitiativeDrafts(next);
    setForm((prev) => ({ ...prev, targetOutput: String(rolledUp), ...defaultTeamFields() }));
    setStatus({
      kind: "success",
      message: `Added ${remaining.length} technical committee initiative${remaining.length === 1 ? "" : "s"}.`
    });
  };

  const removeInitiativeDraftById = (id: string) => {
    setInitiativeDrafts((prev) => {
      const next = prev.filter((row) => row.id !== id);
      const rolledUp = rollupInitiativeTargets(
        form.measure,
        next.map((item) => item.targetOutput)
      );
      setForm((formPrev) => ({ ...formPrev, targetOutput: next.length > 0 ? String(rolledUp) : "" }));
      return next;
    });
  };

  const openUserPicker = (title: string, selectedIds: string[], onSave: (ids: string[]) => void) => {
    setUserPickerSearch("");
    setUserPicker({ title, draftIds: [...selectedIds], onSave });
  };

  const closeUserPicker = () => {
    setUserPicker(null);
    setUserPickerSearch("");
  };

  const toggleUserPickerDraft = (id: string) => {
    setUserPicker((prev) => {
      if (!prev) return prev;
      const set = new Set(prev.draftIds);
      if (set.has(id)) set.delete(id);
      else set.add(id);
      return { ...prev, draftIds: [...set] };
    });
  };

  const filteredUserPickerOptions = useMemo(() => {
    const query = userPickerSearch.trim().toLowerCase();
    if (!query) return users;
    return users.filter((user) => {
      const haystack = [user.name, user.email ?? "", user.department?.name ?? ""].join(" ").toLowerCase();
      return haystack.includes(query);
    });
  }, [users, userPickerSearch]);

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!canManageKpis) return;
    if (!form.perspective) {
      const message = "Select a quadrant.";
      setError(message);
      setStatus({ kind: "error", message });
      return;
    }
    if (!form.measure) {
      const message = "Select a measure.";
      setError(message);
      setStatus({ kind: "error", message });
      return;
    }
    if (!selectedObjective) {
      const message = "Select a strategic objective.";
      setError(message);
      setStatus({ kind: "error", message });
      return;
    }
    if (!form.departmentId) {
      const message = "Select a department for this KPI line.";
      setError(message);
      setStatus({ kind: "error", message });
      return;
    }
    if (form.isStandardsKpi && !form.standardsKpiKind) {
      const message = "Select a standards kind for this KPI line.";
      setError(message);
      setStatus({ kind: "error", message });
      return;
    }
    if (form.isStandardsKpi && !hasCreateInitiatives) {
      const message =
        'Standards development KPIs use initiatives — add one initiative per technical committee (e.g. "Add all committees").';
      setError(message);
      setStatus({ kind: "error", message });
      return;
    }
    if (form.isStandardsKpi && createInitiativesToSave.some((row) => !row.technicalCommitteeId)) {
      const message = "Each initiative on a standards KPI must be linked to a technical committee.";
      setError(message);
      setStatus({ kind: "error", message });
      return;
    }
    if (
      form.isStandardsKpi &&
      hasDuplicateTechnicalCommittees(createInitiativesToSave.map((row) => row.technicalCommitteeId))
    ) {
      const message = "Each technical committee can only appear once. Remove duplicate initiatives.";
      setError(message);
      setStatus({ kind: "error", message });
      return;
    }
    if (initiativeDraftFromForm(initiativeForm, technicalCommittees, { isStandardsKpi: form.isStandardsKpi })) {
      const message = 'Click "Add initiative" to include the initiative draft, or clear the initiative fields before creating the KPI line.';
      setError(message);
      setStatus({ kind: "error", message });
      return;
    }
    const effectiveAggregationMode = resolvedAggregationMode({
      useCanonicalFinancialValues: form.useCanonicalFinancialValues,
      isStandardsKpi: form.isStandardsKpi,
      aggregationMode: form.aggregationMode,
      hasInitiatives: hasCreateInitiatives
    });
    if (
      !hasCreateInitiatives &&
      effectiveAggregationMode === "IndependentWeighted" &&
      form.assigneeUserIds.length === 0
    ) {
      const message = "Add at least one assignee in step 5 for independent weighted KPIs.";
      setError(message);
      setStatus({ kind: "error", message });
      return;
    }
    if (
      !hasCreateInitiatives &&
      effectiveAggregationMode !== "IndependentWeighted" &&
      !form.ownerUserId
    ) {
      const message = "Select a KPI owner in step 5.";
      setError(message);
      setStatus({ kind: "error", message });
      return;
    }
    setSaving(true);
    setError(null);
    setStatus({ kind: "loading", message: "Creating KPI line…" });
    try {
      const created = await apiJson<{ id: string }>("/api/kpis/corporate", {
        method: "POST",
        body: JSON.stringify({
          title: form.specificObjective.trim(),
          srNo: form.srNo.trim() || undefined,
          strategicObjective: selectedObjective.title,
          specificObjective: form.specificObjective.trim(),
          perspective: form.perspective,
          measure: form.measure,
          targetOutput: hasCreateInitiatives
            ? initiativesTargetOutputSum
            : capTargetOutputForMeasure(form.measure, Number(form.targetOutput || 0)),
          weight: resolveFormWeight(form.weight),
          fiscalYearId: form.fiscalYearId,
          owningDepartmentId: form.departmentId,
          applicabilityScope: "SelectedDepartments",
          applicableDepartmentIds: [form.departmentId],
          ...(hasCreateInitiatives ? emptyTeamPayload() : teamPayload(form)),
          useCanonicalFinancialValues: form.useCanonicalFinancialValues,
          aggregationMode: resolvedAggregationMode({
            useCanonicalFinancialValues: form.useCanonicalFinancialValues,
            isStandardsKpi: form.isStandardsKpi,
            aggregationMode: form.aggregationMode,
            hasInitiatives: hasCreateInitiatives
          }),
          isStandardsKpi: form.isStandardsKpi,
          standardsKpiKind: form.isStandardsKpi && form.standardsKpiKind ? form.standardsKpiKind : undefined,
          technicalCommitteeId: null,
          autoExpandDepartments: !hasCreateInitiatives
        })
      });

      if (hasCreateInitiatives) {
        for (const [idx, initiative] of createInitiativesToSave.entries()) {
          await apiJson(`/api/kpis/corporate/${created.id}/initiatives?deferCascade=1`, {
            method: "POST",
            body: JSON.stringify({
              title: initiative.title,
              details: initiative.details || undefined,
              targetOutput: capTargetOutputForMeasure(form.measure, Number(initiative.targetOutput || 0)),
              departmentId: form.departmentId || null,
              technicalCommitteeId: initiative.technicalCommitteeId || null,
              sortOrder: idx + 1,
              ...teamPayload(initiative)
            })
          });
        }
        await apiJson(`/api/kpis/corporate/${created.id}/initiatives/finalize-cascades`, {
          method: "POST"
        });
      }

      setForm((prev) => ({
        ...defaultForm(),
        fiscalYearId: prev.fiscalYearId,
        departmentId: prev.departmentId
      }));
      setInitiativeDrafts([]);
      setInitiativeForm(emptyInitiativeForm());
      await loadAll();
      const initiativeCount = createInitiativesToSave.length;
      setStatus({
        kind: "success",
        message:
          initiativeCount > 0
            ? `KPI line created with ${initiativeCount} initiative${initiativeCount === 1 ? "" : "s"}.`
            : "KPI line created."
      });
    } catch (e) {
      const message = (e as Error).message;
      setError(message);
      setStatus({ kind: "error", message });
    } finally {
      setSaving(false);
    }
  };

  const openEditModal = (row: CorporateKpiRow) => {
    if (!canManageKpis) return;
    const objective = objectives.find(
      (o) => o.title === row.strategicObjective && objectiveYearMap.get(o.id) === row.fiscalYearId
    );
    const realInitiatives = realInitiativesFor(row);
    const team = teamFromRow(row);
    setEditForm({
      srNo: row.srNo ?? "",
      fiscalYearId: row.fiscalYearId,
      perspective: row.perspective,
      strategicObjectiveId: objective?.id ?? "",
      specificObjective: row.specificObjective,
      weight: String(row.weight ?? ""),
      measure: row.measure,
      targetOutput: String(row.targetOutput ?? ""),
      departmentId: row.owningDepartment?.id ?? row.applicableDepartments?.[0]?.departmentId ?? "",
      ...team,
      aggregationMode: row.aggregationMode ?? "IndependentWeighted",
      useCanonicalFinancialValues: row.useCanonicalFinancialValues ?? false,
      isStandardsKpi: row.isStandardsKpi ?? false,
      standardsKpiKind: row.standardsKpiKind ?? "",
      technicalCommitteeId: row.technicalCommitteeId ?? row.technicalCommittee?.id ?? ""
    });
    setEditInitiatives(realInitiatives);
    setEditNewInitiative(emptyInitiativeForm());
    setInitiativeEdits(initiativeEditsFromRow(row));
    setBaselineInitiativeEdits(initiativeEditsFromRow(row));
    setEditInitiativesViewMode("cards");
    setEditInitiativeSearchDraft("");
    setEditInitiativeSearchApplied("");
    setEditError(null);
    setEditingRowId(row.id);
  };

  const syncEditInitiativesFromRow = (row: CorporateKpiRow) => {
    const edits = initiativeEditsFromRow(row);
    setEditInitiatives(realInitiativesFor(row));
    setInitiativeEdits(edits);
    setBaselineInitiativeEdits(edits);
  };

  const patchInitiativeEdit = async (
    corporateKpiId: string,
    initiativeId: string,
    draft: InitiativeEditDraft,
    departmentId: string | null,
    isStandardsKpi: boolean
  ) => {
    const title =
      isStandardsKpi && draft.technicalCommitteeId
        ? standardsInitiativeTitle(draft.technicalCommitteeId, technicalCommittees, draft.title.trim())
        : draft.title.trim();
    let team = sanitizeKpiTeam(draft);
    if (isStandardsKpi && draft.technicalCommitteeId && !team.ownerUserId) {
      team = sanitizeKpiTeam({
        ...team,
        ...tcManagerOwnerPatch(draft.technicalCommitteeId, technicalCommittees)
      });
    }
    const trimmedDetails = draft.details.trim();
    await apiJson(`/api/kpis/corporate/${corporateKpiId}/initiatives/${initiativeId}`, {
      method: "PATCH",
      body: JSON.stringify({
        title,
        ...(trimmedDetails ? { details: trimmedDetails } : { details: null }),
        targetOutput: capTargetOutputForMeasure(editForm.measure, Number(draft.targetOutput || 0)),
        departmentId,
        technicalCommitteeId: draft.technicalCommitteeId || null,
        ...teamPayload(team)
      })
    });
  };

  const saveAllInitiativeEdits = async (corporateKpiId: string, departmentId: string | null) => {
    const changed = editInitiatives.flatMap((item) => {
      const draft = initiativeEdits[item.id];
      const baseline = baselineInitiativeEdits[item.id];
      if (!draft || !baseline || initiativeEditDraftsEqual(draft, baseline)) {
        return [];
      }
      return [
        buildInitiativeBatchPayload(
          item,
          draft,
          departmentId,
          editForm.isStandardsKpi,
          editForm.measure as CorporateKpiRow["measure"],
          technicalCommittees
        )
      ];
    });
    if (changed.length === 0) return;
    await apiJson(`/api/kpis/corporate/${corporateKpiId}/initiatives/batch`, {
      method: "PATCH",
      body: JSON.stringify({ initiatives: changed })
    });
  };

  const closeEditModal = () => {
    setEditingRowId(null);
    setEditError(null);
  };

  const editObjectivesInSelectedYear = useMemo(() => {
    if (!editForm.fiscalYearId) return [] as StrategicObjective[];
    return objectives.filter((o) => objectiveYearMap.get(o.id) === editForm.fiscalYearId);
  }, [objectives, objectiveYearMap, editForm.fiscalYearId]);

  const hasEditInitiatives = editInitiatives.length > 0;

  const editInitiativesTargetSum = useMemo(() => {
    return rollupInitiativeTargets(
      editForm.measure,
      editInitiatives.map((item) => {
        const draft = initiativeEdits[item.id];
        return draft?.targetOutput ?? item.targetOutput ?? 0;
      })
    );
  }, [editInitiatives, initiativeEdits, editForm.measure]);

  const usedEditTcIds = useMemo(
    () => usedEditTechnicalCommitteeIds(editInitiatives, initiativeEdits),
    [editInitiatives, initiativeEdits]
  );
  const visibleEditInitiatives = useMemo(
    () =>
      sortInitiativesForDisplay(editInitiatives, {
        isStandardsKpi: editForm.isStandardsKpi,
        technicalCommittees
      }).filter((item) => {
        const draftTitle = initiativeEdits[item.id]?.title ?? item.title;
        return initiativeMatchesSearch(
          [
            draftTitle,
            resolveInitiativeTcCode(
              {
                title: draftTitle,
                technicalCommitteeId:
                  initiativeEdits[item.id]?.technicalCommitteeId ??
                  item.technicalCommitteeId ??
                  item.technicalCommittee?.id,
                technicalCommittee: item.technicalCommittee
              },
              technicalCommittees
            )
          ],
          editInitiativeSearchApplied
        );
      }),
    [
      editInitiatives,
      editForm.isStandardsKpi,
      technicalCommittees,
      initiativeEdits,
      editInitiativeSearchApplied
    ]
  );

  const addInitiativeToExistingKpi = async () => {
    if (!editingRowId) return;
    const draft = initiativeDraftFromForm(editNewInitiative, technicalCommittees, {
      isStandardsKpi: editForm.isStandardsKpi
    });
    if (!draft) {
      const message = editForm.isStandardsKpi
        ? "Select a technical committee or enter an initiative title."
        : "Enter an initiative title.";
      setEditError(message);
      setStatus({ kind: "error", message });
      return;
    }
    if (!draft.ownerUserId) {
      const independentWeighted =
        !editForm.isStandardsKpi &&
        resolvedAggregationMode({
          useCanonicalFinancialValues: editForm.useCanonicalFinancialValues,
          isStandardsKpi: editForm.isStandardsKpi,
          aggregationMode: editForm.aggregationMode,
          hasInitiatives: true
        }) === "IndependentWeighted";
      if (independentWeighted) {
        if (draft.assigneeUserIds.length === 0) {
          const message = "Add at least one assignee for this initiative.";
          setEditError(message);
          setStatus({ kind: "error", message });
          return;
        }
      } else {
        const message = "Select an initiative owner.";
        setEditError(message);
        setStatus({ kind: "error", message });
        return;
      }
    }
    if (editForm.isStandardsKpi && !draft.technicalCommitteeId) {
      const message = "Select a technical committee for this initiative.";
      setEditError(message);
      setStatus({ kind: "error", message });
      return;
    }
    if (editForm.isStandardsKpi && draft.technicalCommitteeId) {
      const alreadyUsed = editInitiatives.some(
        (row) =>
          (row.technicalCommitteeId ?? row.technicalCommittee?.id) === draft.technicalCommitteeId
      );
      if (alreadyUsed) {
        const message = duplicateTechnicalCommitteeMessage(draft.technicalCommitteeId, technicalCommittees);
        setEditError(message);
        setStatus({ kind: "error", message });
        return;
      }
    }
    const title = draft.title;
    if (!editForm.departmentId) {
      const message = "Select a parent department first.";
      setEditError(message);
      setStatus({ kind: "error", message });
      return;
    }
    setEditError(null);
    setStatus({ kind: "loading", message: "Adding initiative…" });
    try {
      await apiJson(`/api/kpis/corporate/${editingRowId}/initiatives`, {
        method: "POST",
        body: JSON.stringify({
          title: draft.title,
          details: draft.details || undefined,
          targetOutput: capTargetOutputForMeasure(editForm.measure, Number(draft.targetOutput || 0)),
          departmentId: editForm.departmentId || null,
          technicalCommitteeId: draft.technicalCommitteeId || null,
          sortOrder: editInitiatives.length + 1,
          ...teamPayload(draft)
        })
      });
      const refreshed = await refreshCorporateRows();
      const fresh = refreshed.find((r) => r.id === editingRowId);
      if (fresh) syncEditInitiativesFromRow(fresh);
      setEditNewInitiative(emptyInitiativeForm());
      setStatus({ kind: "success", message: `Initiative "${title}" added.` });
    } catch (e) {
      const message = (e as Error).message;
      setEditError(message);
      setStatus({ kind: "error", message });
    }
  };

  const saveExistingInitiative = async (initiativeId: string) => {
    if (!editingRowId) return;
    const draft = initiativeEdits[initiativeId];
    if (!draft) return;
    setSavingInitiativeId(initiativeId);
    setEditError(null);
    setStatus({ kind: "loading", message: "Saving initiative…" });
    try {
      await patchInitiativeEdit(
        editingRowId,
        initiativeId,
        draft,
        editForm.departmentId || null,
        editForm.isStandardsKpi
      );
      const refreshed = await refreshCorporateRows();
      const fresh = refreshed.find((row) => row.id === editingRowId);
      if (fresh) syncEditInitiativesFromRow(fresh);
      setStatus({ kind: "success", message: "Initiative updated." });
    } catch (e) {
      const message = (e as Error).message;
      setEditError(message);
      setStatus({ kind: "error", message });
    } finally {
      setSavingInitiativeId(null);
    }
  };

  const saveFlatInitiativeLine = async (line: FlatInitiativeLine) => {
    const draft = linesInlineDrafts[line.key] ?? {
      title: line.title,
      targetOutput: String(line.targetOutput)
    };
    const title = draft.title.trim();
    if (!title) {
      setStatus({ kind: "error", message: "Initiative title is required." });
      return;
    }
    setSavingLinesKey(line.key);
    setStatus({ kind: "loading", message: "Saving initiative…" });
    try {
      const team = teamFromRow(line.initiative);
      await apiJson(`/api/kpis/corporate/${line.corporateKpiId}/initiatives/${line.initiativeId}`, {
        method: "PATCH",
        body: JSON.stringify({
          title,
          targetOutput: capTargetOutputForMeasure(line.measure, Number(draft.targetOutput || 0)),
          departmentId:
            line.initiative.departmentId ??
            line.parentRow.owningDepartment?.id ??
            line.parentRow.applicableDepartments?.[0]?.departmentId ??
            null,
          technicalCommitteeId:
            line.initiative.technicalCommitteeId ?? line.initiative.technicalCommittee?.id ?? null,
          details: line.initiative.details ?? null,
          ...teamPayload(team)
        })
      });
      await refreshCorporateRows();
      setLinesInlineDrafts((prev) => {
        const next = { ...prev };
        delete next[line.key];
        return next;
      });
      setStatus({ kind: "success", message: "Initiative updated." });
    } catch (err) {
      setStatus({
        kind: "error",
        message: err instanceof Error ? err.message : "Failed to save initiative."
      });
    } finally {
      setSavingLinesKey(null);
    }
  };

  const removeInitiativeFromExistingKpi = async (initiativeId: string) => {
    if (!editingRowId) return;
    const removedTitle = editInitiatives.find((i) => i.id === initiativeId)?.title ?? "Initiative";
    setEditError(null);
    setStatus({ kind: "loading", message: "Removing initiative…" });
    try {
      await apiDelete(`/api/kpis/corporate/${editingRowId}/initiatives/${initiativeId}`);
      setEditInitiatives((prev) => prev.filter((i) => i.id !== initiativeId));
      setInitiativeEdits((prev) => {
        const next = { ...prev };
        delete next[initiativeId];
        return next;
      });
      await refreshCorporateRows();
      setStatus({ kind: "success", message: `"${removedTitle}" removed.` });
    } catch (e) {
      const message = (e as Error).message;
      setEditError(message);
      setStatus({ kind: "error", message });
    }
  };

  const submitEditKpi = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingRowId) return;
    const objective = objectives.find((o) => o.id === editForm.strategicObjectiveId);
    if (!objective) {
      const message = "Select a strategic objective.";
      setEditError(message);
      setStatus({ kind: "error", message });
      return;
    }
    if (initiativeDraftFromForm(editNewInitiative, technicalCommittees, { isStandardsKpi: editForm.isStandardsKpi })) {
      const message = 'Click "Add initiative" to save the new initiative draft, or clear those fields before saving the KPI line.';
      setEditError(message);
      setStatus({ kind: "error", message });
      return;
    }
    setEditSaving(true);
    setEditError(null);
    setStatus({ kind: "loading", message: "Saving KPI line…" });
    try {
      if (hasEditInitiatives) {
        await saveAllInitiativeEdits(editingRowId, editForm.departmentId || null);
      }
      await apiJson(`/api/kpis/corporate/${editingRowId}`, {
        method: "PATCH",
        body: JSON.stringify({
          title: editForm.specificObjective.trim(),
          srNo: editForm.srNo.trim() || undefined,
          strategicObjective: objective.title,
          specificObjective: editForm.specificObjective.trim(),
          perspective: editForm.perspective,
          measure: editForm.measure,
          targetOutput: hasEditInitiatives
            ? editInitiativesTargetSum
            : capTargetOutputForMeasure(editForm.measure, Number(editForm.targetOutput || 0)),
          weight: resolveFormWeight(editForm.weight),
          fiscalYearId: editForm.fiscalYearId,
          owningDepartmentId: editForm.departmentId || null,
          ...(hasEditInitiatives ? {} : teamPayload(editForm)),
          useCanonicalFinancialValues: editForm.useCanonicalFinancialValues,
          aggregationMode: resolvedAggregationMode({
            useCanonicalFinancialValues: editForm.useCanonicalFinancialValues,
            isStandardsKpi: editForm.isStandardsKpi,
            aggregationMode: editForm.aggregationMode,
            hasInitiatives: hasEditInitiatives
          }),
          isStandardsKpi: editForm.isStandardsKpi,
          standardsKpiKind:
            editForm.isStandardsKpi && editForm.standardsKpiKind ? editForm.standardsKpiKind : undefined,
          technicalCommitteeId: null
        })
      });
      closeEditModal();
      await refreshCorporateRows();
      setStatus({
        kind: "success",
        message: "KPI line updated."
      });
    } catch (err) {
      const message = (err as Error).message;
      setEditError(message);
      setStatus({ kind: "error", message });
    } finally {
      setEditSaving(false);
    }
  };

  const openDeleteModal = (row: CorporateKpiRow) => {
    if (!canManageKpis) return;
    setDeletingRow(row);
  };

  const closeDeleteModal = () => {
    setDeletingRow(null);
  };

  const confirmDeleteKpi = async () => {
    if (!deletingRow) return;
    if (!canManageKpis) return;
    setDeleting(true);
    setError(null);
    setStatus({ kind: "loading", message: "Deleting KPI line…" });
    try {
      await apiDelete(`/api/kpis/corporate/${deletingRow.id}`);
      const deletedTitle = deletingRow.specificObjective;
      setDeletingRow(null);
      await loadAll();
      setStatus({ kind: "success", message: `KPI line "${deletedTitle}" deleted.` });
    } catch (err) {
      const message = (err as Error).message;
      setError(message);
      setStatus({ kind: "error", message });
    } finally {
      setDeleting(false);
    }
  };

  const statusVisible = crudStatus.kind !== "idle";

  if (loading) {
    return <p className="text-sm text-slate-600">Loading corporate KPI workspace...</p>;
  }

  return (
    <div className="space-y-5">
      {statusVisible ? (
        <div className="fixed right-4 top-4 z-50 max-w-sm" role="status" aria-live="polite">
          <div
            className={`flex items-start gap-3 rounded-lg border px-4 py-3 shadow-lg transition ${
              crudStatus.kind === "loading"
                ? "border-blue-200 bg-blue-50"
                : crudStatus.kind === "success"
                  ? "border-emerald-200 bg-emerald-50"
                  : "border-rose-200 bg-rose-50"
            }`}
          >
            <div className="mt-0.5">
              {crudStatus.kind === "loading" ? (
                <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
              ) : crudStatus.kind === "success" ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <AlertCircle className="h-4 w-4 text-rose-600" />
              )}
            </div>
            <div className="min-w-0 flex-1 text-sm">
              <p
                className={`font-medium ${
                  crudStatus.kind === "loading"
                    ? "text-blue-900"
                    : crudStatus.kind === "success"
                      ? "text-emerald-900"
                      : "text-rose-900"
                }`}
              >
                {crudStatus.kind === "loading" ? "Working…" : crudStatus.kind === "success" ? "Success" : "Error"}
              </p>
              <p
                className={`mt-0.5 break-words ${
                  crudStatus.kind === "loading"
                    ? "text-blue-700"
                    : crudStatus.kind === "success"
                      ? "text-emerald-700"
                      : "text-rose-700"
                }`}
              >
                {crudStatus.message}
              </p>
            </div>
            {crudStatus.kind !== "loading" ? (
              <button
                type="button"
                onClick={() => setStatus({ kind: "idle" })}
                aria-label="Dismiss notification"
                className="rounded text-slate-500 transition hover:text-slate-700"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Balanced scorecard</p>
            <h1 className="mt-1 text-2xl font-semibold text-slate-900">Corporate Card — Plan</h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-600">
              Set corporate KPI lines, weights, and initiatives. Targets cascade to department and individual cards.
            </p>
          </div>
          <label className="shrink-0 text-sm lg:pt-6">
            <span className="mb-1 block font-medium text-slate-700">Fiscal year</span>
            <select
              className="w-full min-w-[10rem] rounded-md border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm"
              value={viewFiscalYearId}
              onChange={(e) => setViewFiscalYearId(e.target.value)}
            >
              {fiscalYears.map((fy) => (
                <option key={fy.id} value={fy.id}>
                  FY {fy.year}
                  {fy.isActive ? " (active)" : ""}
                </option>
              ))}
            </select>
          </label>
        </div>
        <ScorecardWorkspaceNav level="corporate" mode="plan" className="mt-5" />
        <CascadeHelpCallout variant="plan" />
      </section>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Workspace summary</h2>
        <p className="mt-1 text-sm text-slate-600">Totals for the selected fiscal year.</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">KPI lines</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{workspaceTotals.lines}</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Total weight</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{workspaceTotals.totalWeight}</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Initiatives</p>
            <p className="mt-1 text-2xl font-semibold tabular-nums text-slate-900">{workspaceTotals.initiatives}</p>
          </div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {perspectiveWeightSummary.map((item) => (
            <div
              key={item.perspective}
              className={`rounded-lg border border-slate-200 border-l-4 bg-white px-3 py-2.5 ${perspectiveAccent[item.perspective]}`}
            >
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                {perspectiveShortLabels[item.perspective]}
              </p>
              <p className="mt-1 text-sm text-slate-700">
                {item.lines} line{item.lines === 1 ? "" : "s"} · weight {item.actual}
              </p>
              <p className="text-xs text-slate-500">Target distribution: {item.target}%</p>
            </div>
          ))}
        </div>
      </section>

      {canManageKpis ? (
        <section className="overflow-hidden rounded-xl border-2 border-sky-500 bg-white shadow-md ring-2 ring-sky-100">
          <button
            type="button"
            className="flex w-full items-center justify-between gap-3 border-b border-sky-200 bg-sky-50 px-5 py-4 text-left hover:bg-sky-100/80"
            onClick={() => setCreateFormOpen((open) => !open)}
            aria-expanded={createFormOpen}
          >
            <div>
              <h2 className="text-lg font-semibold text-slate-900">Create KPI line</h2>
              <p className="mt-0.5 text-sm text-slate-600">
                Work through each step — placement, strategy, targets, cascade, then people and initiatives.
              </p>
            </div>
            {createFormOpen ? (
              <ChevronDown className="h-5 w-5 shrink-0 text-slate-500" />
            ) : (
              <Plus className="h-5 w-5 shrink-0 text-slate-500" />
            )}
          </button>

          {createFormOpen ? (
            <div className="border-t border-sky-100 bg-sky-50/40 px-5 py-5">
              {error ? <p className="mb-4 text-sm text-rose-700">{error}</p> : null}
              <form onSubmit={onSubmit} onKeyDown={preventImplicitSubmit} className="space-y-4">
                <FormSection
                  step={1}
                  title="Placement"
                  description="Where this KPI sits on the corporate scorecard."
                >
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <label className="text-sm">
                      <FieldLabel required>Fiscal year</FieldLabel>
                      <select
                        className={formFieldClass}
                        value={form.fiscalYearId}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, fiscalYearId: e.target.value, strategicObjectiveId: "" }))
                        }
                        required
                      >
                        <option value="">Select fiscal year</option>
                        {fiscalYears.map((fy) => (
                          <option key={fy.id} value={fy.id}>
                            FY {fy.year}
                            {fy.isActive ? " (active)" : ""}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm">
                      <FieldLabel required>Quadrant</FieldLabel>
                      <select
                        className={formFieldClass}
                        value={form.perspective}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, perspective: e.target.value as NewKpiForm["perspective"] }))
                        }
                        required
                      >
                        <option value="">Select quadrant</option>
                        {Object.entries(perspectiveLabels).map(([value, label]) => (
                          <option key={value} value={value}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-sm">
                      <FieldLabel>SR No.</FieldLabel>
                      <input
                        className={formFieldClass}
                        value={form.srNo}
                        onChange={(e) => setForm((prev) => ({ ...prev, srNo: e.target.value }))}
                        placeholder="e.g. 1.1"
                      />
                    </label>
                    <label className="text-sm">
                      <FieldLabel required>Owning department</FieldLabel>
                      <select
                        className={formFieldClass}
                        value={form.departmentId}
                        onChange={(e) => setForm((prev) => ({ ...prev, departmentId: e.target.value }))}
                        required
                      >
                        <option value="">Select department</option>
                        {departments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </FormSection>

                <FormSection
                  step={2}
                  title="Strategy linkage"
                  description="Connect the KPI to the strategic plan hierarchy."
                >
                  <label className="block text-sm">
                    <FieldLabel required>Strategic objective</FieldLabel>
                    <select
                      className={formFieldClass}
                      value={form.strategicObjectiveId}
                      onChange={(e) => setForm((prev) => ({ ...prev, strategicObjectiveId: e.target.value }))}
                      required
                    >
                      <option value="">Select strategic objective</option>
                      {objectivesInSelectedYear.map((o) => (
                        <option key={o.id} value={o.id}>
                          {o.title}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="block text-sm">
                    <FieldLabel required>Performance indicator</FieldLabel>
                    <textarea
                      className={`${formFieldClass} min-h-20`}
                      value={form.specificObjective}
                      onChange={(e) => setForm((prev) => ({ ...prev, specificObjective: e.target.value }))}
                      placeholder="Specific objective / performance indicator text"
                      required
                    />
                  </label>
                </FormSection>

                <FormSection
                  step={3}
                  title="Targets & measurement"
                  description="How the KPI is measured and weighted. Target output auto-sums when initiatives are added."
                >
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="text-sm">
                      <FieldLabel required>Measure</FieldLabel>
                      <select
                        className={formFieldClass}
                        value={form.measure}
                        onChange={(e) =>
                          setForm((prev) => ({ ...prev, measure: e.target.value as NewKpiForm["measure"] }))
                        }
                        required
                      >
                        <option value="">Select measure</option>
                        <option value="Number">Number</option>
                        <option value="Percentage">Percentage</option>
                        <option value="Currency">Currency</option>
                      </select>
                    </label>
                    <label className="text-sm">
                      <FieldLabel required>Weight</FieldLabel>
                      <input
                        className={formFieldClass}
                        type="number"
                        min={0.1}
                        max={100}
                        step="any"
                        placeholder="1"
                        value={form.weight}
                        onChange={(e) => setForm((prev) => ({ ...prev, weight: e.target.value }))}
                      />
                    </label>
                    <label className="text-sm">
                      <FieldLabel required={!hasCreateInitiatives}>Target output</FieldLabel>
                      <input
                        className={`${formFieldClass} disabled:bg-slate-100`}
                        type="number"
                        min={0}
                        max={isPercentageMeasure(form.measure) ? MAX_PERCENTAGE_MEASURE_VALUE : undefined}
                        step="any"
                        value={displayedCreateTargetOutput}
                        onChange={(e) => setForm((prev) => ({ ...prev, targetOutput: e.target.value }))}
                        disabled={hasCreateInitiatives}
                        required={!hasCreateInitiatives}
                      />
                      {hasCreateInitiatives ? (
                        <span className="mt-1 block text-[11px] text-slate-500">
                          {isPercentageMeasure(form.measure)
                            ? "Averaged from initiatives below."
                            : "Summed from initiatives below."}
                        </span>
                      ) : null}
                    </label>
                  </div>
                  <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
                    Parent target:{" "}
                    <strong className="tabular-nums">
                      {hasCreateInitiatives ? initiativesTargetOutputSum : Number(form.targetOutput || 0)}
                    </strong>{" "}
                    {form.measure || "units"}
                    {hasCreateInitiatives ? (
                      <span className="mt-1 block text-xs text-slate-500">
                        Auto-calculated from initiative targets.
                      </span>
                    ) : (
                      <span className="mt-1 block text-xs text-slate-500">
                        Enter manually when there are no child initiatives.
                      </span>
                    )}
                  </div>
                </FormSection>

                <FormSection
                  step={4}
                  title="Cascade rules"
                  description="How performance rolls up from department and individual cards."
                >
                  <label className="block text-sm">
                    <FieldLabel>Aggregation mode</FieldLabel>
                    <select
                      className={formFieldClass}
                      value={resolvedAggregationMode({
                        useCanonicalFinancialValues: form.useCanonicalFinancialValues,
                        isStandardsKpi: form.isStandardsKpi,
                        aggregationMode: form.aggregationMode,
                        hasInitiatives: hasCreateInitiatives
                      })}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          aggregationMode: e.target.value as KpiAggregationMode
                        }))
                      }
                      disabled={form.useCanonicalFinancialValues || form.isStandardsKpi}
                    >
                      {KPI_AGGREGATION_MODES.map((mode) => (
                        <option key={mode} value={mode}>
                          {aggregationModeLabel[mode]}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-xs text-slate-500">
                      {aggregationModeHelp[
                        resolvedAggregationMode({
                          useCanonicalFinancialValues: form.useCanonicalFinancialValues,
                          isStandardsKpi: form.isStandardsKpi,
                          aggregationMode: form.aggregationMode,
                          hasInitiatives: hasCreateInitiatives
                        })
                      ]}
                    </p>
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-800">
                    <input
                      type="checkbox"
                      checked={form.useCanonicalFinancialValues}
                      onChange={(e) =>
                        setForm((prev) => ({
                          ...prev,
                          useCanonicalFinancialValues: e.target.checked
                        }))
                      }
                    />
                    Use canonical financial month values (finance SSOT)
                  </label>
                  {form.useCanonicalFinancialValues && !form.isStandardsKpi ? (
                    <p className="text-xs text-slate-600">
                      Add budget-line initiatives below (e.g. Salaries, Other expenditure, donor project lines).
                      Initiative targets sum to the parent; finance loads monthly actuals per line and the parent
                      total is the sum.
                    </p>
                  ) : null}
                  <div className="rounded-md border border-indigo-100 bg-indigo-50/40 p-3 space-y-3">
                    <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-800">
                      <input
                        type="checkbox"
                        checked={form.isStandardsKpi}
                        onChange={(e) =>
                          setForm((prev) => ({
                            ...prev,
                            isStandardsKpi: e.target.checked,
                            ...(e.target.checked ? { aggregationMode: "SharedOutcome" as const } : {})
                          }))
                        }
                      />
                      Standards development KPI (one parent, TCs as initiatives)
                    </label>
                    {form.isStandardsKpi ? (
                      <div className="space-y-2 border-t border-indigo-100 pt-3">
                        <label className="block text-sm">
                          <FieldLabel required>Standards kind</FieldLabel>
                          <select
                            className={formFieldClass}
                            value={form.standardsKpiKind}
                            onChange={(e) =>
                              setForm((prev) => ({
                                ...prev,
                                standardsKpiKind: e.target.value as NewKpiForm["standardsKpiKind"]
                              }))
                            }
                            required
                          >
                            <option value="">Select kind</option>
                            <option value="PipelineStatus">Pipeline status (stages 0–6)</option>
                            <option value="SectorDeliverables">Sector deliverables (published)</option>
                          </select>
                        </label>
                        <p className="text-xs text-slate-600">
                          Add one initiative per technical committee in step 6. The parent KPI rolls up all TC lines.
                        </p>
                      </div>
                    ) : null}
                  </div>
                </FormSection>

                <FormSection
                  step={5}
                  title="Line responsibility"
                  description={
                    hasCreateInitiatives
                      ? form.isStandardsKpi
                        ? "Skipped — set the TC manager as owner on each initiative in step 6."
                        : resolvedAggregationMode({
                              useCanonicalFinancialValues: form.useCanonicalFinancialValues,
                              isStandardsKpi: form.isStandardsKpi,
                              aggregationMode: form.aggregationMode,
                              hasInitiatives: hasCreateInitiatives
                            }) === "IndependentWeighted"
                          ? "Skipped — assign people on each initiative in step 6."
                          : "Skipped — this KPI uses initiatives. Set owner, supervisor, and assignees on each initiative in step 6."
                      : resolvedAggregationMode({
                            useCanonicalFinancialValues: form.useCanonicalFinancialValues,
                            isStandardsKpi: form.isStandardsKpi,
                            aggregationMode: form.aggregationMode,
                            hasInitiatives: hasCreateInitiatives
                          }) === "IndependentWeighted"
                        ? "Assignees only — each person enters their own months. Manager and CEO cards average assignee performance."
                        : "One owner enters performance. Assignees contribute. The supervisor sees automatic roll-up on their card."
                  }
                >
                  {hasCreateInitiatives ? (
                    <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-3 text-sm text-slate-600">
                      Parent-line responsibility is not saved when initiatives are present. Remove all initiatives below to
                      assign people at the KPI level.
                    </div>
                  ) : (
                    <KpiTeamFieldsEditor
                      team={form}
                      users={users}
                      assigneesOnly={
                        resolvedAggregationMode({
                          useCanonicalFinancialValues: form.useCanonicalFinancialValues,
                          isStandardsKpi: form.isStandardsKpi,
                          aggregationMode: form.aggregationMode,
                          hasInitiatives: hasCreateInitiatives
                        }) === "IndependentWeighted"
                      }
                      onChange={(patch) => setForm((prev) => ({ ...prev, ...patch }))}
                      onOpenAssigneePicker={() =>
                        openUserPicker("KPI assignees", form.assigneeUserIds, (assigneeUserIds) =>
                          setForm((prev) => ({ ...prev, assigneeUserIds }))
                        )
                      }
                    />
                  )}
                </FormSection>

                <FormSection
                  step={6}
                  title="Initiatives"
                  description={
                    form.isStandardsKpi
                      ? "One initiative per technical committee. The TC manager from Setup is pre-filled as owner and becomes the process owner on the Individual Card after cascade."
                      : form.useCanonicalFinancialValues
                        ? "Budget line items that partition the parent target (e.g. Salaries USD 357,280 + Other expenditure USD 426,358 = parent total). Finance loads canonical actuals per line."
                        : "Optional child lines that cascade to individuals. Each has its own target, owner, supervisor, and assignees."
                  }
                >
                  <div className="grid gap-3 lg:grid-cols-2">
                    {form.isStandardsKpi ? (
                      <label className="text-sm">
                        <FieldLabel required>Technical committee</FieldLabel>
                        <select
                          className={formFieldClass}
                          value={initiativeForm.technicalCommitteeId}
                          onChange={(e) => {
                            const tcId = e.target.value;
                            const tc = technicalCommittees.find((row) => row.id === tcId);
                            setInitiativeForm((prev) =>
                              sanitizeKpiTeam({
                                ...prev,
                                technicalCommitteeId: tcId,
                                title: tc ? tcInitiativeTitle(tc) : "",
                                ...(tcId ? tcManagerOwnerPatch(tcId, technicalCommittees) : {})
                              })
                            );
                          }}
                        >
                          <option value="">Select TC</option>
                          {technicalCommittees
                            .filter(
                              (tc) =>
                                !usedCreateTcIds.has(tc.id) || tc.id === initiativeForm.technicalCommitteeId
                            )
                            .map((tc) => (
                            <option key={tc.id} value={tc.id}>
                              {tc.code} — {tc.name}
                              {tc.tcManager?.name ? ` (${tc.tcManager.name})` : ""}
                            </option>
                          ))}
                        </select>
                        {initiativeForm.technicalCommitteeId ? (
                          <p className="mt-1 text-xs text-slate-600">
                            TC manager from Setup:{" "}
                            {tcManagerSetupLabel(
                              technicalCommittees.find((row) => row.id === initiativeForm.technicalCommitteeId)
                            ) ?? "Not assigned yet — set the manager in Setup first."}
                          </p>
                        ) : null}
                      </label>
                    ) : null}
                    <label className="text-sm">
                      <FieldLabel>Initiative title</FieldLabel>
                      <input
                        className={`${formFieldClass}${form.isStandardsKpi ? " bg-slate-50 text-slate-700" : ""}`}
                        value={initiativeForm.title}
                        onChange={(e) => setInitiativeForm((prev) => ({ ...prev, title: e.target.value }))}
                        readOnly={form.isStandardsKpi}
                        placeholder={
                          form.isStandardsKpi
                            ? "Set automatically from the technical committee"
                            : form.useCanonicalFinancialValues
                              ? "e.g. Salaries and allowances"
                              : "Initiative title"
                        }
                      />
                    </label>
                    {!form.isStandardsKpi ? (
                      <label className="text-sm lg:col-span-2">
                        <FieldLabel>Breakdown notes (optional)</FieldLabel>
                        <textarea
                          className={formFieldClass}
                          rows={2}
                          value={initiativeForm.details}
                          onChange={(e) => setInitiativeForm((prev) => ({ ...prev, details: e.target.value }))}
                          placeholder="e.g. Salaries USD 357,280; Other expenditure USD 426,358"
                        />
                      </label>
                    ) : null}
                    <label className="text-sm">
                      <FieldLabel>Initiative target</FieldLabel>
                      <input
                        className={formFieldClass}
                        type="number"
                        min={0}
                        max={isPercentageMeasure(form.measure) ? MAX_PERCENTAGE_MEASURE_VALUE : undefined}
                        step="any"
                        value={initiativeForm.targetOutput}
                        onChange={(e) => setInitiativeForm((prev) => ({ ...prev, targetOutput: e.target.value }))}
                      />
                    </label>
                    <div className="lg:col-span-2 rounded-md border border-indigo-100 bg-indigo-50/40 p-3">
                      <p className="mb-3 text-xs font-medium text-indigo-900">Initiative responsibility (step 6)</p>
                      <KpiTeamFieldsEditor
                        variant="initiative"
                        team={initiativeForm}
                        users={users}
                        assigneesOnly={
                          !form.isStandardsKpi &&
                          resolvedAggregationMode({
                            useCanonicalFinancialValues: form.useCanonicalFinancialValues,
                            isStandardsKpi: form.isStandardsKpi,
                            aggregationMode: form.aggregationMode,
                            hasInitiatives: true
                          }) === "IndependentWeighted"
                        }
                        onChange={(patch) => setInitiativeForm((prev) => ({ ...prev, ...patch }))}
                        onOpenAssigneePicker={() =>
                          openUserPicker("Initiative assignees", initiativeForm.assigneeUserIds, (assigneeUserIds) =>
                            setInitiativeForm((prev) => ({ ...prev, assigneeUserIds }))
                          )
                        }
                      />
                    </div>
                  </div>
                  <InitiativesViewToolbar
                    viewMode={createInitiativesViewMode}
                    onViewModeChange={setCreateInitiativesViewMode}
                    searchDraft={createInitiativeSearchDraft}
                    onSearchDraftChange={setCreateInitiativeSearchDraft}
                    appliedSearch={createInitiativeSearchApplied}
                    onSearch={() => setCreateInitiativeSearchApplied(createInitiativeSearchDraft)}
                    onClearSearch={() => {
                      setCreateInitiativeSearchDraft("");
                      setCreateInitiativeSearchApplied("");
                    }}
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
                      onClick={addInitiativeDraft}
                    >
                      Add initiative
                    </button>
                    {form.isStandardsKpi && technicalCommittees.length > 0 ? (
                      <button
                        type="button"
                        className="rounded-md border border-indigo-300 bg-white px-3 py-2 text-sm font-medium text-indigo-800 hover:bg-indigo-50"
                        onClick={addAllTechnicalCommitteeInitiatives}
                      >
                        Add all committees
                      </button>
                    ) : null}
                  </div>
                  {createInitiativesToSave.length > 0 ? (
                    createInitiativesViewMode === "lines" ? (
                      <div className="overflow-hidden rounded-md border border-slate-200">
                        <table className="w-full text-left text-sm">
                          <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                            <tr>
                              {form.isStandardsKpi ? <th className="px-3 py-2 font-semibold">TC</th> : null}
                              <th className="px-3 py-2 font-semibold">Initiative</th>
                              <th className="px-3 py-2 font-semibold">Target</th>
                              <th className="px-3 py-2 font-semibold">Responsible</th>
                              <th className="px-3 py-2 font-semibold" />
                            </tr>
                          </thead>
                          <tbody>
                            {visibleCreateInitiatives.map((item) => (
                              <tr key={item.id} className="border-t border-slate-100">
                                {form.isStandardsKpi ? (
                                  <td className="px-3 py-2 tabular-nums text-slate-700">
                                    {technicalCommittees.find((tc) => tc.id === item.technicalCommitteeId)?.code ?? "—"}
                                  </td>
                                ) : null}
                                <td className="px-3 py-2 align-top text-slate-900">{item.title}</td>
                                <td className="px-3 py-2 align-top tabular-nums text-slate-700">{item.targetOutput || "0"}</td>
                                <td className="px-3 py-2 align-top text-slate-700">
                                  <ResponsibilitySummary
                                    responsibility={resolveResponsibilityFromTeam(item, users)}
                                  />
                                </td>
                                <td className="px-3 py-2 text-right">
                                  <button
                                    type="button"
                                    className="text-xs font-medium text-rose-700 hover:text-rose-900"
                                    onClick={() => removeInitiativeDraftById(item.id)}
                                  >
                                    Remove
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <ul className="space-y-2">
                        {visibleCreateInitiatives.map((item) => (
                          <li key={item.id} className="rounded-md border border-slate-200 bg-white p-3 text-sm">
                            <p className="font-medium text-slate-900">{item.title}</p>
                            <p className="mt-1 text-xs text-slate-600">Target: {item.targetOutput || "0"}</p>
                            <div className="mt-2">
                              <ResponsibilitySummary responsibility={resolveResponsibilityFromTeam(item, users)} />
                            </div>
                            <button
                              type="button"
                              className="mt-2 text-xs font-medium text-rose-700 hover:text-rose-900"
                              onClick={() => removeInitiativeDraftById(item.id)}
                            >
                              Remove
                            </button>
                          </li>
                        ))}
                      </ul>
                    )
                  ) : (
                    <p className="text-xs text-slate-500">No initiatives added yet — optional for standalone KPIs.</p>
                  )}
                </FormSection>

                <div className="flex flex-wrap items-center justify-end gap-3 border-t border-sky-200 pt-4">
                  <button
                    type="button"
                    className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50"
                    onClick={() => setCreateFormOpen(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                    disabled={saving}
                  >
                    {saving ? "Saving..." : "Create KPI line"}
                  </button>
                </div>
              </form>
            </div>
          ) : null}
        </section>
      ) : (
        <p className="rounded-xl border border-slate-200 bg-white px-5 py-4 text-sm text-slate-600 shadow-sm">
          View-only mode. Only System Admin, CEO, and Manager roles can create, edit, or delete corporate KPI lines.
        </p>
      )}

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 bg-slate-50 px-5 py-4">
          <h2 className="text-lg font-semibold text-slate-900">
            {pageInitiativesViewMode === "lines" ? "Initiatives — Lines view" : "KPI lines by perspective"}
          </h2>
          <p className="mt-0.5 text-sm text-slate-600">
            {pageInitiativesViewMode === "lines"
              ? "Full-width Excel-style list of initiatives for the selected fiscal year. Edit title and target inline, or open Edit for ownership."
              : "Existing lines grouped by BSC quadrant. Expand initiatives inline or use Edit for changes."}
          </p>
          <InitiativesViewToolbar
            className="mt-4"
            viewMode={pageInitiativesViewMode}
            onViewModeChange={setPageInitiativesViewMode}
            searchDraft={pageInitiativeSearchDraft}
            onSearchDraftChange={setPageInitiativeSearchDraft}
            appliedSearch={pageInitiativeSearchApplied}
            onSearch={() => setPageInitiativeSearchApplied(pageInitiativeSearchDraft)}
            onClearSearch={() => {
              setPageInitiativeSearchDraft("");
              setPageInitiativeSearchApplied("");
            }}
          />
        </div>

        {pageInitiativesViewMode === "lines" ? (
          <div className="w-full p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] table-fixed text-left text-sm">
                <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-2.5 font-semibold">TC</th>
                    <th className="px-3 py-2.5 font-semibold">Initiative</th>
                    <th className="px-3 py-2.5 font-semibold">Target</th>
                    <th className="px-3 py-2.5 font-semibold">Parent KPI</th>
                    <th className="px-3 py-2.5 font-semibold">Department</th>
                    <th className="px-3 py-2.5 font-semibold">Responsible</th>
                    {canManageKpis ? <th className="px-3 py-2.5 font-semibold">Actions</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {flatInitiativeLines.length === 0 ? (
                    <tr>
                      <td className="px-3 py-6 text-slate-500" colSpan={canManageKpis ? 7 : 6}>
                        No initiatives match the current fiscal year / search.
                      </td>
                    </tr>
                  ) : (
                    flatInitiativeLines.map((line) => {
                      const draft = linesInlineDrafts[line.key] ?? {
                        title: line.title,
                        targetOutput: String(line.targetOutput)
                      };
                      const dirty =
                        draft.title !== line.title || draft.targetOutput !== String(line.targetOutput);
                      return (
                        <tr key={line.key} className="border-b border-slate-100 align-top hover:bg-slate-50/60">
                          <td className="px-3 py-2 tabular-nums text-slate-700">{line.tcCode || "—"}</td>
                          <td className="px-3 py-2">
                            {canManageKpis ? (
                              <input
                                className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                                value={draft.title}
                                disabled={line.isStandardsKpi}
                                onChange={(event) =>
                                  setLinesInlineDrafts((prev) => ({
                                    ...prev,
                                    [line.key]: { ...draft, title: event.target.value }
                                  }))
                                }
                              />
                            ) : (
                              <span className="font-medium text-slate-900">{line.title}</span>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            {canManageKpis ? (
                              <input
                                type="number"
                                min={0}
                                step="any"
                                className="w-24 rounded-md border border-slate-300 px-2 py-1.5 text-sm tabular-nums"
                                value={draft.targetOutput}
                                onChange={(event) =>
                                  setLinesInlineDrafts((prev) => ({
                                    ...prev,
                                    [line.key]: { ...draft, targetOutput: event.target.value }
                                  }))
                                }
                              />
                            ) : (
                              <span className="tabular-nums text-slate-800">{line.targetOutput}</span>
                            )}
                          </td>
                          <td className="break-words px-3 py-2 text-slate-700">{line.parentLabel}</td>
                          <td className="break-words px-3 py-2 text-slate-700">{line.departmentName}</td>
                          <td className="break-words px-3 py-2 text-slate-700">
                            <ResponsibilitySummary
                              responsibility={resolveResponsibility(line.initiative, users)}
                            />
                          </td>
                          {canManageKpis ? (
                            <td className="px-3 py-2">
                              <div className="inline-flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                                  disabled={!dirty || savingLinesKey === line.key}
                                  onClick={() => void saveFlatInitiativeLine(line)}
                                >
                                  {savingLinesKey === line.key ? "Saving…" : "Save"}
                                </button>
                                <button
                                  type="button"
                                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50"
                                  onClick={() => openEditModal(line.parentRow)}
                                >
                                  Edit
                                </button>
                              </div>
                            </td>
                          ) : null}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
        <div className="space-y-4 p-5">
          {(Object.keys(perspectiveLabels) as Perspective[]).map((perspective) => {
            const rowsForPerspective = filteredRowsByPerspective.get(perspective) ?? [];
            return (
              <article
                key={perspective}
                className={`overflow-hidden rounded-lg border border-slate-200 border-l-4 bg-white ${perspectiveAccent[perspective]}`}
              >
                <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50/80 px-4 py-3">
                  <div>
                    <h3 className="font-semibold text-slate-900">{perspectiveLabels[perspective]}</h3>
                    <p className="text-xs text-slate-500">
                      Target weight share {perspectiveTargetWeights[perspective]}%
                    </p>
                  </div>
                  <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200">
                    {rowsForPerspective.length} line{rowsForPerspective.length === 1 ? "" : "s"}
                  </span>
                </header>
                {rowsForPerspective.length === 0 ? (
                  <p className="px-4 py-6 text-sm text-slate-500">
                    No KPI lines in this perspective for the selected fiscal year.
                  </p>
                ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[1320px] table-fixed text-left text-sm">
                    <colgroup>
                      <col className="w-10" />
                      <col className="w-14" />
                      <col className="w-[18rem]" />
                      <col className="w-[24rem]" />
                      <col className="w-[11rem]" />
                      <col className="w-14" />
                      <col className="w-20" />
                      <col className="w-16" />
                      <col className="w-24" />
                      <col className="w-36" />
                      <col className="w-24" />
                      {canManageKpis ? <col className="w-24" /> : null}
                    </colgroup>
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                      <tr>
                        <th className="px-3 py-2.5 text-left font-semibold">No.</th>
                        <th className="px-3 py-2.5 text-left font-semibold">SR</th>
                        <th className="px-3 py-2.5 text-left font-semibold">Strategic objective</th>
                        <th className="px-3 py-2.5 text-left font-semibold">Specific objective / indicator</th>
                        <th className="px-3 py-2.5 text-left font-semibold">Department</th>
                        <th className="px-3 py-2.5 text-left font-semibold">Wt.</th>
                        <th className="px-3 py-2.5 text-left font-semibold">Measure</th>
                        <th className="px-3 py-2.5 text-left font-semibold">Target</th>
                        <th className="px-3 py-2.5 text-left font-semibold">Cascade</th>
                        <th className="px-3 py-2.5 text-left font-semibold">Responsible</th>
                        <th className="px-3 py-2.5 text-left font-semibold">Initiatives</th>
                        {canManageKpis ? <th className="px-3 py-2.5 text-left font-semibold">Actions</th> : null}
                      </tr>
                    </thead>
                    <tbody>
                      {rowsForPerspective.map((row) => {
                        const expanded = !!expandedRows[row.id];
                        const realInitiatives = realInitiativesFor(row);
                        const displayedInitiatives = sortInitiativesForDisplay(realInitiatives, {
                          isStandardsKpi: row.isStandardsKpi,
                          technicalCommittees
                        }).filter((initiative) =>
                          initiativeMatchesSearch(
                            [
                              initiative.title,
                              resolveInitiativeTcCode(initiative, technicalCommittees),
                              row.specificObjective,
                              row.strategicObjective
                            ],
                            pageInitiativeSearchApplied
                          )
                        );
                        const displayedTargetOutput =
                          realInitiatives.length > 0
                            ? rollupInitiativeTargets(
                                row.measure,
                                realInitiatives.map((initiative) => initiative.targetOutput)
                              )
                            : row.targetOutput;
                        const responsibilityScopes = responsibilityScopesForKpi(row, users);
                        const hasResponsibility = responsibilityScopes.some(
                          (entry) =>
                            entry.responsibility.owner ||
                            entry.responsibility.assignees.length > 0 ||
                            entry.responsibility.supervisor
                        );
                        return (
                          <Fragment key={row.id}>
                            <tr className="border-b border-slate-100 align-top hover:bg-slate-50/60">
                              <td className="px-3 py-3 font-semibold tabular-nums text-slate-900">{row.no}</td>
                              <td className="px-3 py-3 tabular-nums text-slate-700">{row.srNo || "—"}</td>
                              <td className="break-words px-3 py-3">
                                <button
                                  type="button"
                                  className="text-left text-indigo-700 underline hover:text-indigo-900"
                                  onClick={() => setObjectiveDetailsRow(row)}
                                >
                                  {row.strategicObjective}
                                </button>
                              </td>
                              <td className="break-words px-3 py-3 text-slate-800">{row.specificObjective}</td>
                              <td className="break-words px-3 py-3 text-slate-700">
                                {row.owningDepartment?.name ??
                                  row.applicableDepartments?.[0]?.department.name ??
                                  "—"}
                              </td>
                              <td className="px-3 py-3 tabular-nums text-slate-800">{row.weight}</td>
                              <td className="px-3 py-3 text-slate-700">{row.measure}</td>
                              <td className="px-3 py-3 tabular-nums text-slate-800">{displayedTargetOutput}</td>
                              <td className="px-3 py-3">
                                <CascadeLineIndicators
                                  aggregationMode={row.aggregationMode}
                                  isStandardsKpi={row.isStandardsKpi}
                                  technicalCommittee={row.technicalCommittee}
                                />
                              </td>
                              <td className="px-3 py-3">
                                {realInitiatives.length > 0 ? (
                                  <div className="space-y-1 text-xs">
                                    <p className="text-slate-600">Per initiative</p>
                                    {hasResponsibility ? (
                                      <button
                                        type="button"
                                        className="text-indigo-700 underline hover:text-indigo-900"
                                        onClick={() => setResponsibilityDetailsRow(row)}
                                      >
                                        View details
                                      </button>
                                    ) : (
                                      <span className="text-slate-400">—</span>
                                    )}
                                  </div>
                                ) : (
                                  <ResponsibilitySummary responsibility={resolveResponsibility(row, users)} />
                                )}
                              </td>
                              <td className="px-3 py-3">
                                <button
                                  type="button"
                                  className="inline-flex items-center gap-1 text-indigo-700 hover:text-indigo-900"
                                  onClick={() =>
                                    setExpandedRows((prev) => ({
                                      ...prev,
                                      [row.id]: !prev[row.id]
                                    }))
                                  }
                                >
                                  {expanded ? (
                                    <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                                  ) : (
                                    <ChevronRight className="h-3.5 w-3.5 shrink-0" />
                                  )}
                                  <span className="underline">
                                    {realInitiatives.length} {expanded ? "hide" : "show"}
                                  </span>
                                </button>
                              </td>
                              {canManageKpis ? (
                                <td className="px-3 py-3">
                                  <div className="inline-flex flex-wrap gap-2">
                                    <button
                                      type="button"
                                      className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 hover:bg-slate-50"
                                      onClick={() => openEditModal(row)}
                                    >
                                      Edit
                                    </button>
                                    <button
                                      type="button"
                                      className="rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-xs font-medium text-rose-800 hover:bg-rose-100"
                                      onClick={() => openDeleteModal(row)}
                                    >
                                      Delete
                                    </button>
                                  </div>
                                </td>
                              ) : null}
                            </tr>
                            {expanded ? (
                              <tr className="border-b border-slate-100 bg-slate-50/50">
                                <td className="px-3 py-3" colSpan={canManageKpis ? 12 : 11}>
                                  {realInitiatives.length > 0 ? (
                                    <div className="overflow-x-auto rounded-md border border-slate-200 bg-white">
                                      <table className="w-full min-w-[960px] table-fixed text-left text-xs">
                                        <colgroup>
                                          <col className="w-[22rem]" />
                                          <col className="w-16" />
                                          <col className="w-[11rem]" />
                                          <col className="w-[18rem]" />
                                          <col className="w-24" />
                                        </colgroup>
                                        <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-500">
                                          <tr>
                                            <th className="px-3 py-2 font-semibold">Initiative</th>
                                            <th className="px-3 py-2 font-semibold">Target</th>
                                            <th className="px-3 py-2 font-semibold">Department</th>
                                            <th className="px-3 py-2 font-semibold">Responsible</th>
                                            <th className="px-3 py-2 font-semibold">Evidence</th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {displayedInitiatives.map((initiative) => (
                                            <tr key={initiative.id} className="border-t border-slate-100 align-top">
                                              <td className="break-words px-3 py-2 font-medium text-slate-900">
                                                {initiative.title}
                                              </td>
                                              <td className="px-3 py-2 tabular-nums text-slate-700">
                                                {initiative.targetOutput ?? 0}
                                              </td>
                                              <td className="break-words px-3 py-2 text-slate-700">
                                                {initiative.department?.name ??
                                                  row.owningDepartment?.name ??
                                                  "Unassigned"}
                                              </td>
                                              <td className="break-words px-3 py-2 text-slate-700">
                                                <ResponsibilitySummary
                                                  responsibility={resolveResponsibility(initiative, users)}
                                                />
                                              </td>
                                              <td className="px-3 py-2">
                                                <button
                                                  type="button"
                                                  className="text-xs font-medium text-indigo-700 hover:underline"
                                                  onClick={() =>
                                                    setEvidenceModal({
                                                      corporateKpiId: row.id,
                                                      initiativeId: initiative.id,
                                                      fiscalYearId: row.fiscalYearId,
                                                      kpiTitle: `${row.specificObjective || row.strategicObjective} — ${initiative.title}`
                                                    })
                                                  }
                                                >
                                                  Open
                                                </button>
                                              </td>
                                            </tr>
                                          ))}
                                        </tbody>
                                      </table>
                                      {pageInitiativeSearchApplied.trim() && displayedInitiatives.length === 0 ? (
                                        <p className="px-3 py-2 text-xs text-slate-500">No initiatives match this search.</p>
                                      ) : null}
                                    </div>
                                  ) : (
                                    <div className="rounded-md border border-slate-200 bg-white px-2 py-1.5">
                                      <p className="text-xs text-slate-500">
                                        Standalone KPI line — no child initiatives. Evidence is tracked directly on the
                                        KPI line.
                                      </p>
                                      <button
                                        type="button"
                                        className="mt-1 text-xs font-medium text-indigo-700 hover:underline"
                                        onClick={() =>
                                          setEvidenceModal({
                                            corporateKpiId: row.id,
                                            initiativeId: lineInitiativeFor(row)?.id ?? null,
                                            fiscalYearId: row.fiscalYearId,
                                            kpiTitle: row.specificObjective || row.strategicObjective
                                          })
                                        }
                                      >
                                        Open evidence
                                      </button>
                                    </div>
                                  )}
                                </td>
                              </tr>
                            ) : null}
                          </Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                )}
              </article>
            );
          })}
          {filteredRows.length === 0 ? (
            <p className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-500">
              No KPI lines for the selected fiscal year.
            </p>
          ) : null}
        </div>
        )}
      </section>

      {objectiveDetailsRow ? (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="objective-details-title"
        >
          <div className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 id="objective-details-title" className="text-lg font-semibold text-slate-900">
                  Strategy details
                </h3>
                <p className="mt-1 text-sm text-slate-600">KPI hierarchy context for this strategic objective.</p>
              </div>
              <button
                type="button"
                onClick={() => setObjectiveDetailsRow(null)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
            <dl className="space-y-2 text-sm">
              <div className="rounded-md border border-emerald-300 bg-emerald-50/40 px-3 py-2">
                <dt className="font-medium text-emerald-800">Goal</dt>
                <dd className="text-slate-900">{objectiveDetails?.goal ?? "Not specified"}</dd>
              </div>
              <div className="ml-4 rounded-md border border-blue-300 bg-blue-50/40 px-3 py-2">
                <dt className="font-medium text-blue-800">Strategic Objective</dt>
                <dd className="text-slate-900">{objectiveDetails?.strategicObjective ?? "Not specified"}</dd>
              </div>
              <div className="ml-8 rounded-md border border-purple-300 bg-purple-50/40 px-3 py-2">
                <dt className="font-medium text-purple-800">Strategic Outcome</dt>
                <dd className="text-slate-900">{objectiveDetails?.strategicOutcome ?? "Not specified"}</dd>
              </div>
              <div className="ml-12 rounded-md border border-amber-300 bg-amber-50/40 px-3 py-2">
                <dt className="font-medium text-amber-800">Key Strategic Action</dt>
                <dd className="text-slate-900">{objectiveDetails?.keyStrategicAction ?? "Not specified"}</dd>
              </div>
              <div className="ml-16 rounded-md border border-rose-300 bg-rose-50/40 px-3 py-2">
                <dt className="font-medium text-rose-800">KPI</dt>
                <dd className="text-slate-900">{objectiveDetails?.kpi ?? "Not specified"}</dd>
              </div>
            </dl>
          </div>
        </div>
      ) : null}
      {responsibilityDetailsRow ? (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="responsibility-details-title"
        >
          <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 id="responsibility-details-title" className="text-lg font-semibold text-slate-900">
                  Responsibility details
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Owner, assignees, and supervisor for this KPI line and its initiatives.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setResponsibilityDetailsRow(null)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
            {responsibilityDetails.length > 0 ? (
              <ul className="space-y-3">
                {responsibilityDetails.map((entry) => (
                  <li key={entry.scope} className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2.5">
                    <p className="text-sm font-medium text-slate-900">{entry.scope}</p>
                    <ResponsibilitySummary
                      responsibility={entry.responsibility}
                      className="mt-1.5"
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-500">No users assigned.</p>
            )}
          </div>
        </div>
      ) : null}

      {canManageKpis && editingRowId ? (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-kpi-title"
        >
          <div className="max-h-[90vh] w-full max-w-3xl overflow-auto rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h3 id="edit-kpi-title" className="text-lg font-semibold text-slate-900">
                  Edit KPI line
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Update the KPI fields below. Initiatives can be added or removed independently.
                </p>
              </div>
              <button
                type="button"
                onClick={closeEditModal}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50"
              >
                Close
              </button>
            </div>
            {editError ? (
              <p className="mb-3 rounded-md border border-rose-200 bg-rose-50 p-2 text-sm text-rose-800">{editError}</p>
            ) : null}
            <form onSubmit={submitEditKpi} onKeyDown={preventImplicitSubmit} className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <label className="text-sm">
                  <span className="mb-1 block text-slate-700">SR No.</span>
                  <input
                    className="w-full rounded-md border border-slate-300 px-3 py-2"
                    value={editForm.srNo}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, srNo: e.target.value }))}
                    placeholder="Example: 1.1"
                  />
                </label>
                <label className="text-sm">
                  <span className="mb-1 block text-slate-700">Fiscal year</span>
                  <select
                    className="w-full rounded-md border border-slate-300 px-3 py-2"
                    value={editForm.fiscalYearId}
                    onChange={(e) =>
                      setEditForm((prev) => ({
                        ...prev,
                        fiscalYearId: e.target.value,
                        strategicObjectiveId: ""
                      }))
                    }
                    required
                  >
                    {fiscalYears.map((fy) => (
                      <option key={fy.id} value={fy.id}>
                        FY {fy.year}
                        {fy.isActive ? " (active)" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm">
                  <span className="mb-1 block text-slate-700">Quadrant</span>
                  <select
                    className="w-full rounded-md border border-slate-300 px-3 py-2"
                    value={editForm.perspective}
                    onChange={(e) =>
                      setEditForm((prev) => ({
                        ...prev,
                        perspective: e.target.value as KpiFormShape["perspective"]
                      }))
                    }
                    required
                  >
                    {Object.entries(perspectiveLabels).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="text-sm">
                  <span className="mb-1 block text-slate-700">Measure</span>
                  <select
                    className="w-full rounded-md border border-slate-300 px-3 py-2"
                    value={editForm.measure}
                    onChange={(e) =>
                      setEditForm((prev) => ({
                        ...prev,
                        measure: e.target.value as KpiFormShape["measure"]
                      }))
                    }
                    required
                  >
                    <option value="Number">Number</option>
                    <option value="Percentage">Percentage</option>
                    <option value="Currency">Currency</option>
                  </select>
                </label>
                <label className="text-sm">
                  <span className="mb-1 block text-slate-700">Owning department</span>
                  <select
                    className="w-full rounded-md border border-slate-300 px-3 py-2"
                    value={editForm.departmentId}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, departmentId: e.target.value }))}
                    required
                  >
                    <option value="">Select department</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block text-sm">
                <span className="mb-1 block text-slate-700">Aggregation mode</span>
                <select
                  className="w-full rounded-md border border-slate-300 px-3 py-2"
                  value={resolvedAggregationMode({
                    useCanonicalFinancialValues: editForm.useCanonicalFinancialValues,
                    isStandardsKpi: editForm.isStandardsKpi,
                    aggregationMode: editForm.aggregationMode,
                    hasInitiatives: hasEditInitiatives
                  })}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      aggregationMode: e.target.value as KpiAggregationMode
                    }))
                  }
                  disabled={editForm.useCanonicalFinancialValues || editForm.isStandardsKpi}
                >
                  {KPI_AGGREGATION_MODES.map((mode) => (
                    <option key={mode} value={mode}>
                      {aggregationModeLabel[mode]}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-slate-500">
                  {aggregationModeHelp[
                    resolvedAggregationMode({
                      useCanonicalFinancialValues: editForm.useCanonicalFinancialValues,
                      isStandardsKpi: editForm.isStandardsKpi,
                      aggregationMode: editForm.aggregationMode,
                      hasInitiatives: hasEditInitiatives
                    })
                  ]}
                </p>
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-800">
                <input
                  type="checkbox"
                  checked={editForm.useCanonicalFinancialValues}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      useCanonicalFinancialValues: e.target.checked
                    }))
                  }
                />
                Use canonical financial month values (finance SSOT)
              </label>
              {editForm.useCanonicalFinancialValues && !editForm.isStandardsKpi ? (
                <p className="text-xs text-slate-600">
                  Budget-line initiatives partition the parent target; finance loads monthly actuals per line and
                  the parent total is their sum.
                </p>
              ) : null}
              {editForm.useCanonicalFinancialValues &&
              !editForm.isStandardsKpi &&
              !hasEditInitiatives &&
              editingRowId &&
              canManageKpis ? (
                <CanonicalFinancialMonthsEditor
                  corporateKpiId={editingRowId}
                  measure={editForm.measure || "Currency"}
                  canEdit
                />
              ) : null}

              <div className="rounded-md border border-indigo-100 bg-indigo-50/50 p-3 space-y-3">
                <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-800">
                  <input
                    type="checkbox"
                    checked={editForm.isStandardsKpi}
                    onChange={(e) =>
                      setEditForm((prev) => ({
                        ...prev,
                        isStandardsKpi: e.target.checked,
                        ...(e.target.checked ? { aggregationMode: "SharedOutcome" as const } : {})
                      }))
                    }
                  />
                  Standards development KPI (TC SSOT)
                </label>
                {editForm.isStandardsKpi ? (
                  <div className="space-y-3">
                    <label className="text-sm">
                      <span className="mb-1 block text-slate-700">Standards kind</span>
                      <select
                        className="w-full rounded-md border border-slate-300 px-3 py-2"
                        value={editForm.standardsKpiKind}
                        onChange={(e) =>
                          setEditForm((prev) => ({
                            ...prev,
                            standardsKpiKind: e.target.value as KpiFormShape["standardsKpiKind"]
                          }))
                        }
                        required
                      >
                        <option value="">Select kind</option>
                        <option value="PipelineStatus">Pipeline status (stages 0–6)</option>
                        <option value="SectorDeliverables">Sector deliverables (published)</option>
                      </select>
                    </label>
                    <p className="text-xs text-slate-600">
                      Assign each technical committee as an initiative below. The parent KPI rolls up all TC lines.
                    </p>
                  </div>
                ) : null}
              </div>

              <label className="text-sm">
                <span className="mb-1 block text-slate-700">Strategic Objective</span>
                <select
                  className="w-full rounded-md border border-slate-300 px-3 py-2"
                  value={editForm.strategicObjectiveId}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, strategicObjectiveId: e.target.value }))}
                  required
                >
                  <option value="">Select strategic objective</option>
                  {editObjectivesInSelectedYear.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.title}
                    </option>
                  ))}
                </select>
              </label>

              <label className="text-sm">
                <span className="mb-1 block text-slate-700">Specific objective / Performance Indicator</span>
                <textarea
                  className="min-h-20 w-full rounded-md border border-slate-300 px-3 py-2"
                  value={editForm.specificObjective}
                  onChange={(e) => setEditForm((prev) => ({ ...prev, specificObjective: e.target.value }))}
                  required
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm">
                  <span className="mb-1 block text-slate-700">Weight</span>
                  <input
                    className="w-full rounded-md border border-slate-300 px-3 py-2"
                    type="number"
                    min={0.1}
                    max={100}
                    step="any"
                    placeholder="1"
                    value={editForm.weight}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, weight: e.target.value }))}
                  />
                </label>
                <label className="text-sm">
                  <span className="mb-1 block text-slate-700">Target Output</span>
                  <input
                    className="w-full rounded-md border border-slate-300 px-3 py-2 disabled:bg-slate-100"
                    type="number"
                    min={0}
                    max={isPercentageMeasure(editForm.measure) ? MAX_PERCENTAGE_MEASURE_VALUE : undefined}
                    step="any"
                    value={
                      hasEditInitiatives ? String(editInitiativesTargetSum) : editForm.targetOutput
                    }
                    onChange={(e) => setEditForm((prev) => ({ ...prev, targetOutput: e.target.value }))}
                    disabled={hasEditInitiatives}
                    required={!hasEditInitiatives}
                  />
                  {hasEditInitiatives ? (
                    <span className="mt-1 block text-[11px] text-slate-500">
                      Auto-summed from initiatives.
                    </span>
                  ) : null}
                </label>
              </div>

              <fieldset
                className={`rounded-md border p-3 ${hasEditInitiatives ? "border-slate-200 bg-slate-50" : "border-slate-200"}`}
              >
                <legend className="px-1 text-sm font-medium text-slate-800">KPI team</legend>
                {hasEditInitiatives ? (
                  <p className="text-xs text-slate-600">
                    Skipped — this KPI has initiatives. Owner, supervisor, and assignees are managed per initiative
                    below and are not saved on the parent line.
                  </p>
                ) : (
                  <>
                    <p className="text-xs text-slate-500">
                      Parent KPI team for standalone lines. Initiative teams are managed below.
                    </p>
                    <div className="mt-2">
                      <KpiTeamFieldsEditor
                        team={editForm}
                        users={users}
                        assigneesOnly={
                          resolvedAggregationMode({
                            useCanonicalFinancialValues: editForm.useCanonicalFinancialValues,
                            isStandardsKpi: editForm.isStandardsKpi,
                            aggregationMode: editForm.aggregationMode,
                            hasInitiatives: hasEditInitiatives
                          }) === "IndependentWeighted"
                        }
                        onChange={(patch) => setEditForm((prev) => ({ ...prev, ...patch }))}
                        onOpenAssigneePicker={() =>
                          openUserPicker("KPI assignees", editForm.assigneeUserIds, (assigneeUserIds) =>
                            setEditForm((prev) => ({ ...prev, assigneeUserIds }))
                          )
                        }
                      />
                    </div>
                  </>
                )}
              </fieldset>

              <fieldset className="rounded-md border border-indigo-200 bg-indigo-50/30 p-3">
                <legend className="px-1 text-sm font-medium text-indigo-950">Initiatives</legend>
                <InitiativesViewToolbar
                  className="mb-3"
                  viewMode={editInitiativesViewMode}
                  onViewModeChange={setEditInitiativesViewMode}
                  searchDraft={editInitiativeSearchDraft}
                  onSearchDraftChange={setEditInitiativeSearchDraft}
                  appliedSearch={editInitiativeSearchApplied}
                  onSearch={() => setEditInitiativeSearchApplied(editInitiativeSearchDraft)}
                  onClearSearch={() => {
                    setEditInitiativeSearchDraft("");
                    setEditInitiativeSearchApplied("");
                  }}
                />
                {editInitiatives.length === 0 ? (
                  <p className="text-xs text-slate-500">No initiatives.</p>
                ) : visibleEditInitiatives.length === 0 ? (
                  <p className="text-xs text-slate-500">No initiatives match the current search.</p>
                ) : editInitiativesViewMode === "cards" ? (
                  <ul className="mb-3 space-y-2 text-sm">
                    {visibleEditInitiatives.map((item) => (
                      <li key={item.id} className="rounded-md border border-slate-200 bg-slate-50 p-2">
                        <div className={`grid gap-2 ${editForm.isStandardsKpi ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
                          {editForm.isStandardsKpi ? (
                            <label className="text-xs">
                              <span className="mb-1 block text-slate-700">Technical committee</span>
                              <select
                                className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                                value={
                                  initiativeEdits[item.id]?.technicalCommitteeId ??
                                  item.technicalCommitteeId ??
                                  item.technicalCommittee?.id ??
                                  ""
                                }
                                onChange={(e) => {
                                  const tcId = e.target.value;
                                  const tc = technicalCommittees.find((row) => row.id === tcId);
                                  setInitiativeEdits((prev) => ({
                                    ...prev,
                                    [item.id]: sanitizeKpiTeam(
                                      mergeInitiativeEditDraft(item, prev[item.id], {
                                        title: tc ? tcInitiativeTitle(tc) : item.title,
                                        technicalCommitteeId: tcId,
                                        ...(tcId ? tcManagerOwnerPatch(tcId, technicalCommittees) : {})
                                      })
                                    )
                                  }));
                                }}
                              >
                                <option value="">Select TC</option>
                                {technicalCommittees
                                  .filter((tc) => {
                                    const currentId =
                                      initiativeEdits[item.id]?.technicalCommitteeId ??
                                      item.technicalCommitteeId ??
                                      item.technicalCommittee?.id ??
                                      "";
                                    return (
                                      !usedEditTechnicalCommitteeIds(editInitiatives, initiativeEdits, item.id).has(
                                        tc.id
                                      ) || tc.id === currentId
                                    );
                                  })
                                  .map((tc) => (
                                  <option key={tc.id} value={tc.id}>
                                    {tc.code} — {tc.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                          ) : null}
                          <label className="text-xs">
                            <span className="mb-1 block text-slate-700">Title</span>
                            <input
                              className={`w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm${
                                editForm.isStandardsKpi ? " bg-slate-50 text-slate-700" : ""
                              }`}
                              value={initiativeEdits[item.id]?.title ?? item.title}
                              readOnly={editForm.isStandardsKpi}
                              onChange={(e) =>
                                setInitiativeEdits((prev) => ({
                                  ...prev,
                                  [item.id]: mergeInitiativeEditDraft(item, prev[item.id], {
                                    title: e.target.value
                                  })
                                }))
                              }
                            />
                          </label>
                          <label className="text-xs">
                            <span className="mb-1 block text-slate-700">Target output</span>
                            <input
                              type="number"
                              min={0}
                              max={isPercentageMeasure(editForm.measure) ? MAX_PERCENTAGE_MEASURE_VALUE : undefined}
                              step="any"
                              className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                              value={initiativeEdits[item.id]?.targetOutput ?? String(item.targetOutput ?? 0)}
                              onChange={(e) =>
                                setInitiativeEdits((prev) => ({
                                  ...prev,
                                  [item.id]: mergeInitiativeEditDraft(item, prev[item.id], {
                                    targetOutput: e.target.value
                                  })
                                }))
                              }
                            />
                          </label>
                        </div>
                        <p className="mt-1 text-xs text-slate-600">
                          Department: {departments.find((d) => d.id === editForm.departmentId)?.name ?? "Unassigned"}
                        </p>
                        <div className="mt-2">
                          <KpiTeamFieldsEditor
                            variant="initiative"
                            team={
                              initiativeEdits[item.id] ?? mergeInitiativeEditDraft(item, undefined, {})
                            }
                            users={users}
                            assigneesOnly={
                              !editForm.isStandardsKpi &&
                              resolvedAggregationMode({
                                useCanonicalFinancialValues: editForm.useCanonicalFinancialValues,
                                isStandardsKpi: editForm.isStandardsKpi,
                                aggregationMode: editForm.aggregationMode,
                                hasInitiatives: true
                              }) === "IndependentWeighted"
                            }
                            onChange={(patch) =>
                              setInitiativeEdits((prev) => ({
                                ...prev,
                                [item.id]: mergeInitiativeEditDraft(item, prev[item.id], patch)
                              }))
                            }
                            onOpenAssigneePicker={() => {
                              const team =
                                initiativeEdits[item.id] ?? mergeInitiativeEditDraft(item, undefined, {});
                              openUserPicker(
                                `Assignees for "${team.title}"`,
                                team.assigneeUserIds,
                                (assigneeUserIds) =>
                                  setInitiativeEdits((prev) => ({
                                    ...prev,
                                    [item.id]: mergeInitiativeEditDraft(item, prev[item.id], {
                                      assigneeUserIds
                                    })
                                  }))
                              );
                            }}
                          />
                        </div>
                        {editForm.useCanonicalFinancialValues &&
                        !editForm.isStandardsKpi &&
                        editingRowId &&
                        canManageKpis ? (
                          <CanonicalFinancialMonthsEditor
                            corporateKpiId={editingRowId}
                            initiativeId={item.id}
                            initiativeTitle={initiativeEdits[item.id]?.title ?? item.title}
                            measure={editForm.measure || "Currency"}
                            canEdit
                            compact
                          />
                        ) : null}
                        <div className="mt-2 flex items-center gap-3">
                          <button
                            type="button"
                            className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100"
                            onClick={() => void saveExistingInitiative(item.id)}
                            disabled={savingInitiativeId === item.id}
                          >
                            {savingInitiativeId === item.id ? "Saving..." : "Save initiative"}
                          </button>
                          <button
                            type="button"
                            className="text-xs text-rose-700 hover:text-rose-900"
                            onClick={() => void removeInitiativeFromExistingKpi(item.id)}
                          >
                            Remove
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="mb-3 overflow-x-auto rounded-md border border-slate-200 bg-white">
                    <table className="min-w-full text-left text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-600">
                        <tr>
                          {editForm.isStandardsKpi ? <th className="px-2 py-2 font-medium">TC</th> : null}
                          <th className="min-w-56 px-2 py-2 font-medium">Title</th>
                          <th className="min-w-28 px-2 py-2 font-medium">Target</th>
                          <th className="px-2 py-2 font-medium">Actions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleEditInitiatives.map((item) => {
                          const draft = initiativeEdits[item.id] ?? mergeInitiativeEditDraft(item, undefined, {});
                          const columnCount = editForm.isStandardsKpi ? 4 : 3;
                          return (
                            <Fragment key={item.id}>
                              <tr className="border-t border-slate-200 align-top">
                                {editForm.isStandardsKpi ? (
                                  <td className="min-w-48 px-2 py-2">
                                    <select
                                      aria-label={`Technical committee for ${draft.title}`}
                                      className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                                      value={draft.technicalCommitteeId}
                                      onChange={(e) => {
                                        const tcId = e.target.value;
                                        const tc = technicalCommittees.find((row) => row.id === tcId);
                                        setInitiativeEdits((prev) => ({
                                          ...prev,
                                          [item.id]: sanitizeKpiTeam(
                                            mergeInitiativeEditDraft(item, prev[item.id], {
                                              title: tc ? tcInitiativeTitle(tc) : item.title,
                                              technicalCommitteeId: tcId,
                                              ...(tcId ? tcManagerOwnerPatch(tcId, technicalCommittees) : {})
                                            })
                                          )
                                        }));
                                      }}
                                    >
                                      <option value="">Select TC</option>
                                      {technicalCommittees
                                        .filter(
                                          (tc) =>
                                            !usedEditTechnicalCommitteeIds(
                                              editInitiatives,
                                              initiativeEdits,
                                              item.id
                                            ).has(tc.id) || tc.id === draft.technicalCommitteeId
                                        )
                                        .map((tc) => (
                                          <option key={tc.id} value={tc.id}>
                                            {tc.code} — {tc.name}
                                          </option>
                                        ))}
                                    </select>
                                  </td>
                                ) : null}
                                <td className="px-2 py-2">
                                  <input
                                    aria-label={`Title for ${item.title}`}
                                    className={`w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm${
                                      editForm.isStandardsKpi ? " bg-slate-50 text-slate-700" : ""
                                    }`}
                                    value={draft.title}
                                    readOnly={editForm.isStandardsKpi}
                                    onChange={(e) =>
                                      setInitiativeEdits((prev) => ({
                                        ...prev,
                                        [item.id]: mergeInitiativeEditDraft(item, prev[item.id], {
                                          title: e.target.value
                                        })
                                      }))
                                    }
                                  />
                                </td>
                                <td className="px-2 py-2">
                                  <input
                                    aria-label={`Target for ${draft.title}`}
                                    type="number"
                                    min={0}
                                    max={isPercentageMeasure(editForm.measure) ? MAX_PERCENTAGE_MEASURE_VALUE : undefined}
                                    step="any"
                                    className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                                    value={draft.targetOutput}
                                    onChange={(e) =>
                                      setInitiativeEdits((prev) => ({
                                        ...prev,
                                        [item.id]: mergeInitiativeEditDraft(item, prev[item.id], {
                                          targetOutput: e.target.value
                                        })
                                      }))
                                    }
                                  />
                                </td>
                                <td className="whitespace-nowrap px-2 py-2">
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 hover:bg-slate-100"
                                      onClick={() => void saveExistingInitiative(item.id)}
                                      disabled={savingInitiativeId === item.id}
                                    >
                                      {savingInitiativeId === item.id ? "Saving..." : "Save"}
                                    </button>
                                    <button
                                      type="button"
                                      className="text-xs text-rose-700 hover:text-rose-900"
                                      onClick={() => void removeInitiativeFromExistingKpi(item.id)}
                                    >
                                      Remove
                                    </button>
                                  </div>
                                </td>
                              </tr>
                              <tr className="border-t border-slate-100 bg-slate-50/60">
                                <td colSpan={columnCount} className="px-2 py-3">
                                  <p className="mb-2 text-xs text-slate-600">
                                    Department:{" "}
                                    {departments.find((department) => department.id === editForm.departmentId)?.name ??
                                      "Unassigned"}
                                  </p>
                                  <KpiTeamFieldsEditor
                                    variant="initiative"
                                    team={draft}
                                    users={users}
                                    assigneesOnly={
                                      !editForm.isStandardsKpi &&
                                      resolvedAggregationMode({
                                        useCanonicalFinancialValues: editForm.useCanonicalFinancialValues,
                                        isStandardsKpi: editForm.isStandardsKpi,
                                        aggregationMode: editForm.aggregationMode,
                                        hasInitiatives: true
                                      }) === "IndependentWeighted"
                                    }
                                    onChange={(patch) =>
                                      setInitiativeEdits((prev) => ({
                                        ...prev,
                                        [item.id]: mergeInitiativeEditDraft(item, prev[item.id], patch)
                                      }))
                                    }
                                    onOpenAssigneePicker={() =>
                                      openUserPicker(
                                        `Assignees for "${draft.title}"`,
                                        draft.assigneeUserIds,
                                        (assigneeUserIds) =>
                                          setInitiativeEdits((prev) => ({
                                            ...prev,
                                            [item.id]: mergeInitiativeEditDraft(item, prev[item.id], {
                                              assigneeUserIds
                                            })
                                          }))
                                      )
                                    }
                                  />
                                </td>
                              </tr>
                            </Fragment>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
                <div className={`grid gap-3 ${editForm.isStandardsKpi ? "sm:grid-cols-3" : "sm:grid-cols-2"}`}>
                  {editForm.isStandardsKpi ? (
                    <label className="text-sm">
                      <span className="mb-1 block text-slate-700">Technical committee</span>
                      <select
                        className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                        value={editNewInitiative.technicalCommitteeId}
                        onChange={(e) => {
                          const tcId = e.target.value;
                          const tc = technicalCommittees.find((row) => row.id === tcId);
                          setEditNewInitiative((prev) =>
                            sanitizeKpiTeam({
                              ...prev,
                              technicalCommitteeId: tcId,
                              title: tc ? tcInitiativeTitle(tc) : "",
                              ...(tcId ? tcManagerOwnerPatch(tcId, technicalCommittees) : {})
                            })
                          );
                        }}
                      >
                        <option value="">Select TC</option>
                        {technicalCommittees
                          .filter(
                            (tc) =>
                              !usedEditTcIds.has(tc.id) || tc.id === editNewInitiative.technicalCommitteeId
                          )
                          .map((tc) => (
                          <option key={tc.id} value={tc.id}>
                            {tc.code} — {tc.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                  <label className="text-sm">
                    <span className="mb-1 block text-slate-700">New initiative title</span>
                    <input
                      className={`w-full rounded-md border border-slate-300 px-3 py-2 text-sm${
                        editForm.isStandardsKpi ? " bg-slate-50 text-slate-700" : ""
                      }`}
                      value={editNewInitiative.title}
                      readOnly={editForm.isStandardsKpi}
                      onChange={(e) =>
                        setEditNewInitiative((prev) => ({ ...prev, title: e.target.value }))
                      }
                    />
                  </label>
                  <label className="text-sm">
                    <span className="mb-1 block text-slate-700">Target output</span>
                    <input
                      type="number"
                      className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                      min={0}
                      max={isPercentageMeasure(editForm.measure) ? MAX_PERCENTAGE_MEASURE_VALUE : undefined}
                      step="any"
                      value={editNewInitiative.targetOutput}
                      onChange={(e) =>
                        setEditNewInitiative((prev) => ({ ...prev, targetOutput: e.target.value }))
                      }
                    />
                  </label>
                </div>
                <div className="mt-2">
                  <KpiTeamFieldsEditor
                    variant="initiative"
                    team={editNewInitiative}
                    users={users}
                    assigneesOnly={
                      !editForm.isStandardsKpi &&
                      resolvedAggregationMode({
                        useCanonicalFinancialValues: editForm.useCanonicalFinancialValues,
                        isStandardsKpi: editForm.isStandardsKpi,
                        aggregationMode: editForm.aggregationMode,
                        hasInitiatives: true
                      }) === "IndependentWeighted"
                    }
                    onChange={(patch) => setEditNewInitiative((prev) => ({ ...prev, ...patch }))}
                    onOpenAssigneePicker={() =>
                      openUserPicker("New initiative assignees", editNewInitiative.assigneeUserIds, (assigneeUserIds) =>
                        setEditNewInitiative((prev) => ({ ...prev, assigneeUserIds }))
                      )
                    }
                  />
                </div>
                <div className="mt-2">
                  <button
                    type="button"
                    className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-800"
                    onClick={() => void addInitiativeToExistingKpi()}
                  >
                    Add initiative
                  </button>
                </div>
              </fieldset>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="submit"
                  className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
                  disabled={editSaving}
                >
                  {editSaving ? "Saving..." : "Save changes"}
                </button>
                <button
                  type="button"
                  onClick={closeEditModal}
                  className="rounded-md border border-slate-300 px-4 py-2 text-sm text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {canManageKpis && deletingRow ? (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-kpi-title"
        >
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-xl">
            <h3 id="delete-kpi-title" className="text-lg font-semibold text-slate-900">
              Delete KPI line?
            </h3>
            <p className="mt-2 rounded-md border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
              Delete <span className="font-semibold">{deletingRow.specificObjective || deletingRow.strategicObjective}</span>?
              This permanently removes the corporate KPI and all linked initiatives, risks, and cascaded assignments. This
              cannot be undone.
            </p>
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => void confirmDeleteKpi()}
                disabled={deleting}
                className="rounded-md bg-rose-700 px-3 py-2 text-sm font-medium text-white hover:bg-rose-800 disabled:opacity-50"
              >
                {deleting ? "Deleting..." : "Delete"}
              </button>
              <button
                type="button"
                onClick={closeDeleteModal}
                className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {userPicker ? (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="user-picker-title"
        >
          <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-xl border border-slate-200 bg-white shadow-xl">
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 p-4">
              <div>
                <h3 id="user-picker-title" className="text-lg font-semibold text-slate-900">
                  {userPicker.title}
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Check users to assign. Existing selections stay selected — check more to add, uncheck to remove.
                </p>
              </div>
              <button
                type="button"
                onClick={closeUserPicker}
                className="rounded-md border border-slate-300 p-1.5 text-slate-700 hover:bg-slate-50"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="border-b border-slate-200 px-4 py-3">
              <input
                type="search"
                className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                placeholder="Search users…"
                value={userPickerSearch}
                onChange={(e) => setUserPickerSearch(e.target.value)}
                autoFocus
              />
            </div>
            <ul className="flex-1 space-y-1 overflow-y-auto p-4">
              {filteredUserPickerOptions.length === 0 ? (
                <li className="text-sm text-slate-500">No users match your search.</li>
              ) : (
                filteredUserPickerOptions.map((user) => (
                  <li key={user.id}>
                    <label className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 hover:bg-slate-50">
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={userPicker.draftIds.includes(user.id)}
                        onChange={() => toggleUserPickerDraft(user.id)}
                      />
                      <span className="text-sm text-slate-700">
                        {user.name}
                        {user.department ? <span className="text-slate-500"> · {user.department.name}</span> : null}
                        {user.email ? <span className="text-slate-500"> — {user.email}</span> : null}
                      </span>
                    </label>
                  </li>
                ))
              )}
            </ul>
            <div className="flex items-center justify-between gap-2 border-t border-slate-200 p-4">
              <p className="text-sm text-slate-600">
                {userPicker.draftIds.length} user{userPicker.draftIds.length === 1 ? "" : "s"} selected
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={closeUserPicker}
                  className="rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    userPicker.onSave(userPicker.draftIds);
                    closeUserPicker();
                  }}
                  className="rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800"
                >
                  Apply selection
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {evidenceModal ? (
        <EvidenceModal
          open
          onClose={() => setEvidenceModal(null)}
          corporateKpiId={evidenceModal.corporateKpiId}
          initiativeId={evidenceModal.initiativeId}
          fiscalYearId={evidenceModal.fiscalYearId}
          kpiTitle={evidenceModal.kpiTitle}
          canEdit
        />
      ) : null}
    </div>
  );
}
