import api from './api';
import type { Exam, ExamAttempt, ExamStats, ProctoringFlag } from '../types';

export interface RankedResult extends ExamAttempt {
  rank: number | null;
  student?: {
    id: string;
    name: string;
    email: string;
    rollNumber?: string;
  } | null;
}

export interface StudentQuestionResult {
  question: {
    id: string;
    text: string;
    marks: number;
    difficulty?: string;
    explanation?: string;
  };
  options: Array<{ id: string; text: string }>;
  selectedOption: { id: string; text: string } | null;
  correctOption: { id: string; text: string } | null;
  isCorrect: boolean;
  marksAwarded: number;
}

export interface StudentResultPayload {
  attempt: ExamAttempt & { flags?: ProctoringFlag[] };
  exam: Exam | null;
  questionResults: StudentQuestionResult[];
}

export const resultService = {
  async getExamResults(examId: string): Promise<RankedResult[]> {
    const { data } = await api.get<{ data: RankedResult[] }>(`/results/exam/${examId}`);
    return data.data;
  },

  async getClassStats(examId: string): Promise<ExamStats | null> {
    const { data } = await api.get<{ data: ExamStats | null }>(`/results/exam/${examId}/stats`);
    return data.data;
  },

  async getStudentResult(attemptId: string): Promise<StudentResultPayload> {
    const { data } = await api.get<{ data: StudentResultPayload }>(`/results/attempt/${attemptId}`);
    return data.data;
  },
};
