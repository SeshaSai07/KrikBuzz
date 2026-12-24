import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { api } from '../services/api.js';

const TOKEN_STORAGE_KEY = 'krikbuzz_auth_token';
const USER_STORAGE_KEY = 'krikbuzz_auth_user';

const AuthContext = createContext(null);

function readStoredSession() {
  try {
    const token = window.localStorage.getItem(TOKEN_STORAGE_KEY) || '';
    const rawUser = window.localStorage.getItem(USER_STORAGE_KEY);
    if (!token || !rawUser) {
      return { token: '', user: null };
    }
    const parsed = JSON.parse(rawUser);
    if (!parsed || typeof parsed !== 'object' || !parsed.email || !parsed.role) {
      return { token: '', user: null };
    }
    return { token, user: parsed };
  } catch {
    return { token: '', user: null };
  }
}

function writeStoredSession(token, user) {
  try {
    if (token && user) {
      window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
      window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
    } else {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      window.localStorage.removeItem(USER_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota/private-mode errors gracefully
  }
}

export function AuthProvider({ children }) {
  const [session, setSession] = useState(() => readStoredSession());
  const [loading, setLoading] = useState(false);

  const persistSession = useCallback((token, user) => {
    writeStoredSession(token, user);
    setSession({ token, user });
  }, []);

  const login = useCallback(
    async ({ email, password }) => {
      setLoading(true);
      try {
        const data = await api.login({ email, password });
        persistSession(data.token, data.user);
        return data.user;
      } finally {
        setLoading(false);
      }
    },
    [persistSession]
  );

  const signup = useCallback(
    async ({ name, email, password }) => {
      setLoading(true);
      try {
        const data = await api.signup({ name, email, password });
        persistSession(data.token, data.user);
        return data.user;
      } finally {
        setLoading(false);
      }
    },
    [persistSession]
  );

  const logout = useCallback(() => {
    persistSession('', null);
  }, [persistSession]);

  const value = useMemo(
    () => ({
      token: session.token,
      user: session.user,
      isAuthenticated: Boolean(session.token && session.user),
      isAdmin: session.user?.role === 'admin',
      loading,
      login,
      signup,
      logout,
    }),
    [session, loading, login, signup, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside an AuthProvider.');
  }
  return context;
}
