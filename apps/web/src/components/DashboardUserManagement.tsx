"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiJson, apiUrl, authJsonHeaders } from "@/lib/api";
import {
  formatTierWeightGuide,
  isStaffScorecardTier,
  STAFF_SCORECARD_TIERS,
  tierLabel
} from "@/lib/staffTierPolicy";

type RoleRow = { id: string; name: string };

type DeptRow = { id: string; name: string };

export type UserRow = {
  id: string;
  email: string;
  name: string;
  roleId: string;
  role: string;
  staffScorecardTier: string | null;
  isActive: boolean;
  departmentId: string | null;
  department: { id: string; name: string } | null;
  reportingManagerUserId: string | null;
  reportingManager: { id: string; name: string } | null;
};

const TIERS = STAFF_SCORECARD_TIERS;
const USER_PAGE_SIZE = 5;

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

async function apiDelete(path: string): Promise<void> {
  const res = await fetch(apiUrl(path), {
    method: "DELETE",
    headers: authJsonHeaders()
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `Request failed: ${res.status}`);
  }
}

type FormState = {
  email: string;
  name: string;
  roleId: string;
  password: string;
  staffScorecardTier: (typeof TIERS)[number];
  departmentId: string;
  reportingManagerUserId: string;
  isActive: boolean;
};

const emptyForm = (roles: RoleRow[]): FormState => ({
  email: "",
  name: "",
  roleId: roles[0]?.id ?? "",
  password: "",
  staffScorecardTier: "Normal",
  departmentId: "",
  reportingManagerUserId: "",
  isActive: true
});

export function DashboardUserManagement({
  authReady,
  canManage
}: {
  authReady: boolean;
  canManage: boolean;
}) {
  const [users, setUsers] = useState<UserRow[] | null>(null);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [departments, setDepartments] = useState<DeptRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [userPage, setUserPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<UserRow | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm([]));
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<UserRow | null>(null);
  const [resetLinkMessage, setResetLinkMessage] = useState<string | null>(null);
  const [deleteImpact, setDeleteImpact] = useState<{
    recommendation: string;
    permanentDeleteWillRemove: string[];
  } | null>(null);

  const load = useCallback(async () => {
    if (!authReady || !canManage) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [u, r, d] = await Promise.all([
        apiJson<UserRow[]>("/api/ref/users"),
        apiJson<RoleRow[]>("/api/ref/roles"),
        apiJson<DeptRow[]>("/api/ref/departments")
      ]);
      setUsers(u);
      setRoles(r);
      setDepartments(d.map((row) => ({ id: row.id, name: row.name })));
      setForm((prev) => ({ ...prev, roleId: prev.roleId || r[0]?.id || "" }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load users");
      setUsers(null);
    } finally {
      setLoading(false);
    }
  }, [authReady, canManage]);

  useEffect(() => {
    queueMicrotask(() => void load());
  }, [load]);

  useEffect(() => {
    if (!deleteTarget) {
      setDeleteImpact(null);
      return;
    }
    let cancelled = false;
    apiJson<{ recommendation: string; permanentDeleteWillRemove: string[] }>(
      `/api/ref/users/${deleteTarget.id}/deletion-impact`
    )
      .then((data) => {
        if (!cancelled) setDeleteImpact(data);
      })
      .catch(() => {
        if (!cancelled) setDeleteImpact(null);
      });
    return () => {
      cancelled = true;
    };
  }, [deleteTarget]);

  const filtered = useMemo(() => {
    if (!users) return [];
    const q = query.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.email.toLowerCase().includes(q) ||
        u.name.toLowerCase().includes(q) ||
        u.role.toLowerCase().includes(q) ||
        (u.department?.name.toLowerCase().includes(q) ?? false)
    );
  }, [users, query]);

  const userTotalPages = Math.max(1, Math.ceil(filtered.length / USER_PAGE_SIZE));
  const safeUserPage = Math.min(userPage, userTotalPages);
  const pagedUsers = filtered.slice(
    (safeUserPage - 1) * USER_PAGE_SIZE,
    safeUserPage * USER_PAGE_SIZE
  );

  useEffect(() => {
    setUserPage(1);
  }, [query]);

  if (!authReady) {
    return (
      <div className="flex min-h-[240px] items-center justify-center rounded-xl border border-slate-200 bg-white">
        <p className="text-sm text-slate-500">Checking permissions…</p>
      </div>
    );
  }

  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm(roles));
    setModalOpen(true);
  };

  const openEdit = (user: UserRow) => {
    setEditing(user);
    setResetLinkMessage(null);
    setForm({
      email: user.email,
      name: user.name,
      roleId: user.roleId,
      password: "",
      staffScorecardTier:
        user.staffScorecardTier && TIERS.includes(user.staffScorecardTier as (typeof TIERS)[number])
          ? (user.staffScorecardTier as (typeof TIERS)[number])
          : "Normal",
      departmentId: user.departmentId ?? "",
      reportingManagerUserId: user.reportingManagerUserId ?? "",
      isActive: user.isActive !== false
    });
    setModalOpen(true);
  };

  const submit = async () => {
    setSaving(true);
    setError(null);
    try {
      const deptPayload = form.departmentId ? form.departmentId : null;
      const managerPayload = form.reportingManagerUserId ? form.reportingManagerUserId : null;
      if (editing) {
        const body: Record<string, unknown> = {
          email: form.email,
          name: form.name,
          roleId: form.roleId,
          staffScorecardTier: form.staffScorecardTier,
          departmentId: deptPayload,
          reportingManagerUserId: managerPayload
        };
        if (form.password.length >= 8) body.password = form.password;
        body.isActive = form.isActive;
        await apiJson<UserRow>(`/api/ref/users/${editing.id}`, {
          method: "PATCH",
          body: JSON.stringify(body)
        });
      } else {
        const body: Record<string, unknown> = {
          email: form.email,
          name: form.name,
          roleId: form.roleId,
          staffScorecardTier: form.staffScorecardTier,
          departmentId: deptPayload,
          reportingManagerUserId: managerPayload
        };
        if (form.password.length >= 8) body.password = form.password;
        await apiJson<UserRow>("/api/ref/users", {
          method: "POST",
          body: JSON.stringify(body)
        });
      }
      setModalOpen(false);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const deactivateUser = async (user: UserRow) => {
    setSaving(true);
    setError(null);
    try {
      await apiJson(`/api/ref/users/${user.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isActive: false })
      });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Deactivate failed");
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    setError(null);
    try {
      await apiDelete(`/api/ref/users/${deleteTarget.id}`);
      setDeleteTarget(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Delete failed");
    } finally {
      setSaving(false);
    }
  };

  const copyResetLink = async () => {
    if (!editing) return;
    setResetLinkMessage(null);
    setError(null);
    try {
      const data = await apiJson<{ resetUrl: string }>(`/api/ref/users/${editing.id}/password-reset-link`, {
        method: "POST",
        body: JSON.stringify({})
      });
      await navigator.clipboard.writeText(data.resetUrl);
      setResetLinkMessage("Reset link copied to clipboard (valid for 1 hour).");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not generate reset link");
    }
  };

  if (!canManage) {
    return (
      <div className="rounded-2xl border border-violet-200 bg-gradient-to-br from-violet-50 to-white p-8 shadow-sm">
        <div className="mx-auto max-w-lg text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-violet-100 text-violet-700">
            <svg className="h-7 w-7" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden>
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={1.5}
                d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
              />
            </svg>
          </div>
          <h2 className="mt-4 text-xl font-semibold text-slate-900">User management is restricted</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Only system administrators can view and edit user accounts. If you need a new account or a role change, contact
            your SystemAdmin or use the Setup Hub for other configuration.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-xl font-semibold text-slate-900">User management</h2>
          <p className="mt-1 text-sm text-slate-600">
            Create accounts, assign roles and departments, and reset passwords for portal access.
          </p>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-violet-700 focus:outline-none focus:ring-2 focus:ring-violet-500 focus:ring-offset-2"
        >
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
          </svg>
          Add user
        </button>
      </div>

      {error ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</div>
      ) : null}

      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <label className="mb-2 block text-xs font-medium uppercase tracking-wide text-slate-500">Search</label>
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-slate-400">
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden>
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
          </span>
          <input
            type="search"
            placeholder="Filter by name, email, role, or department…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2.5 pl-10 pr-4 text-sm outline-none ring-violet-500/30 transition placeholder:text-slate-400 focus:border-violet-300 focus:bg-white focus:ring-4"
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        {loading ? (
          <div className="p-12 text-center text-sm text-slate-500">Loading users…</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[880px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80">
                  <th className="px-4 py-3 font-semibold text-slate-700">User</th>
                  <th className="px-4 py-3 font-semibold text-slate-700">Role</th>
                  <th className="px-4 py-3 font-semibold text-slate-700">Department</th>
                  <th className="px-4 py-3 font-semibold text-slate-700">Scorecard tier</th>
                  <th className="px-4 py-3 font-semibold text-slate-700">Status</th>
                  <th className="px-4 py-3 font-semibold text-slate-700 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagedUsers.map((user) => (
                  <tr key={user.id} className={`transition hover:bg-violet-50/40 ${user.isActive === false ? "bg-slate-50/70" : ""}`}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-violet-500 to-indigo-600 text-xs font-bold text-white shadow-inner">
                          {initials(user.name)}
                        </div>
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900">{user.name}</p>
                          <p className="truncate text-xs text-slate-500">{user.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                        {user.role}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{user.department?.name ?? "—"}</td>
                    <td className="px-4 py-3 text-slate-600">{tierLabel(user.staffScorecardTier)}</td>
                    <td className="px-4 py-3">
                      {user.isActive === false ? (
                        <span className="inline-flex rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-900">
                          Inactive
                        </span>
                      ) : (
                        <span className="inline-flex rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-900">
                          Active
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(user)}
                        className="mr-2 rounded-md px-2 py-1 text-xs font-medium text-violet-700 hover:bg-violet-50"
                      >
                        Edit
                      </button>
                      {user.isActive !== false ? (
                        <button
                          type="button"
                          onClick={() => void deactivateUser(user)}
                          className="mr-2 rounded-md px-2 py-1 text-xs font-medium text-amber-700 hover:bg-amber-50"
                        >
                          Deactivate
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(user)}
                        className="rounded-md px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50"
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {filtered.length === 0 ? (
              <p className="border-t border-slate-100 p-8 text-center text-sm text-slate-500">No users match your filter.</p>
            ) : null}
          </div>
        )}
        {!loading && filtered.length > USER_PAGE_SIZE ? (
          <nav
            className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-4 py-3 text-sm"
            aria-label="User list pagination"
          >
            <span className="text-slate-600">
              Page {safeUserPage} of {userTotalPages} · {filtered.length} user{filtered.length === 1 ? "" : "s"}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={safeUserPage <= 1}
                onClick={() => setUserPage((p) => Math.max(1, p - 1))}
                className="rounded-md border-2 border-slate-300 bg-white px-3 py-1.5 text-sm disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={safeUserPage >= userTotalPages}
                onClick={() => setUserPage((p) => Math.min(userTotalPages, p + 1))}
                className="rounded-md border-2 border-slate-300 bg-white px-3 py-1.5 text-sm disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </nav>
        ) : null}
      </div>

      {modalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-4 sm:items-center"
          role="dialog"
          aria-modal
          aria-labelledby="user-modal-title"
          onClick={() => setModalOpen(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="border-b border-slate-100 px-6 py-4">
              <h3 id="user-modal-title" className="text-lg font-semibold text-slate-900">
                {editing ? "Edit user" : "New user"}
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                {editing ? "Changes apply immediately after saving." : "Optional password — leave blank if onboarding separately."}
              </p>
            </div>
            <div className="space-y-4 px-6 py-5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Email</label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none ring-violet-500/25 focus:border-violet-400 focus:ring-4"
                  autoComplete="off"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Display name</label>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none ring-violet-500/25 focus:border-violet-400 focus:ring-4"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Role</label>
                <select
                  value={form.roleId}
                  onChange={(e) => setForm((f) => ({ ...f, roleId: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none ring-violet-500/25 focus:border-violet-400 focus:ring-4"
                >
                  {roles.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Department</label>
                <select
                  value={form.departmentId}
                  onChange={(e) => setForm((f) => ({ ...f, departmentId: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none ring-violet-500/25 focus:border-violet-400 focus:ring-4"
                >
                  <option value="">None</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Reporting manager</label>
                <select
                  value={form.reportingManagerUserId}
                  onChange={(e) => setForm((f) => ({ ...f, reportingManagerUserId: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none ring-violet-500/25 focus:border-violet-400 focus:ring-4"
                >
                  <option value="">None</option>
                  {(users ?? [])
                    .filter((u) => u.id !== editing?.id)
                    .map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                        {u.department?.name ? ` · ${u.department.name}` : ""}
                      </option>
                    ))}
                </select>
                <p className="mt-1 text-xs text-slate-500">
                  Manager workspace will scope to direct reports on this line.
                </p>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">Scorecard tier</label>
                <select
                  value={form.staffScorecardTier}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      staffScorecardTier: e.target.value as FormState["staffScorecardTier"]
                    }))
                  }
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none ring-violet-500/25 focus:border-violet-400 focus:ring-4"
                >
                  {TIERS.map((t) => (
                    <option key={t} value={t}>
                      {tierLabel(t)}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-slate-500">
                  {isStaffScorecardTier(form.staffScorecardTier)
                    ? `Individual card targets: ${formatTierWeightGuide(form.staffScorecardTier)}.`
                    : "Sets the BSC perspective weight targets on the individual card."}
                </p>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  Password {editing ? "(optional, min 8 chars)" : "(optional)"}
                </label>
                <input
                  type="password"
                  value={form.password}
                  onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))}
                  placeholder={editing ? "Leave blank to keep current" : "••••••••"}
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none ring-violet-500/25 focus:border-violet-400 focus:ring-4"
                  autoComplete="new-password"
                />
                {editing ? (
                  <button
                    type="button"
                    onClick={copyResetLink}
                    className="mt-2 text-xs font-medium text-violet-700 underline-offset-2 hover:underline"
                  >
                    Copy password reset link
                  </button>
                ) : null}
                {resetLinkMessage ? <p className="mt-1 text-xs text-emerald-700">{resetLinkMessage}</p> : null}
              </div>
              {editing ? (
                <label className="flex items-start gap-2 text-sm text-slate-700">
                  <input
                    type="checkbox"
                    className="mt-0.5"
                    checked={form.isActive}
                    onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
                  />
                  <span>
                    <span className="font-medium text-slate-900">Active account</span>
                    <span className="mt-0.5 block text-xs text-slate-500">
                      Inactive users can sign in in read-only mode across Plan, Do, Check, and Act.
                    </span>
                  </span>
                </label>
              ) : null}
            </div>
            <div className="flex justify-end gap-2 border-t border-slate-100 px-6 py-4">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  saving ||
                  !form.email.trim() ||
                  !form.name.trim() ||
                  !form.roleId ||
                  (!!form.password && form.password.length < 8)
                }
                onClick={submit}
                className="rounded-lg bg-violet-600 px-4 py-2 text-sm font-medium text-white hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? "Saving…" : editing ? "Save changes" : "Create user"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {deleteTarget ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4" role="dialog" aria-modal>
          <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <h4 className="text-lg font-semibold text-slate-900">Delete or deactivate user?</h4>
            <p className="mt-2 text-sm text-slate-600">
              <span className="font-medium">{deleteTarget.name}</span> ({deleteTarget.email})
            </p>
            <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
              Recommended: deactivate when someone leaves. They keep read-only access to historical scorecards.
            </p>
            {deleteImpact ? (
              <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-slate-700">
                {deleteImpact.permanentDeleteWillRemove.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-slate-500">Loading impact summary…</p>
            )}
            <div className="mt-6 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              {deleteTarget.isActive !== false ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    void deactivateUser(deleteTarget).then(() => setDeleteTarget(null));
                  }}
                  className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700 disabled:opacity-50"
                >
                  Deactivate
                </button>
              ) : null}
              <button
                type="button"
                disabled={saving}
                onClick={confirmDelete}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-medium text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {saving ? "Deleting…" : "Delete permanently"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
