import axios, { type AxiosInstance, type AxiosError } from 'axios';
import { tokenStorage } from '../utils/tokenStorage';
import type { ApiResponse, ApiError } from '../types';

// ── Instance ───────────────────────────────────────────────
const api: AxiosInstance = axios.create({
  baseURL:        '/api',
  timeout:        15000,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
    'Accept':       'application/json',
  },
});

// ── Request interceptor — attach access token ──────────────
api.interceptors.request.use(
  (config) => {
    const stored = tokenStorage.get();
    if (stored?.token) {
      config.headers['Authorization'] = `Bearer ${stored.token}`;
    }
    // Add request ID for tracing (use global crypto when available)
    try {
      const rand = (globalThis as any).crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2,9)}`;
      config.headers['X-Request-ID'] = rand;
    } catch {
      config.headers['X-Request-ID'] = `${Date.now()}-${Math.random().toString(36).slice(2,9)}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// ── Response interceptor — handle 401, refresh, errors ────
let isRefreshing  = false;
let refreshQueue: Array<(token: string) => void> = [];

api.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<{ message: string; code: string }>) => {
    const original = error.config as typeof error.config & { _retry?: boolean };

    // Auto-refresh on 401 TOKEN_EXPIRED
    if (
      error.response?.status === 401 &&
      error.response.data?.code === 'TOKEN_EXPIRED' &&
      !original._retry
    ) {
      original._retry = true;

      if (isRefreshing) {
        // Queue requests while refreshing
        return new Promise((resolve) => {
          refreshQueue.push((token) => {
            original.headers!['Authorization'] = `Bearer ${token}`;
            resolve(api(original));
          });
        });
      }

      isRefreshing = true;
      try {
        const stored = tokenStorage.get();
        if (!stored?.refreshToken) throw new Error('No refresh token');

        const { data } = await axios.post<ApiResponse<{ token: string; refreshToken: string }>>(
          '/api/auth/refresh',
          { refreshToken: stored.refreshToken }
        );

        const newToken = data.data.token;
        tokenStorage.updateToken(newToken);

        // Flush queue
        refreshQueue.forEach(cb => cb(newToken));
        refreshQueue = [];

        original.headers!['Authorization'] = `Bearer ${newToken}`;
        return api(original);
      } catch {
        tokenStorage.clear();
        window.location.href = '/login';
        return Promise.reject(error);
      } finally {
        isRefreshing = false;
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
