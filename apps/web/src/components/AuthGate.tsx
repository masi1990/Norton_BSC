"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { apiJson } from "@/lib/api";
import { clearAccessToken, getAccessToken } from "@/lib/auth-token";
import { SessionProvider, type SessionUser } from "@/lib/session";

export function AuthGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [session, setSession] = useState<SessionUser | null | undefined>(undefined);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      const q = searchParams.toString();
      const next = `${pathname}${q ? `?${q}` : ""}`;
      router.replace(`/login?next=${encodeURIComponent(next)}`);
      return;
    }

    let cancelled = false;
    apiJson<SessionUser>("/api/auth/me")
      .then((me) => {
        if (!cancelled) setSession({ ...me, isActive: me.isActive !== false });
      })
      .catch(() => {
        clearAccessToken();
        const q = searchParams.toString();
        const next = `${pathname}${q ? `?${q}` : ""}`;
        router.replace(`/login?next=${encodeURIComponent(next)}`);
      });

    return () => {
      cancelled = true;
    };
  }, [pathname, router, searchParams]);

  if (session === undefined) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-100 text-slate-700">
        <div
          className="h-9 w-9 animate-spin rounded-full border-2 border-slate-300 border-t-slate-800"
          aria-hidden
        />
        <p className="text-sm font-medium">Checking your session…</p>
      </div>
    );
  }

  return <SessionProvider user={session}>{children}</SessionProvider>;
}
