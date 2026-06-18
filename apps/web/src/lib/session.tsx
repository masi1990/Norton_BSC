"use client";

import { createContext, useContext } from "react";

export type SessionUser = {
  id: string;
  email: string;
  name: string;
  role: string;
  isActive: boolean;
};

const SessionContext = createContext<SessionUser | null>(null);

export function SessionProvider({
  user,
  children
}: {
  user: SessionUser | null;
  children: React.ReactNode;
}) {
  return <SessionContext.Provider value={user}>{children}</SessionContext.Provider>;
}

export function useSession() {
  return useContext(SessionContext);
}

/** True when the signed-in account is inactive (view-only across Plan / Do / Check / Act). */
export function useIsReadOnlySession() {
  const session = useSession();
  return session != null && session.isActive === false;
}

export function canWriteWithSession(user: { isActive?: boolean } | null | undefined) {
  return user?.isActive !== false;
}
