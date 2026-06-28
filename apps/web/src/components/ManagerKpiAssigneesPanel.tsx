"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { apiJson } from "@/lib/api";

type Fy = { id: string; year: number; isActive?: boolean };
type UserOption = { id: string; name: string; departmentId?: string | null };

type SupervisedLine = {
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

type ListResponse = {
  fiscalYearId: string;
  count: number;
  items: SupervisedLine[];
};

type Props = {
  fiscalYearId?: string;
};

export function ManagerKpiAssigneesPanel({ fiscalYearId: fiscalYearIdProp }: Props) {
  const [fys, setFys] = useState<Fy[]>([]);
  const [fyId, setFyId] = useState(fiscalYearIdProp ?? "");
  const [lines, setLines] = useState<SupervisedLine[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [workingLineId, setWorkingLineId] = useState<string | null>(null);
  const [addForLineId, setAddForLineId] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState("");

  useEffect(() => {
    if (fiscalYearIdProp) setFyId(fiscalYearIdProp);
  }, [fiscalYearIdProp]);

  useEffect(() => {
    void (async () => {
      try {
        const [fyRows, userRows] = await Promise.all([
          apiJson<Fy[]>("/api/ref/fiscal-years"),
          apiJson<UserOption[]>("/api/ref/user-options")
        ]);
        setFys(fyRows);
        setUsers(userRows);
        if (!fyId) {
          setFyId(fyRows.find((row) => row.isActive)?.id ?? fyRows[0]?.id ?? "");
        }
      } catch (e) {
        setError((e as Error).message);
      }
    })();
  }, [fyId]);

  const load = useCallback(async () => {
    if (!fyId) {
      setLines([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await apiJson<ListResponse>(
        `/api/manager/supervised-kpi-lines?fiscalYearId=${encodeURIComponent(fyId)}`
      );
      setLines(data.items);
    } catch (e) {
      setError((e as Error).message);
      setLines([]);
    } finally {
      setLoading(false);
    }
  }, [fyId]);

  useEffect(() => {
    void load();
  }, [load]);

  const linesByDept = useMemo(() => {
    const map = new Map<string, SupervisedLine[]>();
    for (const line of lines) {
      const bucket = map.get(line.departmentName) ?? [];
      bucket.push(line);
      map.set(line.departmentName, bucket);
    }
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [lines]);

  const addAssignee = async (line: SupervisedLine) => {
    if (!fyId || !selectedUserId) return;
    setWorkingLineId(line.departmentKpiId);
    setError(null);
    try {
      await apiJson(`/api/manager/kpi-lines/${line.departmentKpiId}/assignees`, {
        method: "POST",
        body: JSON.stringify({ userId: selectedUserId, fiscalYearId: fyId })
      });
      setAddForLineId(null);
      setSelectedUserId("");
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorkingLineId(null);
    }
  };

  const removeAssignee = async (line: SupervisedLine, userId: string) => {
    if (!fyId) return;
    setWorkingLineId(line.departmentKpiId);
    setError(null);
    try {
      await apiJson(
        `/api/manager/kpi-lines/${line.departmentKpiId}/assignees/${userId}?fiscalYearId=${encodeURIComponent(fyId)}`,
        { method: "DELETE" }
      );
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setWorkingLineId(null);
    }
  };

  const candidateUsers = (line: SupervisedLine) => {
    const taken = new Set([
      line.owner?.id,
      line.supervisorUserId,
      ...line.assignees.map((row) => row.id)
    ]);
    return users
      .filter((user) => !taken.has(user.id))
      .sort((a, b) => a.name.localeCompare(b.name));
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-cyan-200 bg-cyan-50 p-4 text-sm text-cyan-950">
        <p className="font-semibold">KPI assignees</p>
        <p className="mt-1 text-cyan-900">
          Add or remove assignees on KPI lines you supervise. Changes sync back to the corporate scorecard and
          materialize individual scorecard lines. You cannot change the KPI owner here.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">Fiscal year</span>
          <select
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            value={fyId}
            onChange={(e) => setFyId(e.target.value)}
          >
            {fys.map((fy) => (
              <option key={fy.id} value={fy.id}>
                FY {fy.year}
                {fy.isActive ? " (active)" : ""}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error ? <p className="text-sm text-rose-700">{error}</p> : null}
      {loading ? <p className="text-sm text-slate-600">Loading supervised KPI lines…</p> : null}

      {!loading && lines.length === 0 ? (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
          No KPI lines where you can manage assignees for this fiscal year.
        </p>
      ) : null}

      {!loading && linesByDept.map(([departmentName, deptLines]) => (
        <section key={departmentName} className="space-y-3">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{departmentName}</h3>
          {deptLines.map((line) => {
            const displayTitle = line.initiativeTitle
              ? `${line.kpiTitle} · ${line.initiativeTitle}`
              : line.kpiTitle;
            const isAdding = addForLineId === line.departmentKpiId;
            const isWorking = workingLineId === line.departmentKpiId;
            const candidates = candidateUsers(line);

            return (
              <article
                key={line.departmentKpiId}
                className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      KPI {line.kpiNo} · {line.perspective}
                    </p>
                    <h4 className="font-semibold text-slate-900">{displayTitle}</h4>
                    <p className="mt-1 text-sm text-slate-600">
                      Owner: <span className="font-medium">{line.owner?.name ?? "—"}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    className="rounded-lg border border-cyan-700 bg-cyan-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-cyan-900 disabled:opacity-50"
                    disabled={isWorking}
                    onClick={() => {
                      setAddForLineId(isAdding ? null : line.departmentKpiId);
                      setSelectedUserId("");
                    }}
                  >
                    {isAdding ? "Cancel" : "Add assignee"}
                  </button>
                </div>

                <div className="mt-3">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Assignees</p>
                  {line.assignees.length === 0 ? (
                    <p className="mt-1 text-sm text-slate-500">No assignees yet.</p>
                  ) : (
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {line.assignees.map((assignee) => (
                        <li
                          key={assignee.id}
                          className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-sm"
                        >
                          <span>{assignee.name}</span>
                          <button
                            type="button"
                            className="text-rose-700 hover:text-rose-900 disabled:opacity-50"
                            disabled={isWorking}
                            onClick={() => void removeAssignee(line, assignee.id)}
                            aria-label={`Remove ${assignee.name}`}
                          >
                            ×
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {isAdding ? (
                  <form
                    className="mt-3 flex flex-wrap items-end gap-2 border-t border-slate-100 pt-3"
                    onSubmit={(e: FormEvent) => {
                      e.preventDefault();
                      void addAssignee(line);
                    }}
                  >
                    <label className="min-w-[220px] flex-1 text-sm">
                      <span className="mb-1 block font-medium text-slate-700">Employee</span>
                      <select
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                        value={selectedUserId}
                        onChange={(e) => setSelectedUserId(e.target.value)}
                        required
                      >
                        <option value="">Select employee…</option>
                        {candidates.map((user) => (
                          <option key={user.id} value={user.id}>
                            {user.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="submit"
                      className="rounded-lg bg-cyan-800 px-4 py-2 text-sm font-semibold text-white hover:bg-cyan-900 disabled:opacity-50"
                      disabled={isWorking || !selectedUserId}
                    >
                      {isWorking ? "Adding…" : "Add"}
                    </button>
                  </form>
                ) : null}
              </article>
            );
          })}
        </section>
      ))}
    </div>
  );
}
