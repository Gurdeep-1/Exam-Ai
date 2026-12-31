import api from './api';
import type { ProctoringFlag } from '../types';

export interface ProctorFlagItem extends ProctoringFlag {
  studentName?: string;
}

export const proctorService = {
  async getActiveSessions(examId: string) {
    const { data } = await api.get<{ data: Array<Record<string, unknown>> }>(`/proctor/exam/${examId}/sessions`);
    return data.data;
  },

  async getFlags(examId: string): Promise<ProctorFlagItem[]> {
    const { data } = await api.get<{ data: ProctorFlagItem[] }>(`/proctor/exam/${examId}/flags`);
    return data.data;
  },

  async resolveFlag(flagId: string): Promise<void> {
    await api.patch(`/proctor/flags/${flagId}/resolve`);
  },

  async warnStudent(studentId: string, examId: string, message: string): Promise<void> {
    await api.post('/proctor/warn', { studentId, examId, message });
  },

  async terminateStudent(studentId: string, examId: string, reason: string): Promise<void> {
    await api.post('/proctor/terminate', { studentId, examId, reason });
  },
};
