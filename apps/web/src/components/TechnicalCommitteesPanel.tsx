"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { ListPanel } from "@/components/ListPanel";
import { ApiRequestError, apiJson } from "@/lib/api";

type TcRow = {
  id: string;
  code: string;
  name: string;
  tcManagerUserId: string | null;
  tcManager: { id: string; name: string; email?: string } | null;
};

type UserOpt = { id: string; name: string; email?: string };

type CrudStatus =
  | { kind: "idle" }
  | { kind: "loading"; message: string }
  | { kind: "success"; message: string }
  | { kind: "error"; message: string };

type TechnicalCommitteesPanelProps = {
  canManage: boolean;
  onCountChange?: (count: number) => void;
};

function normalizeCode(code: string): string {
  return code.trim().replace(/\s+/g, " ");
}

function codesMatch(a: string, b: string): boolean {
  return normalizeCode(a).toLowerCase() === normalizeCode(b).toLowerCase();
}

function findLocalCodeConflict(rows: TcRow[], code: string, excludeId?: string): string | null {
  const normalized = normalizeCode(code);
  if (!normalized) return "Committee code is required";
  const match = rows.find((row) => row.id !== excludeId && codesMatch(row.code, normalized));
  if (!match) return null;
  return `A committee with code "${match.code}" already exists`;
}

function sortRows(rows: TcRow[]): TcRow[] {
  return [...rows].sort((a, b) => a.code.localeCompare(b.code, undefined, { sensitivity: "base" }));
}

export function TechnicalCommitteesPanel({ canManage, onCountChange }: TechnicalCommitteesPanelProps) {
  const [rows, setRows] = useState<TcRow[]>([]);
  const [users, setUsers] = useState<UserOpt[]>([]);
  const [initialLoading, setInitialLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [form, setForm] = useState({ code: "", name: "", tcManagerUserId: "" });
  const [formErrors, setFormErrors] = useState<{ code?: string; name?: string }>({});
  const [editId, setEditId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ code: "", name: "", tcManagerUserId: "" });
  const [editErrors, setEditErrors] = useState<{ code?: string; name?: string }>({});
  const [status, setStatus] = useState<CrudStatus>({ kind: "idle" });
  const statusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearStatusTimer = () => {
    if (statusTimerRef.current) {
      clearTimeout(statusTimerRef.current);
      statusTimerRef.current = null;
    }
  };

  const showStatus = useCallback((next: CrudStatus) => {
    clearStatusTimer();
    setStatus(next);
    if (next.kind === "success" || next.kind === "error") {
      statusTimerRef.current = setTimeout(() => setStatus({ kind: "idle" }), 6000);
    }
  }, []);

  useEffect(() => () => clearStatusTimer(), []);

  const load = useCallback(async () => {
    setInitialLoading(true);
    setLoadError(null);
    try {
      const [tcRows, userRows] = await Promise.all([
        apiJson<TcRow[]>("/api/ref/technical-committees"),
        canManage
          ? apiJson<UserOpt[]>("/api/ref/user-options").catch(() => [] as UserOpt[])
          : Promise.resolve([] as UserOpt[])
      ]);
      const sorted = sortRows(tcRows);
      setRows(sorted);
      setUsers(userRows);
      onCountChange?.(sorted.length);
    } catch (e) {
      const message = (e as Error).message;
      setLoadError(message);
      showStatus({ kind: "error", message: `Could not load committees: ${message}` });
    } finally {
      setInitialLoading(false);
    }
  }, [canManage, onCountChange, showStatus]);

  useEffect(() => {
    void load();
  }, [load]);

  const validateCreateForm = (): boolean => {
    const code = normalizeCode(form.code);
    const name = form.name.trim();
    const nextErrors: { code?: string; name?: string } = {};
    const codeConflict = findLocalCodeConflict(rows, code);
    if (codeConflict) nextErrors.code = codeConflict;
    if (!name) nextErrors.name = "Committee name is required";
    setFormErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const onCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage || creating) return;
    if (!validateCreateForm()) {
      showStatus({ kind: "error", message: "Fix validation errors before saving." });
      return;
    }
    setCreating(true);
    setFormErrors({});
    showStatus({ kind: "loading", message: "Adding committee…" });
    try {
      const created = await apiJson<TcRow>("/api/ref/technical-committees", {
        method: "POST",
        body: JSON.stringify({
          code: normalizeCode(form.code),
          name: form.name.trim(),
          tcManagerUserId: form.tcManagerUserId || null
        })
      });
      setForm({ code: "", name: "", tcManagerUserId: "" });
      setRows((prev) => {
        const next = sortRows([...prev.filter((row) => row.id !== created.id), created]);
        onCountChange?.(next.length);
        return next;
      });
      showStatus({ kind: "success", message: `Committee "${created.code}" added.` });
    } catch (err) {
      const message =
        err instanceof ApiRequestError
          ? err.message
          : (err as Error).message || "Could not add committee";
      if (err instanceof ApiRequestError && err.code === "DUPLICATE_TC_CODE") {
        setFormErrors((prev) => ({ ...prev, code: message }));
      }
      showStatus({ kind: "error", message });
    } finally {
      setCreating(false);
    }
  };

  const startEdit = (row: TcRow) => {
    setEditId(row.id);
    setEditErrors({});
    setEditForm({
      code: row.code,
      name: row.name,
      tcManagerUserId: row.tcManagerUserId ?? ""
    });
  };

  const validateEditForm = (): boolean => {
    const code = normalizeCode(editForm.code);
    const name = editForm.name.trim();
    const nextErrors: { code?: string; name?: string } = {};
    const codeConflict = findLocalCodeConflict(rows, code, editId ?? undefined);
    if (codeConflict) nextErrors.code = codeConflict;
    if (!name) nextErrors.name = "Committee name is required";
    setEditErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const saveEdit = async () => {
    if (!editId || !canManage || editSaving) return;
    if (!validateEditForm()) {
      showStatus({ kind: "error", message: "Fix validation errors before saving." });
      return;
    }
    setEditSaving(true);
    setEditErrors({});
    showStatus({ kind: "loading", message: "Saving changes…" });
    try {
      const updated = await apiJson<TcRow>(`/api/ref/technical-committees/${editId}`, {
        method: "PATCH",
        body: JSON.stringify({
          code: normalizeCode(editForm.code),
          name: editForm.name.trim(),
          tcManagerUserId: editForm.tcManagerUserId || null
        })
      });
      setEditId(null);
      setRows((prev) => sortRows(prev.map((row) => (row.id === updated.id ? updated : row))));
      showStatus({ kind: "success", message: `Committee "${updated.code}" updated.` });
    } catch (err) {
      const message =
        err instanceof ApiRequestError
          ? err.message
          : (err as Error).message || "Could not save committee";
      if (err instanceof ApiRequestError && err.code === "DUPLICATE_TC_CODE") {
        setEditErrors((prev) => ({ ...prev, code: message }));
      }
      showStatus({ kind: "error", message });
    } finally {
      setEditSaving(false);
    }
  };

  const filterItem = useMemo(
    () => (row: TcRow, query: string) => {
      const q = query.toLowerCase();
      return (
        row.code.toLowerCase().includes(q) ||
        row.name.toLowerCase().includes(q) ||
        (row.tcManager?.name ?? "").toLowerCase().includes(q)
      );
    },
    []
  );

  const statusVisible = status.kind !== "idle";
  const busy = creating || editSaving;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      {statusVisible ? (
        <div className="fixed right-4 top-4 z-[100] max-w-sm" role="status" aria-live="polite">
          <div
            className={`flex items-start gap-3 rounded-lg border px-4 py-3 shadow-lg ${
              status.kind === "loading"
                ? "border-blue-200 bg-blue-50"
                : status.kind === "success"
                  ? "border-emerald-200 bg-emerald-50"
                  : "border-rose-200 bg-rose-50"
            }`}
          >
            <div className="mt-0.5">
              {status.kind === "loading" ? (
                <Loader2 className="h-4 w-4 animate-spin text-blue-600" aria-hidden />
              ) : status.kind === "success" ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden />
              ) : (
                <AlertCircle className="h-4 w-4 text-rose-600" aria-hidden />
              )}
            </div>
            <div className="min-w-0 flex-1 text-sm">
              <p
                className={`font-medium ${
                  status.kind === "loading"
                    ? "text-blue-900"
                    : status.kind === "success"
                      ? "text-emerald-900"
                      : "text-rose-900"
                }`}
              >
                {status.kind === "loading" ? "Working…" : status.kind === "success" ? "Saved" : "Could not save"}
              </p>
              <p className="mt-0.5 text-slate-700">{status.message}</p>
            </div>
          </div>
        </div>
      ) : null}

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Technical committees</h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Each TC has one <strong>TC manager</strong> who maintains standards SSOT counts. Link committees to
            corporate standards KPI lines on the Corporate Card.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={initialLoading || busy}
          className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 shadow-sm hover:bg-slate-50 disabled:opacity-60"
        >
          {initialLoading ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              Loading…
            </>
          ) : (
            "Refresh list"
          )}
        </button>
      </div>

      {loadError ? (
        <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
          <p className="font-medium">Could not load committees</p>
          <p className="mt-1">{loadError}</p>
          <button
            type="button"
            onClick={() => void load()}
            className="mt-2 text-sm font-semibold text-rose-800 underline hover:no-underline"
          >
            Try again
          </button>
        </div>
      ) : null}

      {initialLoading ? (
        <div className="mt-6 flex items-center gap-2 text-sm text-slate-600" role="status">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          Loading committees…
        </div>
      ) : (
        <div className="mt-6">
          <ListPanel
            items={rows}
            pageSize={8}
            searchPlaceholder="Search by code, name, or manager…"
            filterItem={filterItem}
            emptyMessage="No technical committees yet. Add one below."
            getItemKey={(row) => row.id}
            header={
              <p className="text-sm text-slate-600">
                {rows.length} committee{rows.length === 1 ? "" : "ies"} registered
              </p>
            }
            renderItem={(row) =>
              editId === row.id ? (
                <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-4">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="text-sm">
                      <span className="font-medium text-slate-700">Code</span>
                      <input
                        className={`mt-1 w-full rounded border px-2 py-1.5 ${
                          editErrors.code ? "border-rose-400 bg-rose-50" : "border-slate-300"
                        }`}
                        value={editForm.code}
                        onChange={(e) => setEditForm((f) => ({ ...f, code: e.target.value }))}
                        disabled={editSaving}
                      />
                      {editErrors.code ? <span className="mt-1 block text-xs text-rose-700">{editErrors.code}</span> : null}
                    </label>
                    <label className="text-sm sm:col-span-2">
                      <span className="font-medium text-slate-700">Name</span>
                      <input
                        className={`mt-1 w-full rounded border px-2 py-1.5 ${
                          editErrors.name ? "border-rose-400 bg-rose-50" : "border-slate-300"
                        }`}
                        value={editForm.name}
                        onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                        disabled={editSaving}
                      />
                      {editErrors.name ? <span className="mt-1 block text-xs text-rose-700">{editErrors.name}</span> : null}
                    </label>
                    <label className="text-sm sm:col-span-3">
                      <span className="font-medium text-slate-700">TC manager</span>
                      <select
                        className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5"
                        value={editForm.tcManagerUserId}
                        onChange={(e) => setEditForm((f) => ({ ...f, tcManagerUserId: e.target.value }))}
                        disabled={editSaving}
                      >
                        <option value="">No manager</option>
                        {users.map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={editSaving}
                      onClick={() => void saveEdit()}
                      className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      {editSaving ? (
                        <>
                          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                          Saving…
                        </>
                      ) : (
                        "Save"
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={editSaving}
                      onClick={() => setEditId(null)}
                      className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-2 rounded-xl border border-slate-200 bg-slate-50/50 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-mono text-sm font-semibold text-slate-900">{row.code}</p>
                    <p className="text-sm text-slate-800">{row.name}</p>
                    <p className="text-xs text-slate-600">Manager: {row.tcManager?.name ?? "—"}</p>
                  </div>
                  {canManage ? (
                    <button
                      type="button"
                      onClick={() => startEdit(row)}
                      disabled={busy}
                      className="shrink-0 text-xs font-semibold text-indigo-700 hover:underline disabled:opacity-50"
                    >
                      Edit
                    </button>
                  ) : null}
                </div>
              )
            }
          />
        </div>
      )}

      {canManage ? (
        <form
          onSubmit={onCreate}
          className="mt-6 grid gap-3 rounded-xl border border-dashed border-slate-200 bg-slate-50/30 p-4 sm:grid-cols-4"
        >
          <p className="sm:col-span-4 text-sm font-semibold text-slate-800">Add committee</p>
          <label className="text-sm">
            <span className="font-medium text-slate-700">Code</span>
            <input
              required
              className={`mt-1 w-full rounded border px-2 py-1.5 ${
                formErrors.code ? "border-rose-400 bg-rose-50" : "border-slate-300 bg-white"
              }`}
              value={form.code}
              onChange={(e) => {
                setForm((f) => ({ ...f, code: e.target.value }));
                if (formErrors.code) setFormErrors((prev) => ({ ...prev, code: undefined }));
              }}
              placeholder="TC 123"
              disabled={creating}
            />
            {formErrors.code ? <span className="mt-1 block text-xs text-rose-700">{formErrors.code}</span> : null}
          </label>
          <label className="text-sm sm:col-span-2">
            <span className="font-medium text-slate-700">Name</span>
            <input
              required
              className={`mt-1 w-full rounded border px-2 py-1.5 ${
                formErrors.name ? "border-rose-400 bg-rose-50" : "border-slate-300 bg-white"
              }`}
              value={form.name}
              onChange={(e) => {
                setForm((f) => ({ ...f, name: e.target.value }));
                if (formErrors.name) setFormErrors((prev) => ({ ...prev, name: undefined }));
              }}
              disabled={creating}
            />
            {formErrors.name ? <span className="mt-1 block text-xs text-rose-700">{formErrors.name}</span> : null}
          </label>
          <label className="text-sm">
            <span className="font-medium text-slate-700">TC manager</span>
            <select
              className="mt-1 w-full rounded border border-slate-300 bg-white px-2 py-1.5"
              value={form.tcManagerUserId}
              onChange={(e) => setForm((f) => ({ ...f, tcManagerUserId: e.target.value }))}
              disabled={creating}
            >
              <option value="">Select manager</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          </label>
          <div className="sm:col-span-4">
            <button
              type="submit"
              disabled={creating || initialLoading}
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50"
            >
              {creating ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                  Saving…
                </>
              ) : (
                "Add committee"
              )}
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
