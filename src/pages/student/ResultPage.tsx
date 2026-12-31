import { StudyHelp, useStudyAI } from '../../components/shared/StudyHelp';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/shared/Toast';
import { settingsService } from '../../services/settingsService';
import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Home, Printer, Download, CheckCircle, XCircle, Minus, ShieldCheck, ShieldAlert, ArrowLeft } from 'lucide-react';
import { Button } from '../../components/shared/Button';
import { resultService, type StudentQuestionResult } from '../../services/resultService';

export function ResultPage() {
  const navigate = useNavigate();
  const studyAI = useStudyAI();
  const { user } = useAuth();
  const toast = useToast();
  const [downloading, setDownloading] = useState(false);
  const [submitted, setSubmitted] = useState('');
  const { attemptId } = useParams();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [examTitle, setExamTitle] = useState('Exam Result');
  const [examGrade, setExamGrade] = useState('');
  const [examSubject, setExamSubject] = useState('');
  const [correctCount, setCorrectCount] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [score, setScore] = useState(0);
  const [totalMarks, setTotalMarks] = useState(0);
  const [percentage, setPercentage] = useState(0);
  const [grade, setGrade] = useState('—');
  const [disqualified, setDisqualified] = useState(false);
  const [passed, setPassed] = useState(false);
  const [integrityScore, setIntegrityScore] = useState(100);
  const [flagsCount, setFlagsCount] = useState(0);
  const [questions, setQuestions] = useState<StudentQuestionResult[]>([]);

  useEffect(() => {
    let isMounted = true;

    async function loadResult() {
      if (!attemptId) {
        setError('No attempt ID provided.');
        setLoading(false);
        return;
      }

      try {
        const { attempt, exam, questionResults } = await resultService.getStudentResult(attemptId);
        if (!isMounted) return;

        setSubmitted(attempt.submittedAt ? new Date(attempt.submittedAt).toLocaleDateString(undefined, { dateStyle: 'long' }) : '');
        setDisqualified(attempt.status === 'disqualified');
        setExamTitle(exam?.title || 'Exam');
        setExamGrade(exam?.grade || '');
        setExamSubject(exam?.subject || '');

        const correct = questionResults.filter(q => q.isCorrect).length;
        const maxMarks = questionResults.reduce((sum, q) => sum + (q.question.marks || 4), 0) || exam?.totalMarks || 0;
        const marksEarned = attempt.score ?? questionResults.reduce((sum, q) => sum + q.marksAwarded, 0);
        const pct = attempt.percentage ?? (maxMarks > 0 ? Math.round((marksEarned / maxMarks) * 100) : 0);

        setCorrectCount(correct);
        setTotalCount(questionResults.length);
        setScore(marksEarned);
        setTotalMarks(maxMarks);
        setPercentage(pct);
        setGrade(
          attempt.grade ||
            (pct >= 90 ? 'A+' : pct >= 80 ? 'A' : pct >= 70 ? 'B+' : pct >= 60 ? 'B' : pct >= 50 ? 'C' : 'F')
        );
        setPassed(attempt.passed ?? pct >= (exam?.passingMarks ?? 40));

        const fc = attempt.flags?.length || 0;
        setFlagsCount(fc);
        setIntegrityScore(Math.max(0, 100 - fc * 10));
        setQuestions(questionResults);
      } catch (err) {
        if (!isMounted) return;
        const msg = (err as { message?: string } | null)?.message || 'Failed to load exam result.';
        setError(msg);
      } finally {
        if (isMounted) setLoading(false);
      }
    }

    loadResult();
    return () => { isMounted = false; };
  }, [attemptId]);

  async function download() {
    if (!attemptId || !user || disqualified || !submitted) return;
    setDownloading(true);
    try {
      const [{ downloadCertificate }, brand] = await Promise.all([
        import('../../utils/resultCertificate'), settingsService.getBranding(),
      ]);
      await downloadCertificate({
        id: attemptId, name: user.name, exam: examTitle, date: submitted, passed,
        score, total: totalMarks, percentage, grade,
      }, brand);
    } catch {
      toast.error('Could not download the certificate. Please retry or use Print Result.');
    } finally {
      setDownloading(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center font-sans text-gray-500">
        Calculating exam results…
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 font-sans px-4">
        <p className="text-red-600 font-semibold">{error}</p>
        <Button variant="secondary" icon={<Home size={14} />} onClick={() => navigate('/student')}>
          Back to Dashboard
        </Button>
      </div>
    );
  }

  if (disqualified) {
    return (
      <main className="min-h-screen grid place-items-center bg-surface-2 p-5 dark:bg-surface-dark-2">
        <section className="card max-w-md space-y-4 p-8 text-center">
          <ShieldAlert className="mx-auto text-red-600" size={36} />
          <h1 className="text-2xl font-bold">Attempt disqualified</h1>
          <p className="font-semibold">{examTitle}</p>
          <p className="text-sm text-gray-500">This attempt has no official grade or rank. Contact your exam administrator for a review.</p>
          <Button onClick={() => navigate('/student')}>Back to Dashboard</Button>
        </section>
      </main>
    );
  }

  const color = passed ? '#16a34a' : '#dc2626';
  const circ = 2 * Math.PI * 52;
  const dash = circ - (Math.min(100, Math.max(0, percentage)) / 100) * circ;

  return (
    <div className="min-h-screen bg-surface-2 dark:bg-surface-dark-2 py-10 px-4 font-sans">
      <div className="max-w-2xl mx-auto space-y-6 page-enter">
        <div className="flex items-center justify-between">
          <button
            onClick={() => navigate('/student')}
            className="flex items-center gap-1.5 text-sm font-medium text-gray-500 hover:text-brand-600 transition-colors"
          >
            <ArrowLeft size={16} /> Back to Dashboard
          </button>
          <span className="hidden sm:inline text-xs font-semibold px-2.5 py-1 rounded-lg bg-brand-50 text-brand-700 dark:bg-brand-900/20 dark:text-brand-400">
            ExamAI Immediate Result
          </span>
        </div>

        <div className="card p-4 sm:p-8 text-center relative overflow-hidden">
          <p className="text-xs font-bold uppercase tracking-widest text-brand-600 dark:text-brand-400 mb-1">
            Exam Evaluation Complete
          </p>
          <h1 className="font-sora text-2xl font-extrabold text-gray-900 dark:text-white mb-1">
            {examTitle}
          </h1>
          <p className="text-sm text-gray-500 mb-6">
            {[examGrade, examSubject].filter(Boolean).join(' · ')}
          </p>

          <div className="relative w-40 h-40 mx-auto mb-4">
            <svg viewBox="0 0 120 120" width="160" height="160" className="-rotate-90">
              <circle cx="60" cy="60" r="52" fill="none" stroke="currentColor" className="text-gray-100 dark:text-surface-dark-3" strokeWidth="10" />
              <circle
                cx="60"
                cy="60"
                r="52"
                fill="none"
                stroke={color}
                strokeWidth="10"
                strokeDasharray={circ}
                strokeDashoffset={dash}
                strokeLinecap="round"
                style={{ transition: 'stroke-dashoffset 1.2s ease' }}
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center">
              <span className="font-sora text-3xl font-extrabold" style={{ color }}>{Math.round(percentage)}%</span>
              <span className="text-sm font-semibold text-gray-400">{grade}</span>
            </div>
          </div>

          <div className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-sm font-bold mb-6" style={{
            backgroundColor: passed ? 'rgba(22, 163, 74, 0.1)' : 'rgba(220, 38, 38, 0.1)',
            color,
            border: `1px solid ${passed ? 'rgba(22, 163, 74, 0.3)' : 'rgba(220, 38, 38, 0.3)'}`,
          }}>
            {passed ? <CheckCircle size={15}/> : <XCircle size={15}/>}
            {passed ? 'Passed Examination' : 'Needs Improvement'}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-2 text-left">
            <div className="bg-gray-50 dark:bg-surface-dark-3 rounded-xl p-3">
              <p className="font-sora text-xl font-extrabold text-brand-600">{score}/{totalMarks}</p>
              <p className="text-[11px] font-medium text-gray-500 mt-0.5">Total Marks</p>
            </div>
            <div className="bg-gray-50 dark:bg-surface-dark-3 rounded-xl p-3">
              <p className="font-sora text-xl font-extrabold text-green-600">{correctCount}</p>
              <p className="text-[11px] font-medium text-gray-500 mt-0.5">Correct</p>
            </div>
            <div className="bg-gray-50 dark:bg-surface-dark-3 rounded-xl p-3">
              <p className="font-sora text-xl font-extrabold text-red-500">{Math.max(0, totalCount - correctCount)}</p>
              <p className="text-[11px] font-medium text-gray-500 mt-0.5">Incorrect / Left</p>
            </div>
            <div className="bg-gray-50 dark:bg-surface-dark-3 rounded-xl p-3">
              <p className="font-sora text-xl font-extrabold text-indigo-600">{integrityScore}%</p>
              <p className="text-[11px] font-medium text-gray-500 mt-0.5">AI Integrity</p>
            </div>
          </div>

          <div className="mt-4 p-3 rounded-xl bg-gray-50 dark:bg-surface-dark-3 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2">
              {flagsCount === 0 ? (
                <ShieldCheck size={16} className="text-green-600" />
              ) : (
                <ShieldAlert size={16} className="text-amber-500" />
              )}
              <span className="font-medium text-gray-700 dark:text-gray-300">
                {flagsCount === 0 ? 'Clean Proctoring Session — No violations recorded' : `${flagsCount} proctoring warning(s) logged during session`}
              </span>
            </div>
            <span className="font-bold text-gray-500">{integrityScore}% Integrity</span>
          </div>

          <div className="mt-6 flex flex-wrap justify-center gap-2 print:hidden">
            {submitted && <Button icon={<Download size={14} />} loading={downloading} onClick={download}>
              Download certificate (PDF)
            </Button>}
            <Button variant="secondary" icon={<Home size={13}/>} onClick={() => navigate('/student')}>
              Student Portal
            </Button>
            <Button variant="secondary" icon={<Printer size={13}/>} onClick={() => window.print()}>
              Print Result
            </Button>
          </div>
        </div>

        {questions.length > 0 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-sora text-lg font-bold text-gray-900 dark:text-white">
                Detailed Question Review
              </h2>
              <span className="text-xs text-gray-500">
                {questions.length} Question{questions.length !== 1 ? 's' : ''}
              </span>
            </div>

            {questions.map((qr, i) => (
              <div key={qr.question.id || i} className="card p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <p className="text-sm font-semibold text-gray-900 dark:text-white leading-relaxed">
                    <span className="text-gray-400 mr-2 font-mono">Q{i + 1}.</span>
                    {qr.question.text}
                  </p>
                  <span className={`px-2 py-0.5 rounded text-xs font-bold flex-shrink-0 ${
                    qr.isCorrect
                      ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                      : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400'
                  }`}>
                    {qr.isCorrect ? `+${qr.marksAwarded} Marks` : `0 / ${qr.question.marks} Marks`}
                  </span>
                </div>

                {qr.selectedOption ? (
                  <div className={`flex items-center gap-2 text-sm px-3.5 py-2.5 rounded-xl border ${
                    qr.isCorrect
                      ? 'bg-green-50 text-green-700 border-green-200 dark:bg-green-900/20 dark:border-green-800 dark:text-green-300'
                      : 'bg-red-50 text-red-600 border-red-200 dark:bg-red-900/20 dark:border-red-800 dark:text-red-300'
                  }`}>
                    {qr.isCorrect ? <CheckCircle size={15}/> : <XCircle size={15}/>}
                    <span>Your answer: <strong>{qr.selectedOption.text}</strong></span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 text-sm px-3.5 py-2.5 rounded-xl bg-gray-50 text-gray-500 border border-gray-200 dark:bg-surface-dark-3 dark:border-surface-dark-4">
                    <Minus size={15}/>
                    <span>Skipped / Unanswered</span>
                  </div>
                )}

                {!qr.isCorrect && qr.correctOption && (
                  <div className="flex items-center gap-2 text-sm px-3.5 py-2.5 rounded-xl bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-900/20 dark:border-blue-800 dark:text-blue-300">
                    <CheckCircle size={15} className="text-blue-600"/>
                    <span>Correct answer: <strong>{qr.correctOption.text}</strong></span>
                  </div>
                )}

                {studyAI && !qr.isCorrect && qr.correctOption && <StudyHelp path={`tutor/${attemptId}/${qr.question.id}`} label="Explain with AI tutor" />}
                {qr.question.explanation && (
                  <div className="text-xs text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-surface-dark-3 p-3 rounded-xl border border-gray-100 dark:border-surface-dark-4">
                    <strong>Explanation:</strong> {qr.question.explanation}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
