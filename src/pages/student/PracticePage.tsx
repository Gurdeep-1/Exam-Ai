import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, BookOpen, Flame } from 'lucide-react';
import { Button } from '../../components/shared/Button';
import api from '../../services/api';

interface Session {
  id: string;
  date: string | null;
  streak: number;
  questions: Array<{ prompt: string; choices: (number | string)[]; correct?: number; explanation?: string }>;
  answers: number[] | null;
  score: number | null;
}

export function PracticePage({ daily = false, smart = false }: { daily?: boolean; smart?: boolean }) {
  const [session, setSession] = useState<Session | null>(null);
  const [choices, setChoices] = useState<Record<number, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [round, setRound] = useState(0);
  const mode = smart ? 'smart' : daily ? 'daily' : 'practice';
  const Icon = daily ? Flame : BookOpen;

  useEffect(() => {
    const controller = new AbortController();
    setSession(null);
    setError('');
    setChoices({});
    const timer = window.setTimeout(() => {
      api.post<{ data: Session }>(smart ? '/study/practice' : `/practice/start/${mode}`, {},
        { signal: controller.signal, timeout: smart ? 165000 : 15000 })
      .then(({ data }) => {
        if (!controller.signal.aborted) setSession(data.data);
      })
      .catch((err) => {
        if (!controller.signal.aborted) setError(err.message || 'Could not load questions.');
      });
    }, 0);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [mode, round, smart]);

  async function submit() {
    if (!session || busy) return;
    setBusy(true);
    setError('');
    try {
      const { data } = await api.post<{ data: Session }>(`/practice/${session.id}/submit`, {
        answers: session.questions.map((_, i) => choices[i]),
      });
      setSession(data.data);
      window.scrollTo(0, 0);
    } catch (err) {
      setError((err as { message?: string }).message || 'Could not save your answers.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 dark:bg-slate-950 dark:text-white">
      <div className="mx-auto max-w-2xl space-y-5">
        <Link className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-600" to="/student">
          <ArrowLeft size={16} />
          Dashboard
        </Link>
        <header className="rounded-2xl bg-gradient-to-br from-indigo-700 to-violet-600 p-6 text-white">
          <div className="flex items-center gap-3">
            <Icon size={24} />
            <h1 className="text-2xl font-bold">{smart ? 'Smart practice' : daily ? 'Daily challenge' : 'Practice test'}</h1>
          </div>
          <p className="mt-2 text-sm text-indigo-100">
            {smart ? 'AI questions based on your lowest recent subject average' : 'Math and reasoning'} · Untimed · Separate from exam grades
          </p>
          {daily && session && (
            <p className="mt-3 text-sm">
              {session.date} · Resets at midnight UTC · {session.streak} day streak
            </p>
          )}
          {session && session.score !== null && (
            <p role="status" className="mt-5 text-xl font-bold">
              {session.score} of {session.questions.length} correct
            </p>
          )}
        </header>
        {error && (
          <p role="alert" className="text-red-600">
            {error}
          </p>
        )}
        {!session &&
          (error ? <Button onClick={() => setRound((r) => r + 1)}>Retry</Button> : <p>Loading questions…</p>)}
        {session?.questions.map((q, i) => (
          <fieldset key={i} disabled={busy || !!session.answers} className="card p-5">
            <legend className="sr-only">Question {i + 1}</legend>
            <p className="mb-4 font-semibold">
              {i + 1}. {q.prompt}
            </p>
            <div className="grid gap-3 sm:grid-cols-2 [overflow-wrap:anywhere]">
              {q.choices.map((value, j) => {
                const selected = (session.answers?.[i] ?? choices[i]) === j;
                const tone =
                  q.correct === j
                    ? 'border-emerald-500 text-emerald-600'
                    : selected
                      ? session.answers
                        ? 'border-red-500 text-red-600'
                        : 'border-indigo-500 text-indigo-600'
                      : 'border-slate-200';
                return (
                  <label key={j} className={`flex items-center gap-2 rounded-xl border p-3 text-sm ${tone}`}>
                    <input
                      type="radio"
                      name={`question-${i}`}
                      checked={selected}
                      onChange={() => setChoices((old) => ({ ...old, [i]: j }))}
                    />
                    {value}
                    {q.correct === j && ' ✓'}
                  </label>
                );
              })}
            </div>
            {session.answers && (
              <p className="mt-3 text-sm">
                <strong>{session.answers[i] === q.correct ? 'Correct. ' : 'Incorrect. '}</strong>
                {q.explanation}
              </p>
            )}
          </fieldset>
        ))}
        {session && !session.answers && (
          <Button
            loading={busy}
            disabled={Object.keys(choices).length !== session.questions.length}
            onClick={submit}
          >
            Check answers
          </Button>
        )}
        {session?.answers &&
          (daily ? (
            <Link to="/student" className="btn btn-primary">
              Return to dashboard
            </Link>
          ) : (
            <Button onClick={() => setRound((r) => r + 1)}>New practice test</Button>
          ))}
      </div>
    </main>
  );
}
