import { useState } from 'react';
import { useStudyAI } from '../../components/shared/StudyHelp';
import { Button } from '../../components/shared/Button';
import api from '../../services/api';
import type { QuestionDraft } from './QuestionBank';

type Generated = { prompt: string; choices: string[]; correct: number; explanation: string };

export function StudyMaterial({ add }: { add: (questions: QuestionDraft[]) => void }) {
  const enabled = useStudyAI();
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [items, setItems] = useState<Generated[]>([]);
  if (!enabled) return null;

  async function generate() {
    if (!file) return;
    setError('');
    setBusy(true);
    const form = new FormData();
    form.append('file', file);
    try {
      const { data } = await api.post('/study/questions', form, {timeout: 165000, headers: {'Content-Type': undefined}});
      setItems(data.data);
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  return <details className="rounded-xl border p-3 text-sm dark:border-slate-700">
    <summary className="cursor-pointer font-semibold text-brand-600 dark:text-brand-400">Generate questions from a PDF</summary>
    <div className="mt-3 space-y-3">
      <p>Upload a text PDF of up to 3 MB, 20 pages and 12,000 characters. Review each generated question and answer before adding it.</p>
      <input type="file" aria-label="Study PDF" accept=".pdf" className="block w-full" disabled={busy}
        onChange={e => { setFile(e.target.files?.[0]); setItems([]); setError(''); }} />
      <Button size="sm" loading={busy} disabled={!file} onClick={generate}>Generate 3 questions</Button>
      {error && <p role="alert" className="text-red-600">{error}</p>}
      {items.map((q, i) => <div key={i} className="space-y-2 border-t pt-3">
        <strong>{q.prompt}</strong>
        <ol className="list-inside list-decimal">{q.choices.map((c,j) => <li key={j}>{c}{j === q.correct && ' ✓'}</li>)}</ol>
        <p>{q.explanation}</p>
        <Button size="sm" variant="secondary" onClick={() => {
          add([{ id: crypto.randomUUID(), text: q.prompt, options: q.choices, correct: q.correct,
            marks: 4, difficulty: 'medium', explanation: q.explanation }]);
          setItems(items.filter(item => item !== q));
        }}>Add to exam</Button>
      </div>)}
    </div>
  </details>;
}
