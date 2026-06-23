"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { apiJson } from "@/lib/api";

type TcRow = {
  id: string;
  code: string;
  name: string;
  tcManagerUserId: string | null;
  tcManager: { id: string; name: string; email?: string } | null;
};

type UserOpt = { id: string; name: string; email?: string };

export function TechnicalCommitteesPanel({ canManage }: { canManage: boolean }) {
  const [rows, setRows] = useState<TcRow[]>([]);
  const [users, setUsers] = useState<UserOpt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({ code: "", name: "", tcManagerUserId: "" });
  const [editId, setEditId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState({ code: "", name: "", tcManagerUserId: "" });

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [tcRows, userRows] = await Promise.all([
        apiJson<TcRow[]>("/api/ref/technical-committees"),
        canManage
          ? apiJson<UserOpt[]>("/api/ref/user-options").catch(() => [] as UserOpt[])
          : Promise.resolve([] as UserOpt[])
      ]);
      setRows(tcRows);
      setUsers(userRows);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [canManage]);

  useEffect(() => {
    void load();
  }, [load]);

  const onCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setSaving(true);
    setError(null);
    try {
      await apiJson("/api/ref/technical-committees", {
        method: "POST",
        body: JSON.stringify({
          code: form.code.trim(),
          name: form.name.trim(),
          tcManagerUserId: form.tcManagerUserId || null
        })
      });
      setForm({ code: "", name: "", tcManagerUserId: "" });
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const startEdit = (row: TcRow) => {
    setEditId(row.id);
    setEditForm({
      code: row.code,
      name: row.name,
      tcManagerUserId: row.tcManagerUserId ?? ""
    });
  };

  const saveEdit = async () => {
    if (!editId || !canManage) return;
    setSaving(true);
    setError(null);
    try {
      await apiJson(`/api/ref/technical-committees/${editId}`, {
        method: "PATCH",
        body: JSON.stringify({
          code: editForm.code.trim(),
          name: editForm.name.trim(),
          tcManagerUserId: editForm.tcManagerUserId || null
        })
      });
      setEditId(null);
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-lg font-semibold text-slate-900">Technical committees</h2>
      <p className="mt-1 text-sm text-slate-600">
        Each TC has one <strong>TC manager</strong> who maintains standards SSOT counts. Link committees to
        corporate standards KPI lines on the Corporate Card.
      </p>
      {error ? <p className="mt-2 text-sm text-rose-700">{error}</p> : null}
      {loading ? (
        <p className="mt-4 text-sm text-slate-500">Loading committees…</p>
      ) : (
        <div className="mt-4 overflow-x-auto rounded-xl border border-slate-100">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
              <tr>
                <th className="p-3">Code</th>
                <th className="p-3">Name</th>
                <th className="p-3">TC manager</th>
                {canManage ? <th className="p-3 w-28">Actions</th> : null}
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 4 : 3} className="p-6 text-center text-slate-500">
                    No technical committees yet.
                  </td>
                </tr>
              ) : (
                rows.map((row) =>
                  editId === row.id ? (
                    <tr key={row.id} className="border-t border-slate-100 bg-amber-50/50">
                      <td className="p-2">
                        <input
                          className="w-full rounded border border-slate-300 px-2 py-1"
                          value={editForm.code}
                          onChange={(e) => setEditForm((f) => ({ ...f, code: e.target.value }))}
                        />
                      </td>
                      <td className="p-2">
                        <input
                          className="w-full rounded border border-slate-300 px-2 py-1"
                          value={editForm.name}
                          onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                        />
                      </td>
                      <td className="p-2">
                        <select
                          className="w-full rounded border border-slate-300 px-2 py-1"
                          value={editForm.tcManagerUserId}
                          onChange={(e) => setEditForm((f) => ({ ...f, tcManagerUserId: e.target.value }))}
                        >
                          <option value="">No manager</option>
                          {users.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2">
                        <div className="flex gap-1">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void saveEdit()}
                            className="rounded bg-slate-900 px-2 py-1 text-xs font-semibold text-white"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditId(null)}
                            className="rounded border border-slate-300 px-2 py-1 text-xs"
                          >
                            Cancel
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    <tr key={row.id} className="border-t border-slate-100">
                      <td className="p-3 font-mono font-medium text-slate-900">{row.code}</td>
                      <td className="p-3 text-slate-800">{row.name}</td>
                      <td className="p-3 text-slate-700">{row.tcManager?.name ?? "—"}</td>
                      {canManage ? (
                        <td className="p-3">
                          <button
                            type="button"
                            onClick={() => startEdit(row)}
                            className="text-xs font-medium text-indigo-700 hover:underline"
                          >
                            Edit
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  )
                )
              )}
            </tbody>
          </table>
        </div>
      )}
      {canManage ? (
        <form onSubmit={onCreate} className="mt-4 grid gap-3 rounded-xl border border-dashed border-slate-200 p-4 sm:grid-cols-4">
          <label className="text-sm">
            <span className="font-medium text-slate-700">Code</span>
            <input
              required
              className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5"
              value={form.code}
              onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
              placeholder="TC 123"
            />
          </label>
          <label className="text-sm sm:col-span-2">
            <span className="font-medium text-slate-700">Name</span>
            <input
              required
              className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
          </label>
          <label className="text-sm">
            <span className="font-medium text-slate-700">TC manager</span>
            <select
              className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5"
              value={form.tcManagerUserId}
              onChange={(e) => setForm((f) => ({ ...f, tcManagerUserId: e.target.value }))}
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
              disabled={saving}
              className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 disabled:opacity-50"
            >
              {saving ? "Saving…" : "Add committee"}
            </button>
          </div>
        </form>
      ) : null}
    </section>
  );
}
