"use client";

import { Suspense, useEffect, useState } from "react";
import { SetupsWorkspace } from "@/components/SetupsWorkspace";
import { apiJson } from "@/lib/api";
import { roleHasAtLeast } from "@/lib/app-roles";

type Me = { id: string; role: string; name: string };

export default function SetupHubPage() {
  const [me, setMe] = useState<Me | null | undefined>(undefined);

  useEffect(() => {
    apiJson<Me>("/api/auth/me")
      .then(setMe)
      .catch(() => setMe(null));
  }, []);

  if (me === undefined) {
    return <p className="p-4 text-sm text-slate-600">Loading setup hub...</p>;
  }

  if (!me) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-900">
        <p className="font-semibold">Sign in required</p>
        <p className="mt-1 text-sm">You must be signed in to view the setup hub.</p>
      </div>
    );
  }

  const canAdmin = roleHasAtLeast(me.role, "SystemAdmin");

  return (
    <Suspense fallback={<p className="p-4 text-sm text-slate-600">Loading setup workspace...</p>}>
      <SetupsWorkspace view={canAdmin ? "admin" : "readonly"} />
    </Suspense>
  );
}
