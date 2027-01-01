import { isDemo } from '../../demo/mode';
import { StudyHelp, useStudyAI } from '../../components/shared/StudyHelp';
import { DashboardBrand } from '../../components/shared/DashboardBrand';
import { ThemeToggle } from '../../components/shared/ThemeToggle';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Bell,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock3,
  FileText,
  Flame,
  History,
  LayoutDashboard,
  LogOut,
  Play,
  Target,
  Trophy,
  UserRound,
  Zap,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useToast } from '../../components/shared/Toast';
import { Modal } from '../../components/shared/Modal';
import { Button } from '../../components/shared/Button';
import { examService } from '../../services/examService';
import { attemptService, type MyAttempt } from '../../services/attemptService';
import type { ExamSummary } from '../../types';

type DashboardAction = (destination?: string) => void;

export interface StudentDashboardProps {
  /** Displayed student name — defaults to the logged-in user. */
  studentName?: string;
  /** Optional route handlers; when omitted the dashboard wires up real navigation itself. */
  onNavigate?: DashboardAction;
  onStartExam?: (examId: string) => void;
  onResumeExam?: (attemptId: string) => void;
}

function Card({ children, className = '' }: { children?: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 ${className}`}>{children}</section>;
}

function SectionHeading({ title, subtitle, action, onAction }: { title: string; subtitle?: string; action?: string; onAction?: () => void }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-3">
      <div>
        <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">{title}</h2>
        {subtitle && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
      </div>
      {action && <button onClick={onAction} className="inline-flex items-center gap-1 text-sm font-semibold text-blue-600 transition hover:text-blue-700 dark:text-blue-400"><span>{action}</span><ChevronRight size={16} /></button>}
    </div>
  );
}

function subjectTone(subject: string): 'blue' | 'violet' | 'amber' {
  const tones: Array<'blue' | 'violet' | 'amber'> = ['blue', 'violet', 'amber'];
  let hash = 0;
  for (let i = 0; i < subject.length; i++) hash = (hash + subject.charCodeAt(i)) % tones.length;
  return tones[hash];
}

function toneClasses(tone: 'blue' | 'violet' | 'amber'): string {
  return tone === 'blue'
    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300'
    : tone === 'violet'
    ? 'bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300'
    : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300';
}

function formatDate(value?: string | Date): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatDateTime(value?: string | Date): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function countdown(start: string | Date, now: number) {
  const seconds = Math.max(0, Math.ceil((new Date(start).getTime() - now) / 1000));
  const days = Math.floor(seconds / 86400);
  const clock = [Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60]
    .map(n => String(n).padStart(2, '0')).join(':');
  return days ? `${days}d ${clock}` : clock;
}

function examTitle(examId: MyAttempt['examId']): string {
  return typeof examId === 'string' ? examId : examId?.title ?? 'Untitled exam';
}

function examIdOf(examId: MyAttempt['examId']): string {
  return typeof examId === 'string' ? examId : examId?.id;
}

/** Student dashboard wired to live exam and attempt data. */
export function StudentDashboard({ studentName, onNavigate, onStartExam, onResumeExam }: StudentDashboardProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const studyAI = useStudyAI();
  const toast = useToast();
  const [profileOpen, setProfileOpen] = useState(false);

  const displayName = studentName ?? user?.name ?? 'Student';
  const firstName = displayName.split(' ')[0];
  const initial = firstName.charAt(0).toUpperCase();

  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [attempts, setAttempts] = useState<MyAttempt[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [now, setNow] = useState(Date.now);
  const [showAll, setShowAll] = useState(false);
  const [showActivity, setShowActivity] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);

  const loadDashboard = async (background = false) => {
    if (!background) setIsLoading(true);
    setLoadError(null);
    try {
      const [examPage, myAttempts] = await Promise.all([
        examService.listAll(),
        attemptService.getMyAttempts(),
      ]);
      setExams(examPage);
      setNow(Date.now());
      setAttempts(myAttempts);
    } catch (err) {
      setLoadError((err as { message?: string } | null)?.message || 'Could not load your dashboard right now.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadDashboard();
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    const refresh = () => { if (!document.hidden) void loadDashboard(true); };
    const poll = window.setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  const attemptedExamIds = useMemo(() => new Set(attempts.map(a => examIdOf(a.examId))), [attempts]);
  const inProgressAttempt = useMemo(() => attempts.find(a => a.status === 'in_progress'), [attempts]);
  const completedAttempts = useMemo(
    () => attempts.filter(a => a.status === 'submitted' || a.status === 'auto_submitted').sort((a, b) => {
      const at = new Date(a.submittedAt ?? 0).getTime();
      const bt = new Date(b.submittedAt ?? 0).getTime();
      return bt - at;
    }),
    [attempts]
  );

  const results = attempts.filter(a => ['submitted', 'auto_submitted', 'disqualified'].includes(a.status))
    .sort((a, b) => new Date(b.submittedAt ?? 0).getTime() - new Date(a.submittedAt ?? 0).getTime());
  const eligible = exams.filter(e => !attemptedExamIds.has(e.id) && ['scheduled', 'live'].includes(e.status)
    && (!e.endsAt || new Date(e.endsAt).getTime() > now));
  const availableExams = eligible.filter(e => new Date(e.scheduledAt).getTime() <= now);
  const demoQuiz = isDemo && availableExams.find(e => e.id === 'quick');
  const upcomingExams = eligible.filter(e => new Date(e.scheduledAt).getTime() > now)
    .sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
  const nextExam = upcomingExams[0];

  const avgPercentage = completedAttempts.length
    ? Math.round(completedAttempts.reduce((sum, a) => sum + (a.percentage ?? 0), 0) / completedAttempts.length)
    : null;

  const stats = [
    {
      label: 'Available exams', value: String(availableExams.length).padStart(2, '0'),
      detail: availableExams.length ? `${availableExams.length} ready to attempt` : 'Nothing new right now',
      icon: FileText, color: 'text-blue-600 dark:text-blue-400', bg: 'bg-blue-50 dark:bg-blue-950/40',
    },
    {
      label: 'Upcoming exams', value: String(upcomingExams.length).padStart(2, '0'),
      detail: nextExam ? `Next: ${formatDateTime(nextExam.scheduledAt)}` : 'None scheduled',
      icon: CalendarDays, color: 'text-violet-600 dark:text-violet-400', bg: 'bg-violet-50 dark:bg-violet-950/40',
    },
    {
      label: 'Average score', value: avgPercentage !== null ? `${avgPercentage}%` : '—',
      detail: completedAttempts.length ? `Across ${completedAttempts.length} completed exam${completedAttempts.length === 1 ? '' : 's'}` : 'Complete an exam to see this',
      icon: Target, color: 'text-emerald-600 dark:text-emerald-400', bg: 'bg-emerald-50 dark:bg-emerald-950/40',
    },
    {
      label: 'Completed', value: String(completedAttempts.length).padStart(2, '0'),
      detail: completedAttempts.filter(a => a.passed).length + ' passed',
      icon: Trophy, color: 'text-amber-600 dark:text-amber-400', bg: 'bg-amber-50 dark:bg-amber-950/40',
    },
  ];

  const subjects = useMemo(() => {
    const totals = new Map<string, { count: number; sum: number }>();
    for (const attempt of completedAttempts) {
      if (attempt.percentage == null) continue;
      const name = (typeof attempt.examId !== 'string' && attempt.examId?.subject?.trim()) || 'Other';
      const data = totals.get(name) ?? { count: 0, sum: 0 };
      data.sum += attempt.percentage;
      data.count++;
      totals.set(name, data);
    }
    return Array.from(totals, ([name, { count, sum }]) => ({ name, count, score: Math.round(sum / count) }))
      .sort((a, b) => a.score - b.score);
  }, [completedAttempts]);

  const trend = completedAttempts.slice(0, 6).reverse();

  const activity = results.slice(0, showActivity ? results.length : 4).map(a => ({
    title: `${a.status === 'disqualified' ? 'Disqualified from' : 'Completed'} ${examTitle(a.examId)}`,
    time: formatDateTime(a.submittedAt),
    icon: CheckCircle2,
    iconClass: 'text-emerald-600 bg-emerald-50 dark:text-emerald-400 dark:bg-emerald-950/40',
  }));
  if (inProgressAttempt) {
    activity.unshift({
      title: `Started ${examTitle(inProgressAttempt.examId)}`,
      time: formatDateTime(inProgressAttempt.startedAt),
      icon: Zap,
      iconClass: 'text-amber-600 bg-amber-50 dark:text-amber-400 dark:bg-amber-950/40',
    });
  }

  const handleNavigate: DashboardAction = (destination) => {
    if (onNavigate) return onNavigate(destination);
    const target = (destination ?? '').toLowerCase();
    if (target === 'dashboard' || target === 'home') { navigate('/student'); return; }
    if (target === 'my exams' || target === 'exams') {
      document.getElementById('available-exams')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    if (target === 'results' || target === 'all results') {
      setShowAll(true);
      if (results.length) document.getElementById('results')?.scrollIntoView({ behavior: 'smooth' });
      else toast.info('You have no results yet — complete an exam first.');
      return;
    }
    if (target === 'activity' || target === 'view all') {
      setShowActivity(true);
      document.getElementById('recent-activity')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    if (target === 'profile' || target === 'my profile') {
      setProfileOpen(true);
      return;
    }
    if (target === 'practice' || target === 'practice test') {
      navigate('/student/practice');
      return;
    }
    if (target === 'challenge' || target === 'daily challenge') {
      navigate('/student/daily');
      return;
    }

  };

  const handleStartExam = (examId: string) => {
    if (onStartExam) return onStartExam(examId);
    navigate(`/instructions?examId=${encodeURIComponent(examId)}`);
  };

  const handleResumeExam = (attemptId: string) => {
    if (onResumeExam) return onResumeExam(attemptId);
    const attempt = attempts.find(a => a.id === attemptId);
    const examId = attempt ? examIdOf(attempt.examId) : undefined;
    if (examId) navigate(`/exam/${examId}?attemptId=${attemptId}`);
    else toast.error('Could not find that exam attempt.');
  };

  return (
    <div className="min-h-screen [overflow-wrap:anywhere] bg-slate-50 font-sans text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <button aria-label="Student dashboard" onClick={() => handleNavigate('dashboard')} className="flex min-w-0 items-center gap-2.5 text-slate-900 dark:text-white">
            <DashboardBrand student />
          </button>
          <nav className="hidden items-center gap-1 md:flex">
            {[[LayoutDashboard, 'Dashboard'], [FileText, 'My Exams'], [BarChart3, 'Results']].map(([Icon, label]) => {
              const NavIcon = Icon as typeof LayoutDashboard;
              return <button key={label as string} onClick={() => handleNavigate(String(label))} className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${label === 'Dashboard' ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/50 dark:text-blue-300' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-white'}`}><NavIcon size={16} />{label as string}</button>;
            })}
          </nav>
          <div className="flex items-center gap-2 sm:gap-3">
            <ThemeToggle />
            <button aria-label="Notifications" onClick={() => toast.info(inProgressAttempt ? 'You have an exam in progress.' : 'No new notifications.')} className="relative rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-900">
              <Bell size={19} />
              {inProgressAttempt && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-950" />}
            </button>
            <button onClick={() => handleNavigate('profile')} className="flex items-center gap-2 rounded-lg p-1 transition hover:bg-slate-100 dark:hover:bg-slate-900"><span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-blue-500 to-sky-500 text-sm font-bold text-white">{initial}</span><span className="hidden text-sm font-semibold sm:block">{firstName}</span></button>
            <button
              aria-label="Sign out"
              title="Sign out"
              onClick={() => { logout(); navigate('/login', { replace: true }); }}
              className="rounded-lg p-2 text-slate-500 transition hover:bg-rose-50 hover:text-rose-600 dark:text-slate-400 dark:hover:bg-rose-950/40 dark:hover:text-rose-400"
            >
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-8 px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
        {loadError && (
          <div className="flex items-center justify-between gap-4 rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300">
            <span>{loadError}</span>
            <button onClick={() => loadDashboard()} className="shrink-0 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-rose-700">Retry</button>
          </div>
        )}

        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-blue-800 via-blue-700 to-blue-500 px-6 py-7 text-white shadow-xl shadow-blue-600/15 sm:px-8 sm:py-9">
          <div className="absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
          <div className="absolute bottom-0 right-16 h-32 w-32 rounded-full border-[24px] border-white/10" />
          <div className="relative flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-widest text-blue-100">{user?.institution || 'Student dashboard'}</p>
              <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Welcome, {firstName}</h1>
              <p className="mt-2 max-w-xl text-sm leading-6 text-blue-100 sm:text-base">
                {isLoading ? 'Checking your schedule…' : loadError ? 'Your schedule is unavailable.'
                  : inProgressAttempt ? `Continue ${examTitle(inProgressAttempt.examId)} where you left off.`
                  : availableExams.length ? `${availableExams.length} exam${availableExams.length === 1 ? ' is' : 's are'} ready to start.`
                  : nextExam ? `Next up · ${nextExam.title}` : 'No exams are scheduled right now.'}
              </p>
            </div>
            {inProgressAttempt ? (
              <button onClick={() => handleResumeExam(inProgressAttempt.id)} className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-bold text-blue-700 shadow-lg transition hover:-translate-y-0.5 hover:shadow-xl"><Play size={16} fill="currentColor" /> Continue exam</button>
            ) : nextExam && !availableExams.length ? (
              <button onClick={() => { setShowSchedule(true); document.getElementById('schedule')?.scrollIntoView({ behavior: 'smooth' }); }} className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-bold text-blue-700 shadow-lg transition hover:-translate-y-0.5 hover:shadow-xl"><Play size={16} fill="currentColor" /> View schedule</button>
            ) : (
              <button onClick={() => demoQuiz ? handleStartExam(demoQuiz.id) : handleNavigate('exams')} className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-bold text-blue-700 shadow-lg transition hover:-translate-y-0.5 hover:shadow-xl"><Play size={16} fill="currentColor" /> {demoQuiz ? 'Try the 3-question quiz' : 'Browse exams'}</button>
            )}
          </div>
        </section>

        <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          {stats.map(({ label, value, detail, icon: Icon, color, bg }) => (
            <Card key={label} className="min-w-0 p-3 sm:p-5">
              <div className="flex items-start justify-between">
                <div><p className="text-sm font-medium text-slate-500 dark:text-slate-400">{label}</p>{isLoading ? <div className="mt-2 h-8 w-16 rounded bg-slate-200 motion-safe:animate-pulse dark:bg-slate-700" /> : <p key={value} className="mt-2 text-3xl font-bold tracking-tight motion-safe:animate-fade-up">{value}</p>}</div>
                <span className={`hidden h-10 w-10 place-items-center rounded-xl sm:grid ${bg} ${color}`}><Icon size={20} /></span>
              </div>
              <p className="mt-4 text-xs font-medium text-slate-500 dark:text-slate-400">{isLoading ? 'Loading…' : detail}</p>
            </Card>
          ))}
        </section>

        {nextExam && (
          <section id="schedule" className="scroll-mt-20">
            <Card className="overflow-hidden xl:col-span-3">
              <div className="flex flex-col gap-5 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800">
                <div>
                  <p className="text-sm font-semibold text-blue-600 dark:text-blue-400">UP NEXT</p>
                  <h2 className="mt-1 text-xl font-bold">{nextExam.title}</h2>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{formatDateTime(nextExam.scheduledAt)}</p>
                  <p className="mt-3 text-sm font-semibold tabular-nums text-blue-700 dark:text-blue-300">Starts in {countdown(nextExam.scheduledAt, now)}</p>
                </div>
                <span className="inline-flex w-fit items-center gap-2 rounded-lg bg-blue-50 px-3 py-2 text-sm font-semibold text-blue-700 dark:bg-blue-950/50 dark:text-blue-300"><Clock3 size={16} /> {nextExam.duration} min</span>
              </div>
              <div className="grid gap-4 p-5 sm:grid-cols-3">
                <div><p className="text-xs font-medium uppercase tracking-wide text-slate-400">Total marks</p><p className="mt-1 text-lg font-bold">{nextExam.totalMarks}</p></div>
                <div><p className="text-xs font-medium uppercase tracking-wide text-slate-400">Subject</p><p className="mt-1 text-lg font-bold">{nextExam.subject}</p></div>
                <div className="flex items-end sm:justify-end"><button onClick={() => setShowSchedule(v => !v)} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-blue-700 sm:w-auto"><CalendarDays size={16} /> {showSchedule ? 'Hide schedule' : 'View schedule'}</button></div>
              </div>
              {showSchedule && <ul className="divide-y px-5 pb-4 text-sm">
                {upcomingExams.map(e => <li key={e.id} className="flex justify-between gap-3 py-2"><strong>{e.title}</strong><span>{formatDateTime(e.scheduledAt)}</span></li>)}
              </ul>}
            </Card>
          </section>
        )}

        <section className="grid gap-6 xl:grid-cols-5">
          <div id="available-exams" className="scroll-mt-20 xl:col-span-3">
            <SectionHeading title="Available exams" subtitle="Choose an assessment to begin" action="View all" onAction={() => handleNavigate('exams')} />
            {isLoading ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{[0, 1, 2].map(i => <Card key={i} className="h-48 animate-pulse p-5" />)}</div>
            ) : availableExams.length ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {availableExams.map((exam) => {
                  const tone = subjectTone(exam.subject);
                  return (
                    <Card key={exam.id} className="flex min-w-0 flex-col p-5 transition motion-safe:hover:-translate-y-1 hover:shadow-md [overflow-wrap:anywhere]">
                      <div className="flex items-start justify-between">
                        <span className={`rounded-lg px-2.5 py-1 text-xs font-bold ${toneClasses(tone)}`}>{exam.subject}</span>
                      </div>
                      <h3 className="mt-4 font-bold leading-5">{exam.title}</h3>
                      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">Live now</p>
                      <div className="mt-auto flex flex-wrap items-center gap-2 pt-4 text-xs text-slate-500 dark:text-slate-400"><Clock3 size={14} />{exam.duration} min<span>·</span><span>{exam.totalMarks} marks</span></div>
                      <button onClick={() => handleStartExam(exam.id)} className="mt-5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2.5 text-sm font-bold transition hover:border-blue-600 hover:bg-blue-50 hover:text-blue-700 dark:border-slate-700 dark:hover:border-blue-500 dark:hover:bg-blue-950/30 dark:hover:text-blue-300">
                        Start exam<ArrowRight size={15} />
                      </button>
                    </Card>
                  );
                })}
              </div>
            ) : (
              <Card className="p-8 text-center text-sm text-slate-400">No exams available right now — check back later.</Card>
            )}
          </div>

          <div id="recent-activity" className="xl:col-span-2">
            <SectionHeading title="Recent activity" action="View all" onAction={() => handleNavigate('activity')} />
            <Card className="p-5">
              {isLoading ? (
                <div className="space-y-5">{[0, 1, 2].map(i => <div key={i} className="h-9 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800" />)}</div>
              ) : activity.length ? (
                <div className="space-y-5">
                  {activity.map(({ title, time, icon: Icon, iconClass }, i) => (
                    <div key={i} className="flex gap-3">
                      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${iconClass}`}><Icon size={18} /></span>
                      <div><p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{title}</p><p className="mt-0.5 text-xs text-slate-500">{time}</p></div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-6 text-center text-sm text-slate-400">Nothing here yet.</p>
              )}
            </Card>
          </div>
        </section>

        <section className="grid gap-6 xl:grid-cols-5">
          <div className="xl:col-span-3">
            <div id="results" className="scroll-mt-20" /><SectionHeading title={showAll ? 'All results' : 'Recent results'} subtitle="Your latest completed assessments" action="All results" onAction={() => handleNavigate('results')} />
            <Card className="overflow-x-auto">
              {results.length ? (
                <table className="w-full text-left text-sm student-results">
                  <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-900/80 dark:text-slate-400">
                    <tr><th className="px-5 py-3 font-semibold">Assessment</th><th className="px-4 py-3 font-semibold">Score</th><th className="px-4 py-3 font-semibold">Grade</th><th className="px-5 py-3 font-semibold">Status</th></tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {results.slice(0, showAll ? results.length : 5).map((result) => {
                      const dq = result.status === 'disqualified';
                      const status = dq ? { label: 'Disqualified', color: 'bg-red-50 text-red-700' }
                        : result.passed ? {label: 'Passed', color: 'bg-green-50 text-green-700'} : {label: 'Failed', color: 'bg-amber-50 text-amber-700'};
                      return (
                        <tr key={result.id} onClick={() => navigate(`/result/${result.id}`)} className="cursor-pointer transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                          <td className="px-5 py-4"><button className="text-left font-semibold text-blue-700 dark:text-blue-300">{examTitle(result.examId)}</button><p className="mt-0.5 text-xs text-slate-500">{formatDate(result.submittedAt)}</p></td>
                          <td className="px-4 py-4 font-bold">{!dq && result.percentage != null ? `${Math.round(result.percentage)}%` : '—'}</td>
                          <td className="px-4 py-4 text-slate-600 dark:text-slate-300">{dq ? '—' : result.grade ?? '—'}</td>
                          <td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${status.color}`}>{status.label}</span></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : (
                <p className="p-8 text-center text-sm text-slate-400">{isLoading ? 'Loading results…' : 'No completed exams yet.'}</p>
              )}
            </Card>
          </div>

          <div className="xl:col-span-2">
            <SectionHeading title="Performance" subtitle="Completed exams only" />
            <Card className="space-y-5 p-5">
              {trend.length ? <>
                <h3 className="text-sm font-semibold">Recent scores · oldest to newest</h3>
                <div className="flex h-36 items-end justify-between gap-2 border-b border-slate-200 dark:border-slate-700">
                  {trend.map((a, i) => (
                    <button key={a.id} onClick={() => navigate(`/result/${a.id}`)}
                      title={examTitle(a.examId)} aria-label={`${examTitle(a.examId)}, ${a.percentage}%, view result`}
                      className="group flex h-full min-w-0 flex-1 flex-col justify-end gap-1 text-xs font-semibold">
                      <span>{Math.round(a.percentage ?? 0)}%</span>
                      <span className="w-full rounded-t-md bg-blue-500 transition-colors group-hover:bg-blue-700"
                        style={{height: `${(a.percentage ?? 0) * 0.8}%`}} />
                      <span className="w-full truncate pb-1 text-slate-500 dark:text-slate-300">{i + 1}</span>
                    </button>
                  ))}
                </div>
                <h3 className="text-sm font-semibold">Average by subject</h3>
                {subjects.map(({ name, score, count }) => (
                  <div key={name}>
                    <div className="mb-2 flex justify-between gap-3 text-sm">
                      <span className="break-words font-medium">{name} · {count} exam{count === 1 ? '' : 's'}</span>
                      <span className="font-bold">{score}%</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div className="h-full rounded-full bg-blue-500" style={{width: `${score}%`}} />
                    </div>
                  </div>
                ))}
                {subjects.length > 1 && <p className="text-sm text-slate-600 dark:text-slate-300">Lowest subject average · <strong>{subjects[0].name} ({subjects[0].score}%)</strong></p>}
                {studyAI && <div className="space-y-3">
                  <StudyHelp path="report" label="AI performance report" />
                  <Button size="sm" onClick={() => navigate('/student/smart')}>Smart practice</Button>
                </div>}
              </> : <p className="py-6 text-center text-sm text-slate-500">{isLoading ? 'Loading scores…' : 'Complete your first exam to see your progress.'}</p>}
            </Card>
          </div>
        </section>

        <section>
          <SectionHeading title="Quick actions" subtitle="Jump back into your learning" />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[[BookOpen, 'Practice test', 'Five math and reasoning questions', 'practice'], [History, 'Previous results', 'Review your attempts', 'results'], [Flame, 'Daily challenge', 'Maintain your streak', 'challenge'], [UserRound, 'My profile', 'View account details', 'profile']].map(([Icon, title, description, target]) => {
              const ActionIcon = Icon as typeof BookOpen;
              return (
                <button key={title as string} onClick={() => handleNavigate(target as string)} className="group flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-blue-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-blue-700">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-slate-100 text-blue-600 transition group-hover:bg-blue-600 group-hover:text-white dark:bg-slate-800 dark:text-blue-400"><ActionIcon size={20} /></span>
                  <span><span className="block text-sm font-bold">{title as string}</span><span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{description as string}</span></span>
                  <ChevronRight size={17} className="ml-auto text-slate-300 group-hover:text-blue-500" />
                </button>
              );
            })}
          </div>
        </section>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-slate-200 bg-white px-2 py-2 md:hidden dark:border-slate-800 dark:bg-slate-950">
        {[[LayoutDashboard, 'Home'], [FileText, 'Exams'], [BarChart3, 'Results'], [UserRound, 'Profile']].map(([Icon, title]) => {
          const NavIcon = Icon as typeof LayoutDashboard;
          return <button key={title as string} onClick={() => handleNavigate(title as string)} className={`flex flex-col items-center gap-1 rounded-lg px-4 py-1 text-[11px] font-medium ${title === 'Home' ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500'}`}><NavIcon size={19} />{title as string}</button>;
        })}
      </nav>
      <div className="h-16 md:hidden" />

      <Modal
        open={profileOpen}
        onClose={() => setProfileOpen(false)}
        size="sm"
        title="Student Profile"
        footer={<>
          <Button variant="secondary" onClick={() => setProfileOpen(false)}>Close</Button>
          <Button variant="danger" icon={<LogOut size={13} />} onClick={() => { logout(); navigate('/login', { replace: true }); }}>Sign Out</Button>
        </>}
      >
        <div className="space-y-3 text-sm">
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-12 place-items-center rounded-xl bg-gradient-to-br from-blue-500 to-sky-500 text-lg font-bold text-white">{initial}</span>
            <div>
              <p className="font-bold text-slate-900 dark:text-white">{displayName}</p>
              <p className="text-xs text-slate-500">{user?.email || user?.phone || 'Student Account'}</p>
            </div>
          </div>
          <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 p-3 space-y-1.5 text-xs">
            <div className="flex justify-between"><span className="text-slate-500">Role</span><span className="font-semibold capitalize">{user?.role || 'student'}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Roll Number</span><span className="font-mono font-semibold">{user?.rollNumber || '—'}</span></div>
            <div className="flex justify-between"><span className="text-slate-500">Completed Exams</span><span className="font-semibold">{completedAttempts.length}</span></div>
          </div>
        </div>
      </Modal>
    </div>
  );
}

export default StudentDashboard;
