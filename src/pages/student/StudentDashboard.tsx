import type { ReactNode } from 'react';
import {
  ArrowRight,
  BarChart3,
  Bell,
  BookOpen,
  BrainCircuit,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock3,
  FileText,
  Flame,
  GraduationCap,
  History,
  LayoutDashboard,
  Menu,
  MoreHorizontal,
  Play,
  Sparkles,
  Target,
  Trophy,
  UserRound,
  Zap,
} from 'lucide-react';

type DashboardAction = (destination?: string) => void;

export interface StudentDashboardProps {
  /** Displayed student name. */
  studentName?: string;
  /** Optional route handlers; connect these to React Router navigation in your app. */
  onNavigate?: DashboardAction;
  onStartExam?: (examId: string) => void;
  onResumeExam?: (attemptId: string) => void;
}

const stats = [
  { label: 'Available exams', value: '08', detail: '2 added this week', icon: FileText, color: 'text-blue-600 dark:text-blue-400', bg: 'bg-blue-50 dark:bg-blue-950/40' },
  { label: 'Upcoming exams', value: '03', detail: 'Next: Tomorrow, 10:00 AM', icon: CalendarDays, color: 'text-violet-600 dark:text-violet-400', bg: 'bg-violet-50 dark:bg-violet-950/40' },
  { label: 'Average score', value: '87%', detail: '+5.2% from last month', icon: Target, color: 'text-emerald-600 dark:text-emerald-400', bg: 'bg-emerald-50 dark:bg-emerald-950/40' },
  { label: 'Class rank', value: '#12', detail: 'Top 5% of 246 students', icon: Trophy, color: 'text-amber-600 dark:text-amber-400', bg: 'bg-amber-50 dark:bg-amber-950/40' },
];

const availableExams = [
  { id: 'physics-midterm', subject: 'Physics', title: 'Physics Midterm — Grade 12', duration: '90 min', questions: 50, difficulty: 'Medium', date: 'Tomorrow · 10:00 AM', tone: 'blue' },
  { id: 'chemistry-practice', subject: 'Chemistry', title: 'Organic Chemistry Practice', duration: '45 min', questions: 30, difficulty: 'Medium', date: 'Available until Jul 24', tone: 'violet' },
  { id: 'math-aptitude', subject: 'Mathematics', title: 'Quantitative Aptitude Mock', duration: '60 min', questions: 40, difficulty: 'Hard', date: 'Available until Jul 28', tone: 'amber' },
];

const results = [
  { name: 'Mathematics Unit Test', date: 'Jul 16, 2026', score: '92%', accuracy: '90%', status: 'Excellent', color: 'text-emerald-700 bg-emerald-50 dark:text-emerald-300 dark:bg-emerald-950/40' },
  { name: 'English Comprehension', date: 'Jul 11, 2026', score: '85%', accuracy: '86%', status: 'Good', color: 'text-blue-700 bg-blue-50 dark:text-blue-300 dark:bg-blue-950/40' },
  { name: 'Chemistry Foundations', date: 'Jul 04, 2026', score: '72%', accuracy: '73%', status: 'Review', color: 'text-amber-700 bg-amber-50 dark:text-amber-300 dark:bg-amber-950/40' },
];

const activity = [
  { title: 'Completed Mathematics Unit Test', time: 'Today · 11:42 AM', icon: CheckCircle2, iconClass: 'text-emerald-600 bg-emerald-50 dark:text-emerald-400 dark:bg-emerald-950/40' },
  { title: 'Earned the Fast Solver badge', time: 'Yesterday · 5:10 PM', icon: Zap, iconClass: 'text-amber-600 bg-amber-50 dark:text-amber-400 dark:bg-amber-950/40' },
  { title: 'AI study plan updated', time: 'Jul 15 · 8:30 AM', icon: BrainCircuit, iconClass: 'text-violet-600 bg-violet-50 dark:text-violet-400 dark:bg-violet-950/40' },
];

function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 ${className}`}>{children}</section>;
}

function SectionHeading({ title, subtitle, action, onAction }: { title: string; subtitle?: string; action?: string; onAction?: () => void }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-3">
      <div>
        <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">{title}</h2>
        {subtitle && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>}
      </div>
      {action && <button onClick={onAction} className="inline-flex items-center gap-1 text-sm font-semibold text-indigo-600 transition hover:text-indigo-700 dark:text-indigo-400"><span>{action}</span><ChevronRight size={16} /></button>}
    </div>
  );
}

function Difficulty({ children }: { children: string }) {
  const styles = children === 'Hard' ? 'bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300' : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300';
  return <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${styles}`}>{children}</span>;
}

/** A responsive, mock-data dashboard. Requires Tailwind CSS and lucide-react. */
export function StudentDashboard({ studentName = 'Aditya', onNavigate, onStartExam, onResumeExam }: StudentDashboardProps) {
  const firstName = studentName.split(' ')[0];
  const initial = firstName.charAt(0).toUpperCase();

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <button onClick={() => onNavigate?.('dashboard')} className="flex items-center gap-2.5 font-bold text-slate-900 dark:text-white">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-500 text-white shadow-lg shadow-indigo-500/20"><GraduationCap size={20} /></span>
            <span className="hidden sm:block">Exam<span className="text-indigo-600 dark:text-indigo-400">AI</span></span>
          </button>
          <nav className="hidden items-center gap-1 md:flex">
            {[[LayoutDashboard, 'Dashboard'], [FileText, 'My Exams'], [BarChart3, 'Results']].map(([Icon, label]) => {
              const NavIcon = Icon as typeof LayoutDashboard;
              return <button key={label as string} onClick={() => onNavigate?.(String(label))} className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${label === 'Dashboard' ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300' : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-white'}`}><NavIcon size={16} />{label as string}</button>;
            })}
          </nav>
          <div className="flex items-center gap-2 sm:gap-3">
            <button aria-label="Notifications" className="relative rounded-lg p-2 text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-900"><Bell size={19} /><span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-500 ring-2 ring-white dark:ring-slate-950" /></button>
            <button onClick={() => onNavigate?.('profile')} className="flex items-center gap-2 rounded-lg p-1 transition hover:bg-slate-100 dark:hover:bg-slate-900"><span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-500 text-sm font-bold text-white">{initial}</span><span className="hidden text-sm font-semibold sm:block">{firstName}</span></button>
            <button aria-label="Open navigation" className="rounded-lg p-2 text-slate-500 md:hidden"><Menu size={20} /></button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-8 px-4 py-7 sm:px-6 lg:px-8 lg:py-9">
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-700 via-indigo-600 to-violet-600 px-6 py-7 text-white shadow-xl shadow-indigo-600/15 sm:px-8 sm:py-9">
          <div className="absolute -right-16 -top-20 h-64 w-64 rounded-full bg-white/10 blur-2xl" />
          <div className="absolute bottom-0 right-16 h-32 w-32 rounded-full border-[24px] border-white/10" />
          <div className="relative flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
            <div><p className="mb-2 flex items-center gap-2 text-sm font-medium text-indigo-100"><Sparkles size={16} /> Your learning journey is on track</p><h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Good morning, {firstName} 👋</h1><p className="mt-2 max-w-xl text-sm leading-6 text-indigo-100 sm:text-base">You have completed 12 exams this month. Keep your momentum going—Physics Midterm is tomorrow.</p></div>
            <button onClick={() => onResumeExam?.('mock-attempt-physics-01')} className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-white px-4 py-3 text-sm font-bold text-indigo-700 shadow-lg transition hover:-translate-y-0.5 hover:shadow-xl"><Play size={16} fill="currentColor" /> Continue learning</button>
          </div>
        </section>

        <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {stats.map(({ label, value, detail, icon: Icon, color, bg }) => <Card key={label} className="p-5"><div className="flex items-start justify-between"><div><p className="text-sm font-medium text-slate-500 dark:text-slate-400">{label}</p><p className="mt-2 text-3xl font-bold tracking-tight">{value}</p></div><span className={`grid h-10 w-10 place-items-center rounded-xl ${bg} ${color}`}><Icon size={20} /></span></div><p className="mt-4 text-xs font-medium text-slate-500 dark:text-slate-400">{detail}</p></Card>)}
        </section>

        <section className="grid gap-6 xl:grid-cols-5">
          <Card className="overflow-hidden xl:col-span-3">
            <div className="flex flex-col gap-5 border-b border-slate-100 p-5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800"><div><p className="text-sm font-semibold text-indigo-600 dark:text-indigo-400">UP NEXT</p><h2 className="mt-1 text-xl font-bold">Physics Midterm — Grade 12</h2><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Tomorrow, July 20 · 10:00 AM</p></div><span className="inline-flex w-fit items-center gap-2 rounded-lg bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300"><Clock3 size={16} /> 90 min</span></div>
            <div className="grid gap-4 p-5 sm:grid-cols-3"><div><p className="text-xs font-medium uppercase tracking-wide text-slate-400">Questions</p><p className="mt-1 text-lg font-bold">50 MCQs</p></div><div><p className="text-xs font-medium uppercase tracking-wide text-slate-400">Proctoring</p><p className="mt-1 flex items-center gap-1.5 text-lg font-bold text-emerald-600 dark:text-emerald-400"><CheckCircle2 size={17} /> AI enabled</p></div><div className="flex items-end sm:justify-end"><button onClick={() => onStartExam?.('physics-midterm')} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-indigo-700 sm:w-auto"><CalendarDays size={16} /> View details</button></div></div>
          </Card>
          <Card className="p-5 xl:col-span-2"><SectionHeading title="AI study insights" subtitle="Based on your recent assessments" /><div className="space-y-4"><div><div className="mb-2 flex justify-between text-sm"><span className="font-medium">Mathematics</span><span className="font-bold text-emerald-600 dark:text-emerald-400">94%</span></div><div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-2 w-[94%] rounded-full bg-emerald-500" /></div></div><div><div className="mb-2 flex justify-between text-sm"><span className="font-medium">Physics numericals</span><span className="font-bold text-amber-600 dark:text-amber-400">68%</span></div><div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800"><div className="h-2 w-[68%] rounded-full bg-amber-500" /></div></div><div className="rounded-xl bg-violet-50 p-3 text-sm text-violet-900 dark:bg-violet-950/40 dark:text-violet-200"><span className="font-semibold">Recommendation:</span> Practice 15 mechanics questions before tomorrow's exam.</div></div></Card>
        </section>

        <section className="grid gap-6 xl:grid-cols-5">
          <div className="xl:col-span-3"><SectionHeading title="Available exams" subtitle="Choose an assessment to begin" action="View all" onAction={() => onNavigate?.('exams')} /><div className="grid gap-4 md:grid-cols-3">{availableExams.map((exam) => <Card key={exam.id} className="flex flex-col p-5 transition hover:-translate-y-1 hover:shadow-md"><div className="flex items-start justify-between"><span className={`rounded-lg px-2.5 py-1 text-xs font-bold ${exam.tone === 'blue' ? 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300' : exam.tone === 'violet' ? 'bg-violet-50 text-violet-700 dark:bg-violet-950/40 dark:text-violet-300' : 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300'}`}>{exam.subject}</span><MoreHorizontal size={18} className="text-slate-400" /></div><h3 className="mt-4 font-bold leading-5">{exam.title}</h3><p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{exam.date}</p><div className="mt-4 flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400"><Clock3 size={14} />{exam.duration}<span>·</span><span>{exam.questions} Qs</span></div><div className="mt-3"><Difficulty>{exam.difficulty}</Difficulty></div><button onClick={() => onStartExam?.(exam.id)} className="mt-5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 py-2.5 text-sm font-bold transition hover:border-indigo-600 hover:bg-indigo-50 hover:text-indigo-700 dark:border-slate-700 dark:hover:border-indigo-500 dark:hover:bg-indigo-950/30 dark:hover:text-indigo-300">{exam.id === 'physics-midterm' ? 'View exam' : 'Start exam'}<ArrowRight size={15} /></button></Card>)}</div></div>
          <Card className="p-5 xl:col-span-2"><SectionHeading title="Performance" subtitle="Your score trend" /><div className="flex h-36 items-end justify-between gap-3 border-b border-slate-100 pb-2 dark:border-slate-800">{[62, 71, 68, 82, 78, 92].map((value, index) => <div key={index} className="group flex h-full flex-1 flex-col justify-end gap-2"><div className="relative rounded-t-md bg-gradient-to-t from-indigo-600 to-violet-400 transition group-hover:from-indigo-700" style={{ height: `${value}%` }}><span className="absolute -top-5 left-1/2 hidden -translate-x-1/2 text-xs font-bold text-slate-600 group-hover:block dark:text-slate-300">{value}</span></div><span className="text-center text-[10px] text-slate-400">{['Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul'][index]}</span></div>)}</div><div className="mt-5 grid grid-cols-3 divide-x divide-slate-100 text-center dark:divide-slate-800"><div><p className="text-lg font-bold">87%</p><p className="text-xs text-slate-500">Avg. score</p></div><div><p className="text-lg font-bold">1m 22s</p><p className="text-xs text-slate-500">Avg. time</p></div><div><p className="text-lg font-bold">+5.2%</p><p className="text-xs text-slate-500">Growth</p></div></div></Card>
        </section>

        <section className="grid gap-6 xl:grid-cols-5">
          <div className="xl:col-span-3"><SectionHeading title="Recent results" subtitle="Your latest completed assessments" action="All results" onAction={() => onNavigate?.('results')} /><Card className="overflow-x-auto"><table className="w-full min-w-[560px] text-left text-sm"><thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500 dark:bg-slate-900/80 dark:text-slate-400"><tr><th className="px-5 py-3 font-semibold">Assessment</th><th className="px-4 py-3 font-semibold">Score</th><th className="px-4 py-3 font-semibold">Accuracy</th><th className="px-5 py-3 font-semibold">Status</th></tr></thead><tbody className="divide-y divide-slate-100 dark:divide-slate-800">{results.map((result) => <tr key={result.name} className="transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40"><td className="px-5 py-4"><p className="font-semibold text-slate-800 dark:text-slate-100">{result.name}</p><p className="mt-0.5 text-xs text-slate-500">{result.date}</p></td><td className="px-4 py-4 font-bold">{result.score}</td><td className="px-4 py-4 text-slate-600 dark:text-slate-300">{result.accuracy}</td><td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${result.color}`}>{result.status}</span></td></tr>)}</tbody></table></Card></div>
          <div className="xl:col-span-2"><SectionHeading title="Recent activity" action="View all" onAction={() => onNavigate?.('activity')} /><Card className="p-5"><div className="space-y-5">{activity.map(({ title, time, icon: Icon, iconClass }) => <div key={title} className="flex gap-3"><span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${iconClass}`}><Icon size={18} /></span><div><p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{title}</p><p className="mt-0.5 text-xs text-slate-500">{time}</p></div></div>)}</div></Card></div>
        </section>

        <section><SectionHeading title="Quick actions" subtitle="Jump back into your learning" /><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{[[BookOpen, 'Practice test', 'Sharpen your skills', 'practice'], [History, 'Previous results', 'Review your attempts', 'results'], [Flame, 'Daily challenge', 'Maintain your 7-day streak', 'challenge'], [UserRound, 'My profile', 'Manage account settings', 'profile']].map(([Icon, title, description, target]) => { const ActionIcon = Icon as typeof BookOpen; return <button key={title as string} onClick={() => onNavigate?.(target as string)} className="group flex items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4 text-left shadow-sm transition hover:border-indigo-300 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-700"><span className="grid h-10 w-10 place-items-center rounded-xl bg-slate-100 text-indigo-600 transition group-hover:bg-indigo-600 group-hover:text-white dark:bg-slate-800 dark:text-indigo-400"><ActionIcon size={20} /></span><span><span className="block text-sm font-bold">{title as string}</span><span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{description as string}</span></span><ChevronRight size={17} className="ml-auto text-slate-300 group-hover:text-indigo-500" /></button>; })}</div></section>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-30 flex justify-around border-t border-slate-200 bg-white px-2 py-2 md:hidden dark:border-slate-800 dark:bg-slate-950">{[[LayoutDashboard, 'Home'], [FileText, 'Exams'], [BarChart3, 'Results'], [UserRound, 'Profile']].map(([Icon, title]) => { const NavIcon = Icon as typeof LayoutDashboard; return <button key={title as string} onClick={() => onNavigate?.(title as string)} className={`flex flex-col items-center gap-1 rounded-lg px-4 py-1 text-[11px] font-medium ${title === 'Home' ? 'text-indigo-600 dark:text-indigo-400' : 'text-slate-500'}`}><NavIcon size={19} />{title as string}</button>; })}</nav>
      <div className="h-16 md:hidden" />
    </div>
  );
}

export default StudentDashboard;
