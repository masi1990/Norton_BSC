"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect } from "react";

/** Evidence and scorecard editing live on the main staff workspace (modal). */
export default function StaffScorecardDetailRedirect() {
  const router = useRouter();
  const params = useParams();
  const id = params.id as string;

  useEffect(() => {
    router.replace(id ? "/staff" : "/staff");
  }, [id, router]);

  return <p className="text-sm text-slate-600">Redirecting to scorecard workspace…</p>;
}
