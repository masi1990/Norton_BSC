"use client";

import { useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";

/** Legacy route — quadrant totals now live on the Act / executive page. */
export default function QuadrantTotalsRedirectPage() {
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    const query = searchParams.toString();
    router.replace(query ? `/executive?${query}` : "/executive");
  }, [router, searchParams]);

  return <p className="text-slate-600">Redirecting to Executive decisions…</p>;
}
