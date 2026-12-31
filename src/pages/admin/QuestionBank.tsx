import { useEffect, useState } from 'react';
import api from '../../services/api';
import type { DifficultyLevel, Question } from '../../types';
import { Button } from '../../components/shared/Button';

export interface QuestionDraft {
  id: string; text: string; options: string[]; correct: number; marks: number;
  difficulty: DifficultyLevel; explanation?: string;
}

export function draftQuestion(q: Question): QuestionDraft {
  return {
    id: crypto.randomUUID(), text: q.text, options: q.options.map(o => o.text),
    correct: Math.max(0, q.options.findIndex(o => o.isCorrect)), marks: q.marks,
    difficulty: q.difficulty ?? 'medium', explanation: q.explanation ?? '',
  };
}

export function questionPayload(q: QuestionDraft) {
  return {
    text: q.text, marks: q.marks, difficulty: q.difficulty, explanation: q.explanation,
    options: q.options.map((text, i) => ({ text, isCorrect: i === q.correct })),
  };
}

type Item = { id: string; subject: string; question: Question };

export function QuestionBank({ add, revision }: { add: (q: QuestionDraft) => void; revision: number }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [difficulty, setDifficulty] = useState('');
  const [offset, setOffset] = useState(0);
  const [items, setItems] = useState<Item[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!open) return;
    let active = true;
    setItems(undefined);
    setFailed(false);
    const timer = setTimeout(() => {
      api.get('/academics/questions', { params: { search, difficulty, offset } })
        .then(({data}) => { if (active) setItems(data.data); })
        .catch(() => { if (active) setFailed(true); });
    }, 200);
    return () => { active = false; clearTimeout(timer); };
  }, [search, difficulty, offset, open, revision]);

  return <details className="rounded-xl border p-3 text-sm dark:border-slate-700" onToggle={e => setOpen(e.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold text-brand-600 dark:text-brand-400">Question bank</summary>
    <div className="my-3 grid gap-2 sm:grid-cols-2">
      <input className="input" placeholder="Find a subject or question" value={search} onChange={e => { setSearch(e.target.value); setOffset(0); }} />
      <select className="input" aria-label="Filter difficulty" value={difficulty} onChange={e => { setDifficulty(e.target.value); setOffset(0); }}>
        <option value="">All levels</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option>
      </select>
    </div>
    {failed ? <p role="alert">Could not load the bank. Reopen to retry.</p> : !items ? <p>Loading…</p>
      : !items.length ? <p>No matches. Save questions from the editor below.</p> :
      <ul className="max-h-60 divide-y overflow-auto">
        {items.slice(0, 30).map(item => <li className="flex items-center justify-between gap-3 py-2" key={item.id}>
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <p className="text-xs text-slate-500 dark:text-slate-400">{item.subject} · {item.question.difficulty} · {item.question.marks} marks</p>
            {item.question.text}
          </div>
          <Button size="sm" variant="secondary" onClick={() => add(draftQuestion(item.question))}>Use question</Button>
        </li>)}
      </ul>}
    <div className="flex gap-2">
      {offset > 0 && <Button size="sm" onClick={() => setOffset(offset-30)}>Previous</Button>}
      {items && items.length > 30 && <Button size="sm" onClick={() => setOffset(offset+30)}>Next</Button>}
    </div>
  </details>;
}
