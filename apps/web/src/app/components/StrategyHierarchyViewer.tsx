
"use client";

import { Component, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  GitBranch,
  Layers,
  Loader2,
  Plus,
  Search,
  X,
  FileText,
  Target,
  BarChart3,
  TrendingUp,
  ClipboardList
} from "lucide-react";
import { apiJson } from "@/lib/api";
import { roleHasAtLeast } from "@/lib/app-roles";

type NodeType = "goal" | "strategicObjective" | "strategicOutcome" | "keyAction" | "kpi";

type HierarchyNode = {
  id: string;
  type: NodeType;
  title: string;
  timeframe?: string | null;
  children: HierarchyNode[];
  createdAt: string;
  parentId?: string;
};

type StrategicPeriod = { id: string; name: string };
type FiscalYear = { id: string; year: number; strategicPeriodId: string };
type Goal = { id: string; title: string; strategicPeriodId: string; fiscalYearId: string; createdAt?: string };
type StrategicObjective = { id: string; title: string; goalId: string; createdAt?: string };
type StrategicOutcome = { id: string; title: string; strategicObjectiveId: string; createdAt?: string };
type KeyStrategicAction = { id: string; title: string; strategicOutcomeId: string; createdAt?: string };
type StrategicKpi = {
  id: string;
  title: string;
  timeframe?: string | null;
  keyStrategicActionId: string;
  fiscalYearId: string;
  parentStrategicKpiId?: string | null;
  createdAt?: string;
};
type Me = { id: string; role: string };

type FlatNodeItem = {
  id: string;
  type: NodeType;
  title: string;
  timeframe?: string | null;
  parentId?: string;
  createdAt: string;
  path: string;
};

type CrudStatus =
  | { kind: "idle" }
  | { kind: "loading"; message: string }
  | { kind: "success"; message: string }
  | { kind: "error"; message: string };

const TYPE_STYLES = {
  goal: { border: "border-emerald-300", badge: "bg-emerald-50 text-emerald-700 border-emerald-200", label: "Goal", icon: Target, color: "emerald" },
  strategicObjective: {
    border: "border-blue-300",
    badge: "bg-blue-50 text-blue-700 border-blue-200",
    label: "Strategic Objective",
    icon: FileText,
    color: "blue"
  },
  strategicOutcome: {
    border: "border-purple-300",
    badge: "bg-purple-50 text-purple-700 border-purple-200",
    label: "Strategic Outcome",
    icon: TrendingUp,
    color: "purple"
  },
  keyAction: {
    border: "border-amber-300",
    badge: "bg-amber-50 text-amber-700 border-amber-200",
    label: "Key Strategic Action",
    icon: ClipboardList,
    color: "amber"
  },
  kpi: { border: "border-rose-300", badge: "bg-rose-50 text-rose-700 border-rose-200", label: "KPI", icon: BarChart3, color: "rose" }
} as const;

const TAB_LIST = [
  { key: "hierarchy", label: "Strategy Hierarchy Viewer", icon: Layers },
  { key: "goals", label: "Goals", icon: Target },
  { key: "objectives", label: "Strategic Objectives", icon: FileText },
  { key: "outcomes", label: "Strategic Outcomes", icon: TrendingUp },
  { key: "actions", label: "Key Strategic Actions", icon: ClipboardList },
  { key: "kpis", label: "KPIs", icon: BarChart3 }
];

const allowedChildType: Record<NodeType, NodeType | null> = {
  goal: "strategicObjective",
  strategicObjective: "strategicOutcome",
  strategicOutcome: "keyAction",
  keyAction: "kpi",
  kpi: "kpi"
};

function childTypeCreateLabel(parentType: NodeType, childType: NodeType) {
  if (childType !== "kpi") return TYPE_STYLES[childType].label;
  return parentType === "keyAction" ? "Specific activity" : "KPI";
}

/** Strategic KPI row under a key action is a "Specific activity"; nested under that is a KPI. */
function kpiHierarchyRoleLabel(node: HierarchyNode, parentTypeById: Record<string, NodeType | undefined>): string {
  if (node.type !== "kpi") return TYPE_STYLES[node.type].label;
  const parentType = node.parentId ? parentTypeById[node.parentId] : undefined;
  return parentType === "keyAction" ? "Specific activity" : "KPI";
}

function modalCreateTargetLabel(createType: NodeType, parentNode: HierarchyNode | null): string {
  if (createType !== "kpi" || !parentNode) return TYPE_STYLES[createType].label;
  return parentNode.type === "keyAction" ? "Specific activity" : "KPI";
}

function formatDate(date: string) {
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function collectAllIds(nodes: HierarchyNode[]): string[] {
  const ids: string[] = [];
  const walk = (list: HierarchyNode[]) => {
    for (const node of list) {
      ids.push(node.id);
      walk(node.children);
    }
  };
  walk(nodes);
  return ids;
}

function countStats(nodes: HierarchyNode[]) {
  const stats: Record<NodeType, number> = {
    goal: 0,
    strategicObjective: 0,
    strategicOutcome: 0,
    keyAction: 0,
    kpi: 0
  };
  const walk = (list: HierarchyNode[]) => {
    for (const node of list) {
      stats[node.type] += 1;
      walk(node.children);
    }
  };
  walk(nodes);
  const total = Object.values(stats).reduce((a, b) => a + b, 0);
  return { stats, total };
}

function filterTree(nodes: HierarchyNode[], query: string): HierarchyNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return nodes;

  const walk = (node: HierarchyNode): HierarchyNode | null => {
    const filteredChildren = node.children
      .map((child) => walk(child))
      .filter((child): child is HierarchyNode => Boolean(child));
    const matches = node.title.toLowerCase().includes(q);
    if (!matches && filteredChildren.length === 0) return null;
    return { ...node, children: filteredChildren };
  };

  return nodes.map((node) => walk(node)).filter((node): node is HierarchyNode => Boolean(node));
}

function findNodePath(nodes: HierarchyNode[], id: string): { node: HierarchyNode; path: HierarchyNode[] } | null {
  for (const node of nodes) {
    if (node.id === id) return { node, path: [node] };
    const nested = findNodePath(node.children, id);
    if (nested) return { node: nested.node, path: [node, ...nested.path] };
  }
  return null;
}

function flattenNodes(nodes: HierarchyNode[], parentPath: string[] = []): FlatNodeItem[] {
  const items: FlatNodeItem[] = [];
  for (const node of nodes) {
    const pathParts = [...parentPath, node.title];
    items.push({
      id: node.id,
      type: node.type,
      title: node.title,
      timeframe: node.timeframe,
      parentId: node.parentId,
      createdAt: node.createdAt,
      path: pathParts.join(" / ")
    });
    items.push(...flattenNodes(node.children, pathParts));
  }
  return items;
}

function buildKpiTree(kpis: StrategicKpi[], keyActionId: string): HierarchyNode[] {
  const byParent = new Map<string | "ROOT", StrategicKpi[]>();
  for (const k of kpis) {
    if (k.keyStrategicActionId !== keyActionId) continue;
    const key = k.parentStrategicKpiId ?? "ROOT";
    const arr = byParent.get(key) ?? [];
    arr.push(k);
    byParent.set(key, arr);
  }
  const toNode = (k: StrategicKpi, parentId: string): HierarchyNode => ({
    id: k.id,
    type: "kpi",
    title: k.title,
    timeframe: k.timeframe || null,
    parentId,
    createdAt: k.createdAt?.slice(0, 10) || new Date().toISOString().slice(0, 10),
    children: (byParent.get(k.id) ?? []).map((child) => toNode(child, k.id))
  });
  return (byParent.get("ROOT") ?? []).map((k) => toNode(k, keyActionId));
}

async function fetchHierarchy(): Promise<HierarchyNode[]> {
  const [goals, objectives, outcomes, actions, kpis] = await Promise.all([
    apiJson<Goal[]>("/api/ref/goals"),
    apiJson<StrategicObjective[]>("/api/ref/strategic-objectives"),
    apiJson<StrategicOutcome[]>("/api/ref/strategic-outcomes"),
    apiJson<KeyStrategicAction[]>("/api/ref/key-strategic-actions"),
    apiJson<StrategicKpi[]>("/api/ref/strategic-kpis")
  ]);

  return goals.map((goal) => ({
    id: goal.id,
    type: "goal",
    title: goal.title,
    createdAt: goal.createdAt?.slice(0, 10) || new Date().toISOString().slice(0, 10),
    children: objectives
      .filter((obj) => obj.goalId === goal.id)
      .map((obj) => ({
        id: obj.id,
        type: "strategicObjective" as const,
        title: obj.title,
        parentId: goal.id,
        createdAt: obj.createdAt?.slice(0, 10) || new Date().toISOString().slice(0, 10),
        children: outcomes
          .filter((o) => o.strategicObjectiveId === obj.id)
          .map((o) => ({
            id: o.id,
            type: "strategicOutcome" as const,
            title: o.title,
            parentId: obj.id,
            createdAt: o.createdAt?.slice(0, 10) || new Date().toISOString().slice(0, 10),
            children: actions
              .filter((a) => a.strategicOutcomeId === o.id)
              .map((a) => ({
                id: a.id,
                type: "keyAction" as const,
                title: a.title,
                parentId: o.id,
                createdAt: a.createdAt?.slice(0, 10) || new Date().toISOString().slice(0, 10),
                children: buildKpiTree(kpis, a.id)
              }))
          }))
      }))
  }));
}

class ErrorBoundary extends Component<{ children: ReactNode; onRetry: () => void }, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    console.error(error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-center">
          <p className="text-sm text-rose-700">Unexpected render error.</p>
          <button
            type="button"
            onClick={() => {
              this.setState({ hasError: false });
              this.props.onRetry();
            }}
            className="mt-3 rounded-md border border-rose-300 bg-white px-3 py-1.5 text-sm text-rose-700"
          >
            Retry
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function LoadingSkeleton() {
  return (
    <div className="space-y-3">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="animate-pulse rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="h-4 w-2/5 rounded bg-slate-200" />
          <div className="mt-2 h-3 w-1/3 rounded bg-slate-100" />
        </div>
      ))}
    </div>
  );
}

// Slide-out Modal Component
function SlideOutModal({
  isOpen,
  onClose,
  title,
  children,
  onSave,
  saveLabel = "Create",
  isSaving = false
}: {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  onSave: () => void;
  saveLabel?: string;
  isSaving?: boolean;
}) {
  useEffect(() => {
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape" && isOpen) onClose();
    };
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-black/30" onClick={onClose} />
      <div className="relative h-full w-full max-w-md bg-white shadow-xl animate-in slide-in-from-right duration-300">
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b p-4">
            <h2 className="text-lg font-semibold">{title}</h2>
            <button onClick={onClose} className="rounded p-1 hover:bg-slate-100">
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-4">{children}</div>
          <div className="border-t p-4">
            <button
              onClick={onSave}
              disabled={isSaving}
              className="w-full rounded-lg bg-slate-800 px-4 py-2 text-white hover:bg-slate-700 disabled:opacity-50"
            >
              {isSaving ? "Saving..." : saveLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function TreeNode({
  node,
  level,
  expandedIds,
  onToggle,
  onSelect,
  selectedId,
  onEdit,
  onDelete,
  onAddChild,
  canManageHierarchy
}: {
  node: HierarchyNode;
  level: number;
  expandedIds: Set<string>;
  onToggle: (id: string) => void;
  onSelect: (id: string) => void;
  selectedId: string | null;
  onEdit: (node: HierarchyNode) => void;
  onDelete: (node: HierarchyNode) => void;
  onAddChild: (node: HierarchyNode) => void;
  canManageHierarchy: boolean;
}) {
  const hasChildren = node.children.length > 0;
  const expanded = expandedIds.has(node.id);
  const style = TYPE_STYLES[node.type];
  const Icon = style.icon;
  const nextType = allowedChildType[node.type];

  return (
    <div className={level > 0 ? "relative ml-6 border-l border-slate-200 pl-4" : ""}>
      {level > 0 ? <span className="absolute -left-4 top-5 h-px w-4 bg-slate-200" /> : null}
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect(node.id)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") onSelect(node.id);
        }}
        className={`rounded-xl border border-slate-200 bg-white p-3 shadow-sm transition duration-200 hover:shadow ${
          selectedId === node.id ? "ring-2 ring-slate-300" : ""
        }`}
      >
        <div className={`border-l-4 pl-3 ${style.border}`}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <Icon className={`h-4 w-4 text-${style.color}-500`} />
                <p className="text-sm font-semibold text-slate-900 whitespace-pre-wrap break-words">{node.title}</p>
              </div>
              <p className="mt-1 flex items-center gap-1 text-xs text-slate-500">
                <Calendar className="h-3.5 w-3.5" />
                Created {formatDate(node.createdAt)}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className={`rounded-full border px-2 py-0.5 text-[11px] ${style.badge}`}>{style.label}</span>
              {hasChildren ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggle(node.id);
                  }}
                  className="rounded-md border border-slate-200 p-1 text-slate-600"
                >
                  {expanded ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </button>
              ) : null}
            </div>
          </div>
          {canManageHierarchy ? (
            <div className="mt-2 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onEdit(node);
                }}
                className="rounded-md border border-blue-200 bg-blue-50 px-2 py-1 text-xs text-blue-700"
              >
                Edit
              </button>
              {nextType ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onAddChild(node);
                  }}
                  className="rounded-md border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs text-emerald-700"
                >
                  Add {childTypeCreateLabel(node.type, nextType)}
                </button>
              ) : null}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDelete(node);
                }}
                className="rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-xs text-rose-700"
              >
                Delete
              </button>
            </div>
          ) : null}
        </div>
      </div>
      {hasChildren && expanded ? (
        <div className="mt-2 space-y-2">
          {node.children.map((child) => (
            <TreeNode
              key={child.id}
              node={child}
              level={level + 1}
              expandedIds={expandedIds}
              onToggle={onToggle}
              onSelect={onSelect}
              selectedId={selectedId}
              onEdit={onEdit}
              onDelete={onDelete}
              onAddChild={onAddChild}
              canManageHierarchy={canManageHierarchy}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

export default function StrategyHierarchyViewer() {
  const [me, setMe] = useState<Me | null>(null);
  const [periods, setPeriods] = useState<StrategicPeriod[]>([]);
  const [fiscalYears, setFiscalYears] = useState<FiscalYear[]>([]);
  const [goalStrategicPeriodId, setGoalStrategicPeriodId] = useState("");
  const [goalFiscalYearId, setGoalFiscalYearId] = useState("");
  const [kpiFiscalYearId, setKpiFiscalYearId] = useState("");
  const [nodes, setNodes] = useState<HierarchyNode[]>([]);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(new Set());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("hierarchy");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [boundaryKey, setBoundaryKey] = useState(0);
  
  // Modal states
  const [modalOpen, setModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<"create" | "edit">("create");
  const [createType, setCreateType] = useState<NodeType>("goal");
  const [editingNode, setEditingNode] = useState<HierarchyNode | null>(null);
  const [parentNode, setParentNode] = useState<HierarchyNode | null>(null);
  const [modalTitle, setModalTitle] = useState("");
  const [modalTimeframe, setModalTimeframe] = useState("");
  const [isModalSaving, setIsModalSaving] = useState(false);
  const [crudStatus, setCrudStatus] = useState<CrudStatus>({ kind: "idle" });
  const [newGoalTitle, setNewGoalTitle] = useState("");
  const [creatingGoal, setCreatingGoal] = useState(false);
  
  const statusTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setStatus = useCallback((next: CrudStatus, autoDismissMs = 3000) => {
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

  useEffect(() => {
    return () => {
      if (statusTimeoutRef.current) clearTimeout(statusTimeoutRef.current);
    };
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [periodList, fiscalYearList, data, user] = await Promise.all([
        apiJson<StrategicPeriod[]>("/api/ref/strategic-periods"),
        apiJson<FiscalYear[]>("/api/ref/fiscal-years"),
        fetchHierarchy(),
        apiJson<Me>("/api/auth/me")
      ]);
      setPeriods(periodList);
      setFiscalYears(fiscalYearList);
      setGoalStrategicPeriodId((prev) => prev || periodList[0]?.id || "");
      setGoalFiscalYearId((prev) => prev || fiscalYearList[0]?.id || "");
      setKpiFiscalYearId((prev) => prev || fiscalYearList[0]?.id || "");
      setNodes(data);
      setMe(user);
      setExpandedIds(new Set(collectAllIds(data)));
      setSelectedId(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void Promise.resolve().then(() => load());
  }, [load]);

  const filtered = useMemo(() => filterTree(nodes, search), [nodes, search]);
  const selected = useMemo(() => (selectedId ? findNodePath(nodes, selectedId) : null), [nodes, selectedId]);
  const { stats, total } = useMemo(() => countStats(nodes), [nodes]);
  const flatNodes = useMemo(() => flattenNodes(nodes), [nodes]);
  
  const parentTypeById = useMemo(() => {
    const map: Record<string, NodeType | undefined> = {};
    for (const item of flatNodes) {
      map[item.id] = item.type;
    }
    return map;
  }, [flatNodes]);

  const getNodesByType = useCallback((type: NodeType) => {
    return flatNodes.filter(item => item.type === type);
  }, [flatNodes]);

  const runAndReload = useCallback(
    async (task: () => Promise<void>, options?: { loadingMessage?: string; successMessage?: string }) => {
      if (options?.loadingMessage) {
        setStatus({ kind: "loading", message: options.loadingMessage });
      }
      try {
        await task();
        await load();
        if (options?.successMessage) {
          setStatus({ kind: "success", message: options.successMessage });
        }
      } catch (e) {
        setStatus({
          kind: "error",
          message: (e as Error).message || "Operation failed."
        });
        throw e;
      }
    },
    [load, setStatus]
  );

  const openCreateModal = (type: NodeType, parent?: HierarchyNode) => {
    if (!canManageHierarchy) return;
    setModalMode("create");
    setCreateType(type);
    setParentNode(parent || null);
    setModalTitle("");
    setModalTimeframe("");
    setModalOpen(true);
  };

  const openEditModal = (node: HierarchyNode) => {
    if (!canManageHierarchy) return;
    setModalMode("edit");
    setEditingNode(node);
    setCreateType(node.type);
    setModalTitle(node.title);
    setModalTimeframe(node.timeframe || "");
    setModalOpen(true);
  };

  const handleModalSave = async () => {
    if (!canManageHierarchy) return;
    if (!modalTitle.trim()) return;
    setIsModalSaving(true);
    
    try {
      if (modalMode === "edit" && editingNode) {
        await runAndReload(
          async () => {
            if (editingNode.type === "goal") {
              await apiJson(`/api/ref/goals/${editingNode.id}`, { method: "PATCH", body: JSON.stringify({ title: modalTitle.trim() }) });
            } else if (editingNode.type === "strategicObjective") {
              await apiJson(`/api/ref/strategic-objectives/${editingNode.id}`, { method: "PATCH", body: JSON.stringify({ title: modalTitle.trim() }) });
            } else if (editingNode.type === "strategicOutcome") {
              await apiJson(`/api/ref/strategic-outcomes/${editingNode.id}`, { method: "PATCH", body: JSON.stringify({ title: modalTitle.trim() }) });
            } else if (editingNode.type === "keyAction") {
              await apiJson(`/api/ref/key-strategic-actions/${editingNode.id}`, { method: "PATCH", body: JSON.stringify({ title: modalTitle.trim() }) });
            } else {
              await apiJson(`/api/ref/strategic-kpis/${editingNode.id}`, {
                method: "PATCH",
                body: JSON.stringify({ title: modalTitle.trim(), timeframe: modalTimeframe || undefined })
              });
            }
          },
          { loadingMessage: "Updating...", successMessage: `${kpiHierarchyRoleLabel(editingNode, parentTypeById)} updated.` }
        );
      } else {
        // Create mode
        await runAndReload(
          async () => {
            if (createType === "goal") {
              if (!goalStrategicPeriodId || !goalFiscalYearId) throw new Error("Select strategic period and fiscal year.");
              await apiJson("/api/ref/goals", {
                method: "POST",
                body: JSON.stringify({
                  title: modalTitle.trim(),
                  strategicPeriodId: goalStrategicPeriodId,
                  fiscalYearId: goalFiscalYearId
                })
              });
            } else if (createType === "strategicObjective" && parentNode) {
              await apiJson("/api/ref/strategic-objectives", {
                method: "POST",
                body: JSON.stringify({ title: modalTitle.trim(), goalId: parentNode.id })
              });
            } else if (createType === "strategicOutcome" && parentNode) {
              await apiJson("/api/ref/strategic-outcomes", {
                method: "POST",
                body: JSON.stringify({ title: modalTitle.trim(), strategicObjectiveId: parentNode.id })
              });
            } else if (createType === "keyAction" && parentNode) {
              await apiJson("/api/ref/key-strategic-actions", {
                method: "POST",
                body: JSON.stringify({ title: modalTitle.trim(), strategicOutcomeId: parentNode.id })
              });
            } else if (createType === "kpi" && parentNode) {
              if (!kpiFiscalYearId) throw new Error("Select KPI fiscal year first.");
              const parentPath = findNodePath(nodes, parentNode.id);
              const keyActionInPath = parentPath?.path.find((n) => n.type === "keyAction");
              const keyStrategicActionId = keyActionInPath?.id;
              if (!keyStrategicActionId) throw new Error("Missing Key Strategic Action context.");

              const parentIsSpecificActivity =
                parentNode.type === "kpi" &&
                Boolean(parentNode.parentId && parentTypeById[parentNode.parentId] === "keyAction");

              if (parentNode.type === "kpi" && !parentIsSpecificActivity) {
                throw new Error("KPIs can only be added under a Key Strategic Action (Specific activity) or under a Specific activity.");
              }

              if (parentIsSpecificActivity && !modalTimeframe.trim()) {
                throw new Error("KPI timeframe is required when adding a KPI under a Specific activity.");
              }

              await apiJson("/api/ref/strategic-kpis", {
                method: "POST",
                body: JSON.stringify({
                  title: modalTitle.trim(),
                  timeframe: modalTimeframe || undefined,
                  keyStrategicActionId,
                  fiscalYearId: kpiFiscalYearId,
                  ...(parentIsSpecificActivity ? { parentStrategicKpiId: parentNode.id } : {})
                })
              });
            }
          },
          {
            loadingMessage: "Creating...",
            successMessage: `${modalCreateTargetLabel(createType, parentNode)} created.`
          }
        );
        if (parentNode) {
          setExpandedIds((prev) => new Set(prev).add(parentNode.id));
        }
      }
      setModalOpen(false);
    } catch {
      // Error handled by runAndReload
    } finally {
      setIsModalSaving(false);
    }
  };

  const handleDelete = async (node: HierarchyNode) => {
    if (!canManageHierarchy) return;
    const ok = window.confirm(`Delete "${node.title}" and all children?`);
    if (!ok) return;
    
    await runAndReload(
      async () => {
        if (node.type === "goal") {
          await apiJson(`/api/ref/goals/${node.id}`, { method: "DELETE" });
        } else if (node.type === "strategicObjective") {
          await apiJson(`/api/ref/strategic-objectives/${node.id}`, { method: "DELETE" });
        } else if (node.type === "strategicOutcome") {
          await apiJson(`/api/ref/strategic-outcomes/${node.id}`, { method: "DELETE" });
        } else if (node.type === "keyAction") {
          await apiJson(`/api/ref/key-strategic-actions/${node.id}`, { method: "DELETE" });
        } else {
          await apiJson(`/api/ref/strategic-kpis/${node.id}`, { method: "DELETE" });
        }
      },
      { loadingMessage: "Deleting...", successMessage: `${kpiHierarchyRoleLabel(node, parentTypeById)} deleted.` }
    );
    if (selectedId === node.id) setSelectedId(null);
  };

  const handleCreateGoalFromHeader = async () => {
    if (!canManageHierarchy) return;
    if (!newGoalTitle.trim()) return;
    if (!goalStrategicPeriodId || !goalFiscalYearId) {
      setError("Select strategic period and fiscal year before creating a goal.");
      return;
    }
    setCreatingGoal(true);
    try {
      await runAndReload(
        () =>
          apiJson("/api/ref/goals", {
            method: "POST",
            body: JSON.stringify({
              title: newGoalTitle.trim(),
              strategicPeriodId: goalStrategicPeriodId,
              fiscalYearId: goalFiscalYearId
            })
          }),
        { loadingMessage: "Creating goal...", successMessage: "Goal created." }
      );
      setNewGoalTitle("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setCreatingGoal(false);
    }
  };

  const expandAll = () => setExpandedIds(new Set(collectAllIds(filtered)));
  const collapseAll = () => setExpandedIds(new Set());
  const toggle = (id: string) =>
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const select = (id: string) => setSelectedId(id);

  const isBusy = loading || crudStatus.kind === "loading";
  const statusVisible = crudStatus.kind !== "idle";
  const canManageHierarchy = roleHasAtLeast(me?.role, "Manager");

  const modalCreateLabel = modalCreateTargetLabel(createType, parentNode);
  const modalEditLabel = editingNode ? kpiHierarchyRoleLabel(editingNode, parentTypeById) : "";
  const showModalKpiTimeframe =
    (modalMode === "create" && createType === "kpi" && parentNode?.type === "kpi") ||
    (modalMode === "edit" && editingNode?.type === "kpi");

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100 p-4 md:p-6">
      <style>{`
        @keyframes strategyProgressSlide {
          0% { transform: translateX(-100%); }
          100% { transform: translateX(400%); }
        }
        @keyframes slideInFromRight {
          from { transform: translateX(100%); }
          to { transform: translateX(0); }
        }
        .animate-in {
          animation: slideInFromRight 0.3s ease-out;
        }
      `}</style>
      
      {isBusy ? (
        <div
          className="fixed inset-x-0 top-0 z-50 h-1 overflow-hidden bg-blue-100"
          role="progressbar"
          aria-label="Refreshing strategy hierarchy"
        >
          <div
            className="h-full w-1/4 bg-blue-500"
            style={{ animation: "strategyProgressSlide 1.2s ease-in-out infinite" }}
          />
        </div>
      ) : null}
      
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
                {crudStatus.kind === "loading" ? "Working..." : crudStatus.kind === "success" ? "Success" : "Error"}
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
      
      <div className="mx-auto max-w-7xl space-y-4">
        {/* Header with Stats Cards */}
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          {(["goal", "strategicObjective", "strategicOutcome", "keyAction", "kpi"] as NodeType[]).map((type) => {
            const style = TYPE_STYLES[type];
            const Icon = style.icon;
            return (
              <button
                key={type}
                onClick={() => setActiveTab(type === "goal" ? "goals" : type === "strategicObjective" ? "objectives" : type === "strategicOutcome" ? "outcomes" : type === "keyAction" ? "actions" : "kpis")}
                className={`rounded-xl border bg-white p-3 text-left shadow-sm transition hover:shadow-md ${
                  activeTab === (type === "goal" ? "goals" : type === "strategicObjective" ? "objectives" : type === "strategicOutcome" ? "outcomes" : type === "keyAction" ? "actions" : "kpis")
                    ? `ring-2 ring-${style.color}-300`
                    : ""
                }`}
              >
                <div className="flex items-center gap-2">
                  <div className={`rounded-lg p-1.5 bg-${style.color}-50`}>
                    <Icon className={`h-4 w-4 text-${style.color}-600`} />
                  </div>
                  <div className="text-xs text-slate-500">{style.label}</div>
                </div>
                <div className="mt-1 text-xl font-bold text-slate-800">{stats[type]}</div>
              </button>
            );
          })}
        </div>

        {/* Tabs */}
        <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex flex-wrap border-b border-slate-200">
            {TAB_LIST.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`flex items-center gap-2 px-4 py-3 text-sm font-medium transition ${
                    isActive
                      ? "border-b-2 border-slate-800 text-slate-800"
                      : "text-slate-500 hover:text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Tab Content */}
          <div className="p-4">
            {/* Hierarchy Tab */}
            {activeTab === "hierarchy" && (
              <>
                <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                  <div className="relative w-full lg:max-w-md">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search by node title..."
                      className="w-full rounded-md border border-slate-300 py-2 pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-2 py-1">
                      <select
                        className="w-36 rounded border border-slate-300 px-2 py-1 text-sm"
                        value={goalStrategicPeriodId}
                        onChange={(e) => setGoalStrategicPeriodId(e.target.value)}
                      >
                        <option value="">Strategic period</option>
                        {periods.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                      <select
                        className="w-28 rounded border border-slate-300 px-2 py-1 text-sm"
                        value={goalFiscalYearId}
                        onChange={(e) => setGoalFiscalYearId(e.target.value)}
                      >
                        <option value="">Goal FY</option>
                        {fiscalYears.map((fy) => (
                          <option key={fy.id} value={fy.id}>
                            FY {fy.year}
                          </option>
                        ))}
                      </select>
                      {canManageHierarchy ? (
                        <>
                          <input
                            value={newGoalTitle}
                            onChange={(e) => setNewGoalTitle(e.target.value)}
                            placeholder="New goal title"
                            className="w-44 rounded border border-slate-300 px-2 py-1 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300"
                          />
                          <button
                            type="button"
                            onClick={() => void handleCreateGoalFromHeader()}
                            disabled={creatingGoal || !newGoalTitle.trim()}
                            className="inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2 py-1 text-xs text-emerald-700 disabled:opacity-50"
                          >
                            <Plus className="h-3.5 w-3.5" />
                            {creatingGoal ? "Adding..." : "Add goal"}
                          </button>
                        </>
                      ) : null}
                    </div>
                    <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-700">
                      KPI fiscal year
                      <select
                        className="rounded border border-slate-300 px-2 py-1 text-sm"
                        value={kpiFiscalYearId}
                        onChange={(e) => setKpiFiscalYearId(e.target.value)}
                      >
                        <option value="">Select FY</option>
                        {fiscalYears.map((fy) => (
                          <option key={fy.id} value={fy.id}>
                            FY {fy.year}
                          </option>
                        ))}
                      </select>
                    </div>
                    {!canManageHierarchy ? (
                      <p className="text-xs text-slate-500">
                        View-only mode. Only System Admin, CEO, and Manager roles can create, edit, or delete hierarchy nodes.
                      </p>
                    ) : null}
                    <button
                      type="button"
                      onClick={expandAll}
                      className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
                    >
                      Expand all
                    </button>
                    <button
                      type="button"
                      onClick={collapseAll}
                      className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
                    >
                      Collapse all
                    </button>
                  </div>
                </div>

                {selected?.path?.length ? (
                  <div className="mb-4 flex flex-wrap items-start gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    <GitBranch className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    {selected.path.map((item, i) => (
                      <span key={item.id} className="break-words whitespace-pre-wrap">
                        {i > 0 ? " / " : ""}
                        {item.title}
                      </span>
                    ))}
                  </div>
                ) : null}

                <ErrorBoundary key={boundaryKey} onRetry={() => { setBoundaryKey((k) => k + 1); void load(); }}>
                  <div className="max-h-[70vh] overflow-auto pr-1">
                    {loading ? <LoadingSkeleton /> : null}
                    {!loading && error ? (
                      <div className="rounded-xl border border-rose-200 bg-rose-50 p-6 text-center">
                        <p className="text-sm text-rose-700">{error}</p>
                        <button type="button" onClick={() => void load()} className="mt-3 rounded-md border border-rose-300 bg-white px-3 py-1.5 text-sm text-rose-700">
                          Retry
                        </button>
                      </div>
                    ) : null}
                    {!loading && !error && (
                      <div className="space-y-2">
                        {filtered.map((node) => (
                          <TreeNode
                            key={node.id}
                            node={node}
                            level={0}
                            expandedIds={expandedIds}
                            onToggle={toggle}
                            onSelect={select}
                            selectedId={selectedId}
                            onEdit={openEditModal}
                            onDelete={handleDelete}
                            onAddChild={(parent) => openCreateModal(allowedChildType[parent.type]!, parent)}
                            canManageHierarchy={canManageHierarchy}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                </ErrorBoundary>
              </>
            )}

            {/* List Views for each type */}
            {activeTab !== "hierarchy" && (
              <div className="space-y-3 max-h-[70vh] overflow-auto">
                {(() => {
                  let items: FlatNodeItem[] = [];
                  if (activeTab === "goals") items = getNodesByType("goal");
                  else if (activeTab === "objectives") items = getNodesByType("strategicObjective");
                  else if (activeTab === "outcomes") items = getNodesByType("strategicOutcome");
                  else if (activeTab === "actions") items = getNodesByType("keyAction");
                  else if (activeTab === "kpis") items = getNodesByType("kpi");
                  
                  return items.map((item) => {
                    const style = TYPE_STYLES[item.type];
                    const Icon = style.icon;
                    return (
                      <button
                        key={item.id}
                        onClick={() => {
                          setActiveTab("hierarchy");
                          select(item.id);
                        }}
                        className="w-full rounded-xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:shadow-md"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <Icon className={`h-4 w-4 text-${style.color}-500 shrink-0`} />
                              <p className="font-semibold text-slate-900 break-words">{item.title}</p>
                            </div>
                            {item.timeframe && <p className="mt-1 text-xs text-slate-400">Timeframe: {item.timeframe}</p>}
                          </div>
                          <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] ${style.badge}`}>
                            {style.label}
                          </span>
                        </div>
                      </button>
                    );
                  });
                })()}
                {(() => {
                  let itemsLength = 0;
                  if (activeTab === "goals") itemsLength = getNodesByType("goal").length;
                  else if (activeTab === "objectives") itemsLength = getNodesByType("strategicObjective").length;
                  else if (activeTab === "outcomes") itemsLength = getNodesByType("strategicOutcome").length;
                  else if (activeTab === "actions") itemsLength = getNodesByType("keyAction").length;
                  else if (activeTab === "kpis") itemsLength = getNodesByType("kpi").length;
                  
                  return itemsLength === 0 && canManageHierarchy && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-8 text-center">
                      <p className="text-slate-500">No items found.</p>
                      <button
                        onClick={() => {
                          const typeMap: Record<string, NodeType> = {
                            goals: "goal",
                            objectives: "strategicObjective",
                            outcomes: "strategicOutcome",
                            actions: "keyAction",
                            kpis: "kpi"
                          };
                          openCreateModal(typeMap[activeTab]);
                        }}
                        className="mt-3 inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-sm text-emerald-700"
                      >
                        <Plus className="h-4 w-4" />
                        Create first
                      </button>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>
        </div>

        <footer className="text-center text-sm text-slate-500">
          Showing {total} nodes in the current hierarchy.
        </footer>
      </div>

      {/* Slide-out Modal */}
      <SlideOutModal
        isOpen={modalOpen && canManageHierarchy}
        onClose={() => setModalOpen(false)}
        title={modalMode === "create" ? `Create ${modalCreateLabel}` : `Edit ${modalEditLabel}`}
        onSave={handleModalSave}
        saveLabel={modalMode === "create" ? "Create" : "Save Changes"}
        isSaving={isModalSaving}
      >
        <div className="space-y-4">
          {modalMode === "create" && createType === "goal" && (
            <div className="space-y-2">
              <label className="text-sm font-medium">Strategic Period</label>
              <select
                value={goalStrategicPeriodId}
                onChange={(e) => setGoalStrategicPeriodId(e.target.value)}
                className="w-full rounded-md border border-slate-300 p-2 text-sm"
              >
                <option value="">Select period</option>
                {periods.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
              <label className="text-sm font-medium">Fiscal Year</label>
              <select
                value={goalFiscalYearId}
                onChange={(e) => setGoalFiscalYearId(e.target.value)}
                className="w-full rounded-md border border-slate-300 p-2 text-sm"
              >
                <option value="">Select FY</option>
                {fiscalYears.map(fy => <option key={fy.id} value={fy.id}>FY {fy.year}</option>)}
              </select>
            </div>
          )}
          
          {modalMode === "create" && createType === "kpi" && (
            <div>
              <label className="text-sm font-medium">Fiscal year</label>
              <select
                value={kpiFiscalYearId}
                onChange={(e) => setKpiFiscalYearId(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-300 p-2 text-sm"
              >
                <option value="">Select FY</option>
                {fiscalYears.map(fy => <option key={fy.id} value={fy.id}>FY {fy.year}</option>)}
              </select>
              {parentNode?.type === "keyAction" ? (
                <p className="mt-1 text-xs text-slate-500">
                  This row is a Specific activity (under the selected key action). Add a KPI under it when you need a measured timeframe.
                </p>
              ) : null}
            </div>
          )}
          
          <div>
            <label className="text-sm font-medium">Title</label>
            <input
              value={modalTitle}
              onChange={(e) => setModalTitle(e.target.value)}
              placeholder={`Enter ${modalMode === "create" ? modalCreateLabel : "title"}...`}
              className="mt-1 w-full rounded-md border border-slate-300 p-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
          
          {showModalKpiTimeframe ? (
            <div>
              <label className="text-sm font-medium">
                Timeframe
                {modalMode === "create" && parentNode?.type === "kpi" ? (
                  <span className="font-normal text-rose-600"> (required)</span>
                ) : (
                  <span className="font-normal text-slate-500"> (optional)</span>
                )}
              </label>
              <input
                value={modalTimeframe}
                onChange={(e) => setModalTimeframe(e.target.value)}
                placeholder="e.g., Q1 2024, Annual, etc."
                className="mt-1 w-full rounded-md border border-slate-300 p-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300"
              />
            </div>
          ) : null}
          
          {parentNode && modalMode === "create" && (
            <div className="rounded-md bg-slate-50 p-3 text-sm">
              <p className="text-slate-500">Parent: <span className="font-medium text-slate-700">{parentNode.title}</span></p>
            </div>
          )}
        </div>
      </SlideOutModal>
    </div>
  );
}
