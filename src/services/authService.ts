import api from './api';
import { tokenStorage } from '../utils/tokenStorage';
import type { LoginCredentials, AuthResponse, User } from '../types';

export const authService = {
  async login(credentials: LoginCredentials): Promise<AuthResponse> {
    const { data } = await api.post<{ success: boolean; data: AuthResponse }>('/auth/login', credentials);
    return data.data;
  },

  async register(payload: {
    name: string; email: string; password: string;
    role: 'student'; rollNumber?: string;
  }): Promise<{ user: User }> {
    const { data } = await api.post<{ success: boolean; data: { user: User } }>('/auth/register', payload);
    return data.data;
  },

  async refresh(refreshToken: string): Promise<AuthResponse> {
    const { data } = await api.post('/auth/refresh', { refreshToken });
    return data.data;
  },

  async logout(): Promise<void> {
    const token = tokenStorage.get()?.token;
    if (token) await api.post('/auth/logout', {}, { headers: { Authorization: `Bearer ${token}` } });
  },

  async getMe() {
    const { data } = await api.get('/auth/me');
    return data.data;
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await api.patch('/auth/change-password', { currentPassword, newPassword });
  },
};
