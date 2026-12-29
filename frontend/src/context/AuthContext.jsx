import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../services/api.js';
import { usePrefs } from './PrefsContext.jsx';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const { adopt } = usePrefs();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const afterSignIn = useCallback(async (me) => {
    setUser(me);
    try { adopt(await api.preferences()); } catch { /* keep local settings */ }
    return me;
  }, [adopt]);

  useEffect(() => {
    api.me().then(afterSignIn).catch(() => setUser(null)).finally(() => setLoading(false));
  }, [afterSignIn]);

  const value = useMemo(() => ({
    user, loading,
    /** `onAccepted(me)` may finish an animation first: once the user is set, the signed-in layout replaces the page. */
    login: async (email, password, onAccepted) => {
      const me = await api.login({ email, password });
      await onAccepted?.(me);
      return afterSignIn(me);
    },
    register: async (body, onAccepted) => {
      const me = await api.register(body);
      await onAccepted?.(me);
      return afterSignIn(me);
    },
    logout: async () => { try { await api.logout(); } finally { setUser(null); } },
    refresh: async () => setUser(await api.me()),
  }), [user, loading, afterSignIn]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
