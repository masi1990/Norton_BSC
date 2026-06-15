"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { DashboardUserManagement } from "@/components/DashboardUserManagement";
import { apiJson } from "@/lib/api";
import { roleHasAtLeast } from "@/lib/app-roles";

type Me = { id: string; email: string; name: string; role: string };

export default function DashboardUsersPage() {
  const [me, setMe] = useState<Me | null>(null);
  const [authReady, setAuthReady] = useState(false);

  useEffect(() => {
    apiJson<Me>("/api/auth/me")
      .then(setMe)
      .catch(() => setMe(null))
      .finally(() => setAuthReady(true));
  }, []);

  const canManageUsers = roleHasAtLeast(me?.role, "SystemAdmin");

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link href="/dashboard" className="font-semibold text-violet-700 hover:text-violet-900">
          Dashboard
        </Link>
        <span className="text-slate-300" aria-hidden>
          /
        </span>
        <span className="text-slate-700">User management</span>
      </div>

      <DashboardUserManagement authReady={authReady} canManage={canManageUsers} />
    </div>
  );
}
