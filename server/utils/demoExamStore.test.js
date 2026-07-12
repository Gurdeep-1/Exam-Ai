import { describe, it, expect } from 'vitest';
import { getDemoExamCollection } from './demoExamStore.js';

describe('demo exam fallback', () => {
  it('returns seeded exam data for the admin demo experience', () => {
    const exams = getDemoExamCollection();

    expect(Array.isArray(exams)).toBe(true);
    expect(exams.length).toBeGreaterThan(0);
    expect(exams[0]).toMatchObject({
      title: expect.any(String),
      status: expect.any(String),
      questions: expect.any(Array),
    });
  });
});
