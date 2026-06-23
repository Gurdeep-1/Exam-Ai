import { useLocation, useNavigate } from 'react-router-dom';
import { Home, RotateCcw, BarChart2, CheckCircle, XCircle, Minus } from 'lucide-react';
import { Button } from '../../components/shared/Button';

interface LocationState {
  answers:   Record<string, string>;
  questions: { id: string; text: string; opts: { id: string; text: string }[]; ans: string }[];
  correct:   number;
  total:     number;
}

export function ResultPage() {
  const navigate  = useNavigate();
  const { state } = useLocation() as { state: LocationState | null };

  // Fallback demo data if navigated directly
  const correct   = state?.correct   ?? 8;
  const total     = state?.total     ?? 10;
  const questions = state?.questions ?? [];
  const answers   = state?.answers   ?? {};

  const pct    = Math.round((correct / total) * 100);
  const pass   = pct >= 40;
  const grade  = pct >= 90 ? 'A+' : pct >= 80 ? 'A' : pct >= 70 ? 'B+' : pct >= 60 ? 'B' : pct >= 50 ? 'C' : 'F';
  const color  = pass ? '#16a34a' : '#dc2626';
  const circ   = 2 * Math.PI * 52;
  const dash   = circ - (pct / 100) * circ;

  return (
    <div className="min-h-screen bg-surface-2 dark:bg-surface-dark-2 py-10 px-4 font-sans">
      <div className="max-w-2xl mx-auto space-y-6 page-enter">

        {/* Score card */}
        <div className="card p-8 text-center">
          <p className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-1">Exam Completed</p>
          <h1 className="font-sora text-2xl font-extrabold text-gray-900 dark:text-white mb-1">Physics Midterm</h1>
          <p className="text-sm text-gray-400 mb-6">Grade 12 · June 6, 2026</p>

          {/* Score ring */}
          <div className="relative w-40 h-40 mx-auto mb-4">
            <svg viewBox="0 0 120 120" width="160" height="160" className="-rotate-90">
              <circle cx="60" cy="60" r="52" fill="none" stroke="#e2e8f0" strokeWidth="10" />
              <circle cx="60" cy="60" r="52" fill="none" stroke={color} strokeWidth="10"
                strokeDasharray={circ} strokeDashoffset={dash}
                strokeLinecap="round" style={{ transition: 'stroke-dashoffset 1.2s ease' }} />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-sora text-3xl font-extrabold" style={{ color }}>{pct}%</span>
              <span className="text-sm font-semibold text-gray-400">{grade}</span>
            </div>
          </div>

          <span className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-bold ${
            pass ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-600 border border-red-200'
          }`}>
            {pass ? <CheckCircle size={14}/> : <XCircle size={14}/>}
            {pass ? 'Passed' : 'Failed'}
          </span>

          {/* Stats */}
          <div className="grid grid-cols-3 gap-3 mt-6">
            {[['Correct', correct, 'text-green-600'], ['Incorrect', total - correct, 'text-red-500'], ['Total', total, 'text-gray-700 dark:text-gray-300']].map(([l, v, c]) => (
              <div key={l as string} className="bg-gray-50 dark:bg-surface-dark-3 rounded-xl p-3">
                <p className={`font-sora text-2xl font-extrabold ${c}`}>{v}</p>
                <p className="text-xs text-gray-400 mt-0.5">{l}</p>
              </div>
            ))}
          </div>

          {/* Actions */}
          <div className="flex gap-2 justify-center mt-6 flex-wrap">
            <Button variant="secondary" icon={<Home size={13}/>} onClick={() => navigate('/')}>Home</Button>
            <Button variant="secondary" icon={<RotateCcw size={13}/>} onClick={() => navigate('/instructions')}>Retake</Button>
            <Button icon={<BarChart2 size={13}/>} onClick={() => navigate('/admin/results')}>Class Results</Button>
          </div>
        </div>

        {/* Answer review */}
        {questions.length > 0 && (
          <div className="space-y-3">
            <h2 className="font-sora text-lg font-bold text-gray-900 dark:text-white">Answer Review</h2>
            {questions.map((q, i) => {
              const chosen = answers[q.id];
              const isCorrect = chosen === q.ans;
              const correctOpt = q.opts.find(o => o.id === q.ans);
              const chosenOpt  = q.opts.find(o => o.id === chosen);
              return (
                <div key={q.id} className="card p-4">
                  <p className="text-sm font-semibold text-gray-900 dark:text-white mb-3">
                    <span className="text-gray-400 mr-1">Q{i+1}.</span>{q.text}
                  </p>
                  {chosen ? (
                    <div className={`flex items-center gap-2 text-sm px-3 py-2 rounded-xl mb-2 ${
                      isCorrect ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-600 border border-red-200'
                    }`}>
                      {isCorrect ? <CheckCircle size={13}/> : <XCircle size={13}/>}
                      Your answer: {chosenOpt?.text}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-sm px-3 py-2 rounded-xl mb-2 bg-gray-50 text-gray-500 border border-gray-200">
                      <Minus size={13}/> Skipped
                    </div>
                  )}
                  {!isCorrect && (
                    <div className="flex items-center gap-2 text-sm px-3 py-2 rounded-xl bg-blue-50 text-blue-700 border border-blue-200">
                      ✓ Correct answer: {correctOpt?.text}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
