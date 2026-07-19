import { useState, useEffect } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { Clock, ChevronLeft, ChevronRight, Send, X, AlertTriangle } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/shared/Button';
import { Modal } from '../../components/shared/Modal';
import { useExam } from '../../hooks/useExam';
import { attemptService } from '../../services/attemptService';

/** Question/option IDs come back as `_id` (Mongo and demo mode alike) — `id` is rarely populated. */
function idOf(item: unknown): string {
  const obj = item as { _id?: string; id?: string } | null | undefined;
  return obj?._id ?? obj?.id ?? '';
}

export function ExamPage() {
  const { examId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();

  const search = new URLSearchParams(location.search);
  const initialAttemptId = search.get('attemptId') || null;
  const [attemptId, setAttemptId] = useState<string | null>(initialAttemptId);
  const [showConfirm, setShowConfirm] = useState(false);
  const [alert, setAlert] = useState<string | null>(null);

  // If no attemptId in URL, start one and replace URL with attemptId
  useEffect(() => {
    if (!examId) return;
    if (attemptId) return;
    (async () => {
      try {
          const attempt = await attemptService.startAttempt(examId);
          setAttemptId(String(attempt.id));
          navigate(`/exam/${examId}?attemptId=${attempt.id}`, { replace: true });
      } catch (err) {
        // Couldn't start attempt; navigate anyway for demo fallback
        navigate(`/exam/${examId}`);
      }
    })();
  }, [examId, attemptId, navigate]);

  function pad(n: number) { return String(n).padStart(2, '0'); }

  

  // Wait until attemptId is available before mounting the exam hook
  if (!examId || !attemptId) {
    return (
      <div className="min-h-screen flex items-center justify-center">Preparing exam…</div>
    );
  }

  const { exam, answers, currentIndex, timeRemaining, tabSwitches, selectAnswer, clearAnswer, goToQuestion, submitExam } = useExam(examId, attemptId);

  const q = exam?.questions?.[currentIndex];

  const mins = Math.floor(timeRemaining / 60) || 0;
  const secs = timeRemaining % 60 || 0;
  const isUrgent = timeRemaining < 300;

  const totalQuestions = exam?.questions?.length ?? 0;
  const answered = answers.size;
  const unattempted = Math.max(0, totalQuestions - answered);

  function select(optId: string) { if (!q) return; selectAnswer(idOf(q), optId); }
  function clear() { if (!q) return; clearAnswer(idOf(q)); }

  async function doSubmit() {
    setShowConfirm(false);
    await submitExam();
    try {
      await attemptService.submitAttempt(attemptId!);
    } catch { /* ignore — socket fallback exists */ }
    navigate(`/result/${attemptId}`);
  }

  return (
    <div className="min-h-screen flex flex-col bg-surface-2 dark:bg-surface-dark-2 font-sans">
      {/* ── Header ── */}
      <header className="h-14 bg-white dark:bg-surface-dark border-b border-gray-200 dark:border-surface-dark-4 flex items-center justify-between px-5 sticky top-0 z-10 flex-shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-brand-600 to-indigo-500 flex items-center justify-center">
            <span className="text-white font-sora font-black text-xs">E</span>
          </div>
          <div className="h-4 w-px bg-gray-200 dark:bg-surface-dark-4" />
          <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">Physics Midterm — Grade 12</span>
        </div>

        {/* Timer */}
        <div className={`flex items-center gap-2 px-4 py-1.5 rounded-xl border font-mono font-bold text-lg transition-colors ${
          isUrgent ? 'bg-red-50 border-red-200 text-red-600 dark:bg-red-900/20 dark:border-red-800 dark:text-red-400 animate-pulse'
                   : 'bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-900/20 dark:border-amber-700'}`}>
          <Clock size={15} />
          <span>{pad(mins)}:{pad(secs)}</span>
        </div>

        {/* Student */}
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-brand-500 to-indigo-500 text-white text-xs font-bold flex items-center justify-center">
            {user?.name?.[0] ?? 'A'}
          </div>
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300 hidden sm:block">{user?.name}</span>
        </div>
      </header>

      {/* Alert banner */}
      {alert && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 text-sm font-semibold px-5 py-3 rounded-xl shadow-panel animate-slide-down max-w-lg">
          <AlertTriangle size={14} className="flex-shrink-0" />
          {alert}
          <button onClick={() => setAlert(null)} className="ml-auto"><X size={13} /></button>
        </div>
      )}

      {/* Body */}
      <div className="flex flex-1 overflow-hidden">
        {/* Main */}
        <main className="flex-1 overflow-y-auto p-5 lg:p-8">
          {/* Question */}
          <div className="max-w-2xl mx-auto">
            <div className="card p-6 mb-4">
              {/* Progress */}
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wide text-brand-600">
                  Question {currentIndex + 1} of {totalQuestions}
                </span>
                <span className="text-xs text-gray-400">4 marks</span>
              </div>
              <div className="h-1.5 bg-gray-100 dark:bg-surface-dark-4 rounded-full mb-5 overflow-hidden">
                <div className="h-full bg-gradient-to-r from-brand-500 to-indigo-500 rounded-full transition-all duration-500"
                  style={{ width: `${((currentIndex + 1) / Math.max(1, totalQuestions)) * 100}%` }} />
              </div>

              <p className="text-base font-semibold text-gray-900 dark:text-white leading-relaxed mb-5">{q?.text}</p>

              {/* Clear */}
              {answers.get(idOf(q))?.selectedOptionId && (
                <button onClick={clear} className="flex items-center gap-1 text-xs text-gray-400 hover:text-red-500 transition-colors mb-3">
                  <X size={11} /> Clear answer
                </button>
              )}

              {/* Options */}
              <div className="space-y-2.5">
                {(q?.options ?? []).map((opt: any, i: number) => {
                  const optId = idOf(opt) || String(i);
                  const selected = answers.get(idOf(q))?.selectedOptionId === optId;
                  return (
                    <button key={optId} onClick={() => select(optId)}
                      className={`w-full flex items-center gap-3.5 p-3.5 rounded-xl border-2 text-left transition-all ${
                        selected
                          ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/20 text-gray-900 dark:text-white'
                          : 'border-gray-200 dark:border-surface-dark-4 bg-white dark:bg-surface-dark hover:border-brand-300 hover:bg-blue-50/50 dark:hover:bg-brand-900/10 text-gray-700 dark:text-gray-300'
                      }`}>
                      <span className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center flex-shrink-0 transition-all ${
                        selected ? 'bg-brand-600 text-white' : 'bg-gray-100 dark:bg-surface-dark-3 text-gray-500'
                      }`}>
                        {['A','B','C','D'][i]}
                      </span>
                      <span className="text-sm font-medium">{opt.text}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Nav buttons */}
            <div className="flex items-center justify-between">
              <Button variant="secondary" icon={<ChevronLeft size={14}/>}
                onClick={() => goToQuestion(Math.max(0, currentIndex - 1))}
                disabled={currentIndex === 0}>
                Previous
              </Button>
              {currentIndex < totalQuestions - 1
                ? <Button iconRight={<ChevronRight size={14}/>} onClick={() => goToQuestion(currentIndex + 1)}>Next</Button>
                : <Button icon={<Send size={13}/>} onClick={() => setShowConfirm(true)}>Submit Exam</Button>
              }
            </div>
          </div>
        </main>

        {/* Sidebar */}
        <aside className="w-64 flex-shrink-0 border-l border-gray-200 dark:border-surface-dark-4 bg-white dark:bg-surface-dark overflow-y-auto p-4 hidden lg:block">
          {/* Camera */}
          <div className="aspect-[4/3] bg-gradient-to-br from-gray-900 to-gray-800 rounded-xl mb-3 flex items-center justify-center relative overflow-hidden">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-brand-500 to-indigo-500 text-white font-bold text-xl flex items-center justify-center">
              {user?.name?.[0] ?? 'A'}
            </div>
            <div className="absolute top-2 left-2 flex items-center gap-1 bg-red-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-md">
              <span className="w-1.5 h-1.5 bg-white rounded-full animate-pulse-dot" /> LIVE
            </div>
          </div>

          {/* AI status */}
          <div className="card p-3 mb-3">
            <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400 mb-2">AI Proctor</p>
            {[['Face','✓ OK','text-green-600'],['Audio','✓ OK','text-green-600'],['Tab Focus', tabSwitches > 0 ? `⚠ ${tabSwitches} switch${tabSwitches>1?'es':''}` : '✓ Active', tabSwitches > 0 ? 'text-amber-600' : 'text-green-600'],['Flags', String(tabSwitches), tabSwitches > 0 ? 'text-amber-600' : 'text-green-600']].map(([label, val, cls]) => (
              <div key={label} className="flex justify-between items-center text-xs py-1.5 border-b border-gray-100 dark:border-surface-dark-4 last:border-b-0">
                <span className="text-gray-500 dark:text-gray-400">{label}</span>
                <span className={`font-semibold ${cls}`}>{val}</span>
              </div>
            ))}
          </div>

          {/* Navigator */}
          <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400 mb-2">Questions</p>
          <div className="grid grid-cols-5 gap-1.5 mb-2">
            {(exam?.questions ?? []).map((q2: any, i: number) => (
              <button key={idOf(q2) || i} onClick={() => goToQuestion(i)}
                className={`h-8 rounded-lg text-xs font-semibold transition-all ${
                  i === currentIndex ? 'bg-brand-600 text-white shadow-sm'
                  : (answers.get(idOf(q2))?.selectedOptionId) ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 border border-green-200'
                  : 'bg-gray-100 dark:bg-surface-dark-3 text-gray-500 hover:bg-gray-200'
                }`}>
                {i + 1}
              </button>
            ))}
          </div>
          <p className="text-xs text-gray-400">
            <span className="text-green-600 font-semibold">{answered}</span> answered ·{' '}
            <span className="text-amber-600 font-semibold">{unattempted}</span> left
          </p>
        </aside>
      </div>

      {/* Submit confirm modal */}
      <Modal open={showConfirm} onClose={() => setShowConfirm(false)} size="sm"
        title="Submit Exam?"
        footer={<>
          <Button variant="secondary" onClick={() => setShowConfirm(false)}>Review More</Button>
          <Button icon={<Send size={13}/>} onClick={doSubmit}>Submit Now</Button>
        </>}
      >
        <div className="text-center py-2">
          <p className="text-4xl mb-3">📋</p>
          <p className="text-gray-600 dark:text-gray-400 text-sm mb-4">Once submitted you cannot change your answers.</p>
            <div className="flex justify-center gap-6">
            <div className="text-center"><p className="font-sora text-2xl font-bold text-green-600">{answered}</p><p className="text-xs text-gray-400">Answered</p></div>
            <div className="text-center"><p className="font-sora text-2xl font-bold text-amber-500">{unattempted}</p><p className="text-xs text-gray-400">Skipped</p></div>
            <div className="text-center"><p className="font-sora text-2xl font-bold text-gray-700 dark:text-gray-300">{totalQuestions}</p><p className="text-xs text-gray-400">Total</p></div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
