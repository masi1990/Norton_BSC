"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { QuadrantTotalsReportPanel } from "@/components/QuadrantTotalsReportPanel";
import { apiJson } from "@/lib/api";
import { canViewQuadrantTotalsReport, type Perspective } from "@/lib/quadrant-totals";

type Me = { id: string; email: string; name: string; role: string };

export default function QuadrantTotalsReportPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [me, setMe] = useState<Me | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const fiscalYearId = searchParams.get("fiscalYearId") ?? undefined;
  const departmentId = searchParams.get("departmentId") ?? undefined;
  const perspectiveParam = searchParams.get("perspective");

  useEffect(() => {
    apiJson<Me>("/api/auth/me")
      .then(setMe)
      .catch(() => setMe(null))
      .finally(() => setAuthReady(true));
  }, []);

  useEffect(() => {
    if (!authReady) return;
    if (!canViewQuadrantTotalsReport(me?.role)) {
      router.replace("/dashboard");
    }
  }, [authReady, me?.role, router]);

  if (!authReady) {
    return <p className="text-slate-600">Loading…</p>;
  }

  if (!canViewQuadrantTotalsReport(me?.role)) {
    return (
      <p className="text-rose-700">
        This report is available to CEO and Manager roles only.{" "}
        <Link className="underline" href="/dashboard">
          Back to dashboard
        </Link>
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-amber-900">
            CEO / Manager report
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Quadrant totals report</h1>
          <p className="mt-1 max-w-2xl text-sm text-slate-600">
            Per-employee weighted scores by balanced-scorecard quadrant across all performance views.
          </p>
        </div>
        <Link
          href="/dashboard"
          className="shrink-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
        >
          Back to dashboard
        </Link>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <QuadrantTotalsReportPanel
          variant="page"
          fiscalYearId={fiscalYearId}
          departmentId={departmentId}
          initialPerspective={
            perspectiveParam === "Financial" ||
            perspectiveParam === "Customer" ||
            perspectiveParam === "InternalProcess" ||
            perspectiveParam === "LearningAndGrowth"
              ? (perspectiveParam as Perspective)
              : undefined
          }
        />
      </section>
    </div>
  );
}
