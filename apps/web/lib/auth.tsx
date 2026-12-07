"use client";

// Who is logged in, for the whole app.
//
// The login cookie belongs to the API's domain, so only the browser (not the Next.js
// server) can ask "who am I?". Pages that need a user call useRequireAuth(), which
// sends visitors to /login?next=<this page> and brings them back afterwards.
import type { PublicUser } from "@repo/shared";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "./api";
import { withNext } from "./navigation";

type AuthState = {
  /** undefined = still checking, null = logged out */
  user: PublicUser | null | undefined;
  setUser: (user: PublicUser | null) => void;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null | undefined>(undefined);

  useEffect(() => {
    api<{ user: PublicUser | null }>("/auth/me")
      .then((r) => setUser(r.user))
      .catch(() => setUser(null));
  }, []);

  const logout = useCallback(async () => {
    await api("/auth/logout", { method: "POST" }).catch(() => {});
    setUser(null);
  }, []);

  return <AuthContext.Provider value={{ user, setUser, logout }}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}

/** For pages that need a logged-in user. Returns the user once known (undefined while checking). */
export function useRequireAuth() {
  const { user } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (user === null) router.replace(withNext("/login", pathname));
  }, [user, router, pathname]);

  return user ?? undefined;
}
