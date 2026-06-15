import { Suspense } from "react";
import { AppShell } from "@/components/AppShell";
import { AuthGate } from "@/components/AuthGate";

function SessionFallback() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-100 text-sm text-slate-600">
      Loading session…
    </div>
  );
}

export default function MainPortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<SessionFallback />}>
      <AuthGate>
        <AppShell>{children}</AppShell>
      </AuthGate>
    </Suspense>
  );
}
