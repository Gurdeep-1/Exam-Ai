import api from './api';
import type { AuthResponse } from '../types';

export interface Challenge { challengeId: string; expiresIn: number; resendAfter: number }
export interface StaffDirectory {
  canClaim: boolean;
  accounts: { id: string; name: string; email: string; selected: boolean }[];
}
export type Method = 'email' | 'sms';
type Setup = { qr: string; secret: string };

async function post<T>(path: string, payload: object): Promise<T> {
  const { data } = await api.post<{ data: T }>('/auth/' + path, payload);
  return data.data;
}

export const identity = {
  options: async (): Promise<Record<Method, boolean>> => (await api.get('/auth/options')).data.data,
  request: (purpose: 'register' | 'login' | 'reset', destination: string, role: 'student' | 'admin') =>
    post<Challenge>('code/request', { purpose, destination, role }),
  confirm: (values: { challengeId: string; code: string; password?: string; authenticatorCode?: string;
    name?: string; rollNumber?: string; institution?: string }) =>
    post<AuthResponse | { reset: true }>('code/confirm', values),
  accounts: async (): Promise<StaffDirectory> => (await api.get('/auth/admin/accounts')).data.data,
  saveRecipients: (ids: string[]) => api.put('/auth/admin/recipients', { ids }),
  assign: (purpose: 'invite' | 'email', email: string, password: string) =>
    post<Challenge>('admin/email', { purpose, email, password }),
  confirmEmail: (challengeId: string, code: string) => post<AuthResponse>('admin/email/confirm', { challengeId, code }),
  claim: (password: string) => post<AuthResponse>('admin/claim', { password }),
  setup: (password: string) => post<Setup>('authenticator', { action: 'setup', password }),
  factor: (action: 'enable' | 'disable', password: string, code: string) =>
    post<AuthResponse>('authenticator', { action, password, code }),
};
