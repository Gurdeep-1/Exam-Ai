import type { Answer } from '../types';

export function persistPending(attemptId: string, answers: Map<string, Answer>) {
  const key = `examai_pending_${attemptId}`;
  try {
    if (answers.size) sessionStorage.setItem(key, JSON.stringify(Object.fromEntries(answers)));
    else sessionStorage.removeItem(key);
  } catch { /* In-memory retries still work if tab storage is unavailable. */ }
}

export function readPending(attemptId: string, saved: Map<string, Answer>) {
  const changes = new Map<string, Answer>();
  try {
    const pending = JSON.parse(sessionStorage.getItem(`examai_pending_${attemptId}`) || '{}');
    for (const [questionId, value] of Object.entries(pending)) {
      // Older sessions stored just the selected option ID or null for a clear.
      const legacy = value === null || typeof value === 'string';
      const draft = value as Partial<Answer> | null;
      const selectedOptionId = legacy ? value : draft?.selectedOptionId;
      if (selectedOptionId !== null && typeof selectedOptionId !== 'string') continue;
      const marked = legacy ? saved.get(questionId)?.markedForReview : draft?.markedForReview;
      changes.set(questionId, { questionId, selectedOptionId, markedForReview: marked === true,
        timeSpent: saved.get(questionId)?.timeSpent ?? 0 });
    }
  } catch { /* Use the server copy when tab storage is unavailable. */ }
  return changes;
}
