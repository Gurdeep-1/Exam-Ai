import React, { createContext, useContext, useReducer, useEffect, useCallback } from 'react';
import type { User, AuthState, LoginCredentials, AuthResponse, UserRole } from '../types';
import { authService } from '../services/authService';
import { socketService } from '../services/socketService';
import { tokenStorage } from '../utils/tokenStorage';

// ── State ──────────────────────────────────────────────────
type AuthAction =
  | { type: 'LOGIN_START' }
  | { type: 'LOGIN_SUCCESS'; payload: AuthResponse }
  | { type: 'LOGIN_FAILURE'; payload: string }
  | { type: 'LOGOUT' }
  | { type: 'REFRESH_TOKEN'; payload: string }
  | { type: 'UPDATE_USER'; payload: Partial<User> };

const initialState: AuthState & { error: string | null; isAuthenticating: boolean } = {
  user:             null,
  token:            null,
  isAuthenticated:  false,
  isLoading:        true,
  isAuthenticating: false,
  error:            null,
};

function authReducer(state: typeof initialState, action: AuthAction): typeof initialState {
  switch (action.type) {
    case 'LOGIN_START':
      return { ...state, isAuthenticating: true, error: null };
    case 'LOGIN_SUCCESS':
      return {
        ...state,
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

// ── Provider ───────────────────────────────────────────────
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(authReducer, initialState);

  // Rehydrate from storage on mount
  useEffect(() => {
    let mounted = true;
    const timeout = setTimeout(() => {
      if (!mounted) return;
      // Safety timeout: if rehydration takes too long, just logout
      console.warn('[Auth] Rehydration timeout, logging out');
      dispatch({ type: 'LOGOUT' });
    }, 5000);

    (async () => {
      try {
        const stored = tokenStorage.get();
        if (stored?.token && stored?.user) {
          if (!mounted) return;
          dispatch({
            type: 'LOGIN_SUCCESS',
            payload: { user: stored.user, token: stored.token, refreshToken: stored.refreshToken ?? '' },
          });
          clearTimeout(timeout);
          return;
        }

        // Try session rehydration using stored user + refresh token (sessionStorage)
        try {
          const userJson = sessionStorage.getItem('examai_user');
          const refreshToken = sessionStorage.getItem('examai_refresh');
          if (userJson && refreshToken) {
            // Exchange refresh token for a fresh access token
            try {
              const resp = await authService.refresh(refreshToken);
              if (!mounted) return;
              const auth = { ...resp, user: resp.user ?? JSON.parse(userJson) };
              tokenStorage.set(auth);
              dispatch({ type: 'LOGIN_SUCCESS', payload: auth });
              clearTimeout(timeout);
              return;
            } catch (e) {
              console.warn('[Auth] Session refresh failed:', (e as Error).message);
              // fallthrough to logout
            }
          }
        } catch (e) {
          console.warn('[Auth] Session storage error:', (e as Error).message);
        }

        if (!mounted) return;
        dispatch({ type: 'LOGOUT' });
        clearTimeout(timeout);
      } catch (err) {
        console.error('[Auth] Rehydration error:', err);
        if (mounted) {
          dispatch({ type: 'LOGOUT' });
          clearTimeout(timeout);
        }
      }
    })();
    return () => { 
      mounted = false;
      clearTimeout(timeout);
    };
  }, []);

  // Auto-refresh token 5 minutes before expiry
  useEffect(() => {
    if (!state.token) return;
    const payload = parseJwt(state.token);
    if (!payload?.exp) return;
    const expVal = typeof payload.exp === 'number' ? payload.exp : Number(payload.exp);
    if (Number.isNaN(expVal)) { logout(); return; }
    const remaining = expVal * 1000 - Date.now();
    const msUntilRefresh = Math.max(1000, remaining - Math.min(5 * 60 * 1000, remaining / 3));
    const timer = setTimeout(refreshToken, msUntilRefresh);
    return () => clearTimeout(timer);
  }, [state.token]);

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
    socketService.disconnect();
    tokenStorage.clear();
    dispatch({ type: 'LOGOUT' });
  }, []);

  const refreshToken = useCallback(async () => {
    try {
      const stored = tokenStorage.get();
      if (!stored?.refreshToken) { logout(); return; }
      const renewed = await authService.refresh(stored.refreshToken);
      if (tokenStorage.get()?.refreshToken !== stored.refreshToken) return;
      const { token } = renewed;
      tokenStorage.set({ ...stored, ...renewed });
      dispatch({ type: 'REFRESH_TOKEN', payload: token });
    } catch {
      logout();
    }
  }, [logout]);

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
