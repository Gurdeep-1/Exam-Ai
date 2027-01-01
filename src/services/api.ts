import { isDemo } from '../demo/mode';
import axios, { type AxiosInstance, type AxiosError } from 'axios';
import { backendOrigin, backendReady } from './backendReady';
import { installExamTransport } from './examTransport';
import { tokenStorage } from '../utils/tokenStorage';
import type { ApiResponse, ApiError } from '../types';

// ── Instance ───────────────────────────────────────────────
const waitForServer = backendReady(backendOrigin, waiting => {
  window.dispatchEvent(new CustomEvent('examai:waking', { detail: waiting }));
});
const apiBaseUrl = backendOrigin + '/api';
const api: AxiosInstance = axios.create({
  baseURL:        apiBaseUrl,
  timeout:        15000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    'Accept':       'application/json',
  },
});

if (isDemo) {
  api.defaults.adapter = async config => (await import('../demo/adapter')).demoAdapter(config);
} else {
  installExamTransport(api);
}

// ── Request interceptor — attach access token ──────────────
api.interceptors.request.use(
  async (config) => {
    if (isDemo) return config;
    await waitForServer();
    const stored = tokenStorage.get();
    if (stored?.token && !config.headers.has('Authorization')) {
      config.headers['Authorization'] = `Bearer ${stored.token}`;
    }
    // Add request ID for tracing (use global crypto when available)
    const rand = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2,9)}`;
    config.headers['X-Request-ID'] = rand;
    return config;
  },
  (error) => Promise.reject(error)
);

// ── Response interceptor — handle 401, refresh, errors ────
let refreshInFlight: Promise<string> | null = null;

async function refreshAccessToken(): Promise<string> {
  const stored = tokenStorage.get();
  if (!stored?.refreshToken) throw new Error('Session expired');
  const { data } = await axios.post<ApiResponse<{ token: string; refreshToken: string }>>(
    apiBaseUrl + '/auth/refresh', { refreshToken: stored.refreshToken }, { timeout: 15000 }
  );
  if (tokenStorage.get()?.refreshToken !== stored.refreshToken) throw new Error('Session changed');
  tokenStorage.set({ ...stored, ...data.data });
  return data.data.token;
}

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<{ message: string; code: string }>) => {
    const original = error.config as typeof error.config & { _retry?: boolean };

    // Auto-refresh on 401 TOKEN_EXPIRED
    if (
      !isDemo && error.response?.status === 401 &&
      error.response.data?.code === 'TOKEN_EXPIRED' &&
      !original._retry
    ) {
      original._retry = true;

      try {
        refreshInFlight ??= refreshAccessToken().finally(() => { refreshInFlight = null; });
        original.headers!['Authorization'] = `Bearer ${await refreshInFlight}`;
        return api(original);
      } catch (refreshError) {
        if (axios.isAxiosError(refreshError) && refreshError.response?.status === 401) {
          tokenStorage.clear();
          window.location.href = '/login';
        }
        return Promise.reject(refreshError);
      }
    }

    // Format error for consumers
    const apiError: ApiError = {
      message:    error.response?.data?.message || error.message || 'Network error',
      code:       error.response?.data?.code    || 'NETWORK_ERROR',
      statusCode: error.response?.status        || 0,
    };

    return Promise.reject(apiError);
  }
);

export default api;
