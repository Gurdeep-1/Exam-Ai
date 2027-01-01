import React, { createContext, useContext, useReducer, useEffect, useCallback } from 'react';
import type { User, AuthState, LoginCredentials, AuthResponse, UserRole } from '../types';
import { authService } from '../services/authService';
import { disconnectSocket } from '../services/socketSession';
import { tokenStorage } from '../utils/tokenStorage';

// ── State ──────────────────────────────────────────────────
type AuthAction =
  | { type: 'RESTORE_FAILED' }
  | { type: 'LOGIN_START' }
  | { type: 'LOGIN_SUCCESS'; payload: AuthResponse }
  | { type: 'LOGIN_FAILURE'; payload: string }
  | { type: 'LOGOUT' }
  | { type: 'REFRESH_TOKEN'; payload: string }
  | { type: 'UPDATE_USER'; payload: Partial<User> };

const initialState: AuthState & { error: string | null; isAuthenticating: boolean; restoreFailed: boolean } = {
  restoreFailed:    false,
  user:             null,
  token:            null,
  isAuthenticated:  false,
  isLoading:        true,
  isAuthenticating: false,
  error:            null,
};

function authReducer(state: typeof initialState, action: AuthAction): typeof initialState {
  switch (action.type) {
    case 'RESTORE_FAILED':
      return { ...initialState, isLoading: false, restoreFailed: true };
    case 'LOGIN_START':
      return { ...state, isAuthenticating: true, error: null };
    case 'LOGIN_SUCCESS':
      return {
        ...state,
        restoreFailed:    false,
        user:             action.payload.user,
        token:            action.payload.token,
        isAuthenticated:  true,
        isLoading:        false,
        isAuthenticating: false,
        error:            null,
      };
    case 'LOGIN_FAILURE':
      return { ...state, isAuthenticating: false, error: action.payload, isAuthenticated: false };
    case 'LOGOUT':
      return { ...initialState, isLoading: false, isAuthenticating: false };
    case 'REFRESH_TOKEN':
      return { ...state, token: action.payload };
    case 'UPDATE_USER':
      return { ...state, user: state.user ? { ...state.user, ...action.payload } : null };
    default:
      return state;
  }
}

// ── Context ────────────────────────────────────────────────
type AuthContextValue = typeof initialState & {
  finishLogin: (response: AuthResponse) => void;
  login:       (credentials: LoginCredentials) => Promise<void>;
  logout:      () => void;
  refreshToken:() => Promise<void>;
  updateUser:  (data: Partial<User>) => void;
  hasRole:     (role: UserRole | UserRole[]) => boolean;
};

const AuthContext = createContext<AuthContextValue | null>(null);

// The portfolio preview never mounts the session restoration or token effects.
export function DemoSession({ user, children }: { user: User; children: React.ReactNode }) {
  function unavailable(): never { throw new Error('Account changes are unavailable in the demo.'); }
  return <AuthContext.Provider value={{
    ...initialState, user, isAuthenticated: true, isLoading: false,
    hasRole: role => Array.isArray(role) ? role.includes(user.role) : user.role === role,
    login: unavailable, finishLogin: unavailable, refreshToken: unavailable, updateUser: unavailable,
    logout: () => { /* Sign out links return to the demo chooser. */ },
  }}>{children}</AuthContext.Provider>;
}

// ── Provider ───────────────────────────────────────────────
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(authReducer, initialState);

  // The health probe and HTTP request already have bounded timeouts. Keep
  // the requested route mounted until the backend has finished waking up.
  useEffect(() => {
    let active = true;
    async function restore() {
      try {
        const stored = tokenStorage.get();
        if (stored?.token && stored.user) {
          dispatch({ type: 'LOGIN_SUCCESS', payload: stored });
          return;
        }
        const refresh = sessionStorage.getItem('examai_refresh');
        if (refresh && tokenStorage.hadSession()) {
          const auth = await authService.refresh(refresh);
          if (!active || sessionStorage.getItem('examai_refresh') !== refresh) return;
          tokenStorage.set(auth);
          dispatch({ type: 'LOGIN_SUCCESS', payload: auth });
          return;
        }
      } catch (err) {
        if (!active) return;
        const status = (err as { statusCode?: number }).statusCode;
        if (status === 401) tokenStorage.clear();
        if (tokenStorage.hadSession() && (!status || status >= 500 || status === 429)) {
          dispatch({ type: 'RESTORE_FAILED' });
          return;
        }
      }
      if (active) dispatch({ type: 'LOGOUT' });
    }
    void restore();
    return () => { active = false; };
  }, []);

  const finishLogin = useCallback((response: AuthResponse) => {
    tokenStorage.set(response);
    dispatch({ type: 'LOGIN_SUCCESS', payload: response });
  }, []);

  const login = useCallback(async (credentials: LoginCredentials) => {
    dispatch({ type: 'LOGIN_START' });
    try {
      const response = await authService.login(credentials);
      finishLogin(response);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Login failed';
      dispatch({ type: 'LOGIN_FAILURE', payload: msg });
      throw err;
    }
  }, [finishLogin]);

  const logout = useCallback(() => {
    authService.logout().catch(() => {});
    disconnectSocket();
    tokenStorage.clear();
    dispatch({ type: 'LOGOUT' });
  }, []);

  const refreshToken = useCallback(async () => {
    const stored = tokenStorage.get();
    if (!stored?.refreshToken) return;
    try {
      const renewed = await authService.refresh(stored.refreshToken);
      if (tokenStorage.get()?.refreshToken !== stored.refreshToken) return;
      tokenStorage.set(renewed);
      dispatch({ type: 'REFRESH_TOKEN', payload: renewed.token });
    } catch (err) {
      if (tokenStorage.get()?.refreshToken !== stored.refreshToken) return;
      if ((err as { statusCode?: number }).statusCode === 401) {
        logout();
      } else {
        // A temporary connection failure must not sign a student out mid-exam.
        throw err;
      }
    }
  }, [logout]);

  useEffect(() => {
    if (!state.token) return;
    const expiry = Number(parseJwt(state.token)?.exp);
    if (!Number.isFinite(expiry)) { logout(); return; }
    const remaining = expiry * 1000 - Date.now();
    const delay = Math.max(1000, remaining - Math.min(300_000, remaining / 3));
    let active = true;
    const renew = async () => {
      try {
        await refreshToken();
      } catch {
        if (active) timer = setTimeout(renew, 30_000);
      }
    };
    let timer = setTimeout(renew, delay);
    return () => { active = false; clearTimeout(timer); };
  }, [state.token, refreshToken, logout]);

  const updateUser = useCallback((data: Partial<User>) => {
    dispatch({ type: 'UPDATE_USER', payload: data });
  }, []);

  const hasRole = useCallback((role: UserRole | UserRole[]) => {
    if (!state.user) return false;
    const roles = Array.isArray(role) ? role : [role];
    return roles.includes(state.user.role);
  }, [state.user]);

  return (
    <AuthContext.Provider value={{ ...state, login, finishLogin, logout, refreshToken, updateUser, hasRole }}>
      {children}
    </AuthContext.Provider>
  );
}

// ── Hook ───────────────────────────────────────────────────
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}

// ── Utility ────────────────────────────────────────────────
function parseJwt(token: string): Record<string, unknown> | null {
  try {
    const base64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    return JSON.parse(atob(base64));
  } catch { return null; }
}
