import api from './api';
import type { Exam, ExamStatus, ExamSummary, Question, PaginatedResponse } from '../types';

interface ExamStatsSummary {
  activeExams: number;
  totalExams: number;
  studentsOnline: number;
  latestGraded: { id: string; title: string } | null;
}

export const examService = {
  async getExams(params?: { status?: string; page?: number; limit?: number }) {
    const { data } = await api.get<{ data: PaginatedResponse<ExamSummary> }>('/exams', { params });
    return data.data;
  },

  async listAll(): Promise<ExamSummary[]> {
    const first = await examService.getExams({ limit: 100 });
    const items = [...first.data];
    for (let page = 2; page <= first.totalPages; page++) {
      items.push(...(await examService.getExams({ page, limit: 100 })).data);
    }
    return items;
  },

  async getExam(id: string): Promise<Exam> {
    const { data } = await api.get<{ data: Exam }>(`/exams/${id}`);
    return data.data;
  },

  async getExamForStudent(id: string): Promise<Omit<Exam, 'questions'> & { questions: Omit<Question, 'options'>[] }> {
    const { data } = await api.get(`/exams/${id}/student`);
    return data.data;
  },

  async createExam(payload: Partial<Exam>): Promise<Exam> {
    const { data } = await api.post<{ data: Exam }>('/exams', payload);
    return data.data;
  },

  async updateExam(id: string, payload: Partial<Exam>): Promise<Exam> {
    const { data } = await api.put<{ data: Exam }>(`/exams/${id}`, payload);
    return data.data;
  },

  async publishExam(id: string): Promise<Exam> {
    const { data } = await api.patch<{ data: Exam }>(`/exams/${id}/publish`);
    return data.data;
  },

  async updateStatus(id: string, status: ExamStatus): Promise<Exam> {
    const { data } = await api.patch<{ data: Exam }>(`/exams/${id}/status`, { status });
    return data.data;
  },

  async deleteExam(id: string): Promise<void> {
    await api.delete(`/exams/${id}`);
  },

  async addQuestion(examId: string, question: Partial<Question>): Promise<Question> {
    const { data } = await api.post<{ data: Question }>(`/exams/${examId}/questions`, question);
    return data.data;
  },

  async updateQuestion(examId: string, questionId: string, question: Partial<Question>): Promise<Question> {
    const { data } = await api.put<{ data: Question }>(`/exams/${examId}/questions/${questionId}`, question);
    return data.data;
  },

  async deleteQuestion(examId: string, questionId: string): Promise<void> {
    await api.delete(`/exams/${examId}/questions/${questionId}`);
  },

  async getStats(): Promise<ExamStatsSummary> {
    const { data } = await api.get<{ data: ExamStatsSummary }>('/exams/stats');
    return data.data;
  },
};
