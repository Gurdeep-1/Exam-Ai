import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { persistPending, readPending } from './pendingAnswers';

const answer = { questionId: 'q1', selectedOptionId: 'a', timeSpent: 0, markedForReview: true };
const saved = new Map([['q1', answer]]);

beforeEach(() => {
  const storage = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    setItem: (key: string, value: string) => storage.set(key, value),
    getItem: (key: string) => storage.get(key),
    removeItem: (key: string) => storage.delete(key),
  });
});
afterEach(() => { vi.unstubAllGlobals(); });

it('restores a bookmarked clear and keeps changes scoped to the attempt', () => {
  const draft = new Map([['q1', { ...answer, selectedOptionId: null }]]);
  persistPending('first', draft);
  expect(readPending('first', saved)).toEqual(draft);
  expect(readPending('second', saved).size).toBe(0);
  persistPending('first', new Map());
  expect(readPending('first', saved).size).toBe(0);
});

it('restores old pending answers and ignores malformed entries', () => {
  sessionStorage.setItem('examai_pending_first', JSON.stringify({ q1: 'b', q2: null, q3: {}, q4: 1 }));
  const pending = readPending('first', saved);
  expect(pending.size).toBe(2);
  expect(pending.get('q1')).toEqual({ ...answer, selectedOptionId: 'b' });
  expect(pending.get('q2')).toMatchObject({ selectedOptionId: null, markedForReview: false });
});
