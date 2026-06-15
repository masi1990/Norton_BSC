"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { apiJson } from "@/lib/api";
import { clearAccessToken, getAccessToken } from "@/lib/auth-token";

type Me = { id: string; email: string; name: string; role: string };

export function AuthGate({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [allowed, setAllowed] = useState(false);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      const q = searchParams.toString();
      const next = `${pathname}${q ? `?${q}` : ""}`;
      router.replace(`/login?next=${encodeURIComponent(next)}`);
      return;
    }

    let cancelled = false;
    apiJson<Me>("/api/auth/me")
      .then(() => {
        if (!cancelled) setAllowed(true);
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

  if (!allowed) {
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

  return <>{children}</>;
}
