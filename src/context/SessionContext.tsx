import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  getMe,
  loginAccount,
  logoutAccount,
  registerAccount,
  updateRunningProfile,
} from '../lib/api';
import type { RunningProfileInput, User } from '../types';

interface SessionValue {
  user: User | null;
  loading: boolean;
  register: (input: {
    username: string;
    password: string;
    birthDate?: string | null;
  }) => Promise<User>;
  login: (input: { username: string; password: string }) => Promise<User>;
  logout: () => void;
  updateRunning: (input: RunningProfileInput) => Promise<User>;
  reload: () => Promise<void>;
}

const SessionContext = createContext<SessionValue | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setUser(await getMe());
    } catch {
      // Keep public pages usable if the profile request temporarily fails.
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  const register = useCallback(
    async (input: { username: string; password: string; birthDate?: string | null }) => {
      const created = await registerAccount(input);
      setUser(created);
      return created;
    },
    [],
  );

  const login = useCallback(async (input: { username: string; password: string }) => {
    const loggedIn = await loginAccount(input);
    setUser(loggedIn);
    return loggedIn;
  }, []);

  const logout = useCallback(() => {
    logoutAccount();
    setUser(null);
  }, []);

  const updateRunning = useCallback(async (input: RunningProfileInput) => {
    const updated = await updateRunningProfile(input);
    setUser(updated);
    return updated;
  }, []);

  const value = useMemo<SessionValue>(
    () => ({ user, loading, register, login, logout, updateRunning, reload }),
    [user, loading, register, login, logout, updateRunning, reload],
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionValue {
  const value = useContext(SessionContext);
  if (!value) throw new Error('useSession must be used inside SessionProvider');
  return value;
}
