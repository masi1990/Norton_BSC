"use client";

import { FormEvent, Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { apiJson, apiUrl } from "@/lib/api";
import { getAccessToken, setAccessToken } from "@/lib/auth-token";
import { getPostLoginPath, safeReturnPath } from "@/lib/post-login";

type Me = { id: string; email: string; name: string; role: string };

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [hydrating, setHydrating] = useState(true);

  useEffect(() => {
    const token = getAccessToken();
    if (!token) {
      queueMicrotask(() => setHydrating(false));
      return;
    }
    let cancelled = false;
    apiJson<Me>("/api/auth/me")
      .then((me) => {
        if (!cancelled) {
          const next = safeReturnPath(searchParams.get("next"));
          router.replace(next ?? getPostLoginPath(me.role));
        }
      })
      .catch(() => {
        if (!cancelled) setHydrating(false);
      });
    return () => {
      cancelled = true;
    };
  }, [router, searchParams]);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setMessage("Signing in…");
    try {
      const res = await fetch(apiUrl("/api/auth/login"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password })
      });
      const data = (await res.json()) as { accessToken?: string; error?: string };
      if (!res.ok) {
        setMessage(data.error ?? "Login failed");
        return;
      }
      if (data.accessToken) {
        setAccessToken(data.accessToken);
      }

      const nextParam = safeReturnPath(searchParams.get("next"));
      let destination = nextParam ?? "/pdca";
      if (!nextParam && data.accessToken) {
        try {
          const meRes = await fetch(apiUrl("/api/auth/me"), {
            headers: { Authorization: `Bearer ${data.accessToken}` }
          });
          if (meRes.ok) {
            const me = (await meRes.json()) as { role?: string };
            destination = getPostLoginPath(me.role);
          }
        } catch {
          destination = getPostLoginPath(undefined);
        }
      }

      setMessage("Signed in.");
      router.replace(destination);
      router.refresh();
    } catch {
      setMessage("Unable to reach the server. Try again later.");
    } finally {
      setSubmitting(false);
    }
  };

  if (hydrating) {
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 bg-slate-50 p-6 text-slate-900">
        <div className="flex flex-col items-center gap-3 text-slate-600">
          <div
            className="h-9 w-9 animate-spin rounded-full border-2 border-slate-300 border-t-slate-800"
            aria-hidden
          />
          <p className="text-sm font-medium">Checking session…</p>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 bg-slate-50 p-6 text-slate-900">
      <div className="text-center">
        <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">ARSO Balance Scorecard (BSC)</p>
        <h1 className="mt-2 text-2xl font-semibold">Sign in</h1>
        <p className="mt-1 text-sm text-slate-600">Performance Management System</p>
      </div>
      <form className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-sm" onSubmit={onSubmit}>
        <label className="block text-sm font-medium text-slate-700">
          <span>Email</span>
          <input
            type="email"
            required
            autoComplete="email"
            className="mt-1 w-full rounded border border-slate-300 bg-white p-2 text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          <div className="flex items-center justify-between gap-2">
            <span>Password</span>
            <Link
              href="/reset-password"
              className="text-xs font-normal text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline"
            >
              Reset password
            </Link>
          </div>
          <input
            type="password"
            required
            autoComplete="current-password"
            minLength={8}
            className="mt-1 w-full rounded border border-slate-300 bg-white p-2 text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded bg-slate-900 py-2 text-white disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? "Signing in…" : "Sign in"}
        </button>
      </form>
      <p className="text-center text-sm text-slate-600">{message}</p>
    </main>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center bg-slate-50 p-6">
          <div className="flex flex-col items-center gap-3 text-slate-600">
            <div
              className="h-9 w-9 animate-spin rounded-full border-2 border-slate-300 border-t-slate-800"
              aria-hidden
            />
            <p className="text-sm">Loading…</p>
          </div>
        </main>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
