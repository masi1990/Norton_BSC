"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { apiJson } from "@/lib/api";

type ExecDash = {
  totalScorecards: number;
  moderatedScorecards: number;
  moderatedCoverage: number;
  averageModeratedWeightedScore: number;
  riskCounts: { Green: number; Yellow: number; Red: number };
};

type Bias = {
  totalScorecards: number;
  statusDistribution: Record<string, number>;
  kriDistribution: { green: number; yellow: number; red: number };
};

type OverlayResp = { count: number; overlays: Array<{ kriBand: string; targetProximityWarning: boolean }> };

export default function ExecutivePortalPage() {
  const [dash, setDash] = useState<ExecDash | null>(null);
  const [variance, setVariance] = useState<{ count: number } | null>(null);
  const [bias, setBias] = useState<Bias | null>(null);
  const [overlays, setOverlays] = useState<OverlayResp | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiJson<ExecDash>("/api/reports/executive-dashboard"),
      apiJson<{ count: number }>("/api/reports/variance"),
      apiJson<Bias>("/api/reports/bias-audit"),
      apiJson<OverlayResp>("/api/risk/overlays")
    ])
      .then(([d, v, b, o]) => {
        setErr(null);
        setDash(d);
        setVariance(v);
        setBias(b);
        setOverlays(o);
      })
      .catch((e: Error) => setErr(e.message));
  }, []);

  if (err) {
    return (
      <p className="text-rose-700">
        {err}{" "}
        <Link className="underline" href="/login">
          Sign in
        </Link>{" "}
        (Manager+).
      </p>
    );
  }
  if (!dash) {
    return <p className="text-slate-600">Loading executive view…</p>;
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold">4 · Executive portal</h1>
        <p className="mt-1 text-slate-600">Moderated roll-up, variance, KRI, and bias indicators.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Total scorecards</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{dash.totalScorecards}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Moderated</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{dash.moderatedScorecards}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Coverage %</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">{dash.moderatedCoverage.toFixed(1)}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <p className="text-xs font-medium text-slate-500">Avg moderated weighted</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums">
            {dash.averageModeratedWeightedScore.toFixed(2)}
          </p>
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-lg font-medium">KRI distribution (moderated set)</h2>
          <ul className="mt-2 space-y-1 text-sm">
            <li>Green: {dash.riskCounts.Green}</li>
            <li>Yellow: {dash.riskCounts.Yellow}</li>
            <li>Red: {dash.riskCounts.Red}</li>
          </ul>
        </section>
        <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h2 className="text-lg font-medium">Variance register</h2>
          <p className="mt-2 text-sm text-slate-600">
            Rows: {variance?.count ?? 0} (target vs actual cumulative, per user).
          </p>
        </section>
        {bias ? (
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-2">
            <h2 className="text-lg font-medium">Bias / fairness snapshot</h2>
            <div className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <p className="font-medium text-slate-700">By status</p>
                <ul className="text-slate-600">
                  {Object.entries(bias.statusDistribution).map(([k, v]) => (
                    <li key={k}>
                      {k}: {v}
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="font-medium text-slate-700">KRI spread (all scorecards)</p>
                <ul className="text-slate-600">
                  <li>Green: {bias.kriDistribution.green}</li>
                  <li>Yellow: {bias.kriDistribution.yellow}</li>
                  <li>Red: {bias.kriDistribution.red}</li>
                </ul>
              </div>
            </div>
          </section>
        ) : null}
        {overlays ? (
          <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm lg:col-span-2">
            <h2 className="text-lg font-medium">Risk overlays</h2>
            <p className="mt-1 text-sm text-slate-600">Sample: {overlays.count} rows (KRI + proximity flags).</p>
            <p className="mt-1 text-sm text-slate-600">
              Near-target warnings: {overlays.overlays.filter((o) => o.targetProximityWarning).length}
            </p>
          </section>
        ) : null}
      </div>
    </div>
  );
}
