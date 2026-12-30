import api from './api';
import type { PaginatedResponse, User } from '../types';

export interface UserWithStats extends User {
  isActive?: boolean;
  stats?: {
    examsTaken: number;
    avgPercentage: number;
    integrityScore: number;
    flagCount: number;
  };
}

export interface UserStatsSummary {
  total: number;
  students: number;
  admins: number;
  activeInExam: number;
}

export type RosterStudent = Pick<User, 'id' | 'name' | 'rollNumber' | 'institution'> & { contact: string };

export const userService = {
  async roster() {
    const { data } = await api.get<{ data: RosterStudent[] }>('/users/roster');
    return data.data;
  },

  async getUsers(params?: { role?: string; page?: number; limit?: number; search?: string }) {
    const { data } = await api.get<{ data: PaginatedResponse<UserWithStats> }>('/users', { params });
    return data.data;
  },

  async getStats(): Promise<UserStatsSummary> {
    const { data } = await api.get<{ data: UserStatsSummary }>('/users/stats');
    return data.data;
  },

  async updateUser(id: string, payload: { name?: string; institution?: string; isActive?: boolean }) {
    const { data } = await api.put<{ data: UserWithStats }>(`/users/${id}`, payload);
    return data.data;
  },

  async deleteUser(id: string): Promise<void> {
    await api.delete(`/users/${id}`);
  },
};
