import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { apiRequest } from "./api";
import type { User } from "../types/api";

interface AuthValue { token: string | null; user: User | null; ready: boolean; signIn: (email: string, password: string) => Promise<void>; signUp: (email: string, password: string) => Promise<void>; signOut: () => void }
const AuthContext = createContext<AuthValue | null>(null);
const storedToken = () => localStorage.getItem("api-lens-token");
function hashSession(): { token: string; user: User } | null {
  if (!window.location.hash.startsWith("#oauth_token=")) return null;
  const params = new URLSearchParams(window.location.hash.slice(1));
  const token = params.get("oauth_token"); const rawUser = params.get("oauth_user");
  if (!token || !rawUser) return null;
  try { return { token, user: JSON.parse(rawUser) as User }; } catch { return null; }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const callbackSession = typeof window === "undefined" ? null : hashSession();
  const [token, setToken] = useState<string | null>(() => storedToken() ?? callbackSession?.token ?? null);
  const [user, setUser] = useState<User | null>(() => {
    if (callbackSession) return callbackSession.user;
    try { const raw = localStorage.getItem("api-lens-user"); return raw ? JSON.parse(raw) as User : null; } catch { return null; }
  });
  const accept = (result: { token: string; user: User }) => {
    localStorage.setItem("api-lens-token", result.token);
    localStorage.setItem("api-lens-user", JSON.stringify(result.user));
    setToken(result.token); setUser(result.user);
  };
  useEffect(() => {
    if (!callbackSession) return;
    accept(callbackSession);
    window.history.replaceState(null, "", "/");
  }, []);
  const value = useMemo<AuthValue>(() => ({
    token, user, ready: true,
    async signIn(email, password) { accept(await apiRequest("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) })); },
    async signUp(email, password) { accept(await apiRequest("/api/auth/signup", { method: "POST", body: JSON.stringify({ email, password }) })); },
    signOut() { localStorage.removeItem("api-lens-token"); localStorage.removeItem("api-lens-user"); setToken(null); setUser(null); },
  }), [token, user]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
