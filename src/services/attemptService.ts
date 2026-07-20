import api from './api';
import type { ExamAttempt } from '../types';

export interface MyAttempt extends Omit<ExamAttempt, 'examId'> {
  examId: { id: string; title: string; subject: string; grade: string; duration: number } | string;
}

export const attemptService = {
  async startAttempt(examId: string): Promise<ExamAttempt> {
    const { data } = await api.post<{ data: ExamAttempt }>('/attempts', { examId });
    return data.data;
  },

  async getMyAttempts(): Promise<MyAttempt[]> {
    const { data } = await api.get<{ data: MyAttempt[] }>('/attempts/me');
    return data.data;
  },

  async getAttempt(id: string): Promise<ExamAttempt> {
    const { data } = await api.get<{ data: ExamAttempt }>(`/attempts/${id}`);
    return data.data;
  },

  async saveAnswer(attemptId: string, payload: Record<string, unknown>) {
    const { data } = await api.patch(`/attempts/${attemptId}/answer`, payload);
    return data.data;
  },

  async submitAttempt(attemptId: string) {
    const { data } = await api.post(`/attempts/${attemptId}/submit`);
    return data.data;
  },
};
