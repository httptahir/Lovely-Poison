import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api, refreshSession } from "./api.js";

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(undefined); // undefined = still loading, null = signed out

  useEffect(() => {
    (async () => {
      try {
        let d = await api("/auth/me");
        if (!d.user && (await refreshSession())) d = await api("/auth/me"); // access token expired → renew silently
        setUser(d.user);
      } catch { setUser(null); }
    })();
  }, []);

  // Keep the access token fresh while the tab is open (it lives 15 minutes).
  useEffect(() => {
    if (!user) return;
    const t = setInterval(() => { refreshSession(); }, 10 * 60 * 1000);
    return () => clearInterval(t);
  }, [user]);

  const login = useCallback(async (email, password, totp) => {
    const d = await api("/auth/login", { method: "POST", body: totp ? { email, password, totp } : { email, password } });
    setUser(d.user);
  }, []);
  // Guest mode: the first time someone needs to save / upload / send, give them a private guest session (no sign-up).
  const ensureUser = useCallback(async () => {
    if (user) return user;
    const d = await api("/auth/guest", { method: "POST" });
    setUser(d.user);
    return d.user;
  }, [user]);
  const logout = useCallback(async () => {
    await api("/auth/logout", { method: "POST" }).catch(() => {});
    setUser(null);
  }, []);

  const value = useMemo(() => ({ user, setUser, login, logout, ensureUser }), [user, login, logout, ensureUser]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}