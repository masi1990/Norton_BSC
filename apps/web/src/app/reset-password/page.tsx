"use client";

import { FormEvent, Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { apiUrl } from "@/lib/api";

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const token = searchParams.get("token");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const onRequestReset = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError("");
    setMessage("Submitting…");
    try {
      const res = await fetch(apiUrl("/api/auth/forgot-password"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email })
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setMessage("");
        setError(data.error ?? "Request failed");
        return;
      }
      setMessage(data.message ?? "If an account exists for that email, a reset link has been sent.");
    } catch {
      setMessage("");
      setError("Unable to reach the server. Try again later.");
    } finally {
      setSubmitting(false);
    }
  };

  const onSetPassword = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError("");
    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      setSubmitting(false);
      return;
    }
    setMessage("Updating password…");
    try {
      const res = await fetch(apiUrl("/api/auth/reset-password"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password })
      });
      const data = (await res.json()) as { message?: string; error?: string };
      if (!res.ok) {
        setMessage("");
        setError(data.error ?? "Password reset failed");
        return;
      }
      setMessage(data.message ?? "Password updated.");
      setTimeout(() => router.replace("/login"), 1500);
    } catch {
      setMessage("");
      setError("Unable to reach the server. Try again later.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center gap-6 bg-slate-50 p-6 text-slate-900">
      <div className="text-center">
        <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">ARSO Balance Scorecard (BSC)</p>
        <h1 className="mt-2 text-2xl font-semibold">{token ? "Set a new password" : "Reset password"}</h1>
        <p className="mt-1 text-sm text-slate-600">Performance Management System</p>
      </div>

      {token ? (
        <form
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
          onSubmit={onSetPassword}
        >
          <label className="block text-sm font-medium text-slate-700">
            <span>New password</span>
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              className="mt-1 w-full rounded border border-slate-300 bg-white p-2 text-slate-900 focus:border-slate-500 focus:outline-none"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            <span>Confirm password</span>
            <input
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              className="mt-1 w-full rounded border border-slate-300 bg-white p-2 text-slate-900 focus:border-slate-500 focus:outline-none"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
            />
          </label>
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded bg-slate-900 py-2 text-white disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "Updating…" : "Update password"}
          </button>
        </form>
      ) : (
        <form
          className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
          onSubmit={onRequestReset}
        >
          <p className="text-sm text-slate-600">
            Enter your email address. If an account is registered, you will receive a secure reset link.
          </p>
          <label className="block text-sm font-medium text-slate-700">
            <span>Email</span>
            <input
              type="email"
              required
              autoComplete="email"
              className="mt-1 w-full rounded border border-slate-300 bg-white p-2 text-slate-900 focus:border-slate-500 focus:outline-none"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded bg-slate-900 py-2 text-white disabled:cursor-not-allowed disabled:opacity-60"
          >
            {submitting ? "Submitting…" : "Request reset"}
          </button>
        </form>
      )}

      {error ? <p className="text-center text-sm text-red-600">{error}</p> : null}
      {message ? <p className="text-center text-sm text-slate-600">{message}</p> : null}

      <p className="text-center text-sm text-slate-600">
        <Link href="/login" className="font-medium text-slate-900 underline-offset-2 hover:underline">
          Back to sign in
        </Link>
      </p>
    </main>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center bg-slate-50 p-6">
          <p className="text-center text-sm text-slate-600">Loading…</p>
        </main>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  );
}
