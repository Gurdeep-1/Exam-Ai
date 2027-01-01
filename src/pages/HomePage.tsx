import { ThemeToggle } from '../components/shared/ThemeToggle';
import { useNavigate } from 'react-router-dom';
import { Shield, Zap, BarChart2, Lock, CheckCircle, Users, ArrowRight } from 'lucide-react';

const FEATURES = [
  { icon: Shield,    title: 'AI Proctoring Engine',   color: 'from-blue-500 to-indigo-500',   desc: 'Choose face detection, head direction, sound level and tab checks for new exams.' },
  { icon: BarChart2, title: 'Instant Auto-Grading',   color: 'from-purple-500 to-pink-500',   desc: 'Results appear the moment you submit. Answers matched against the key with full question-by-question review.' },
  { icon: Lock,      title: 'Account Controls',      color: 'from-teal-500 to-cyan-500',     desc: 'Administrators can deactivate accounts. Students can access their own attempts and results.' },
  { icon: Zap,       title: 'Real-time Socket Events',color: 'from-amber-500 to-orange-500',  desc: 'Proctors can review flags, view shared camera previews, warn students and end attempts.' },
  { icon: Users,     title: 'Multi-role Access',      color: 'from-rose-500 to-red-500',      desc: 'Students and administrators have separate dashboards for their work.' },
  { icon: CheckCircle,title: 'MCQ Exam Builder',      color: 'from-green-500 to-emerald-500', desc: 'Create exams, add MCQs, mark the answer key, set duration and schedule — all from one modal.' },
];

const STEPS = [
  { n: '01', title: 'Create Exam', desc: 'Admin builds the MCQ paper, sets the answer key, duration, and schedules it for a class.' },
  { n: '02', title: 'Prepare for the exam', desc: 'Students sign in, check required devices, review the rules and start an available exam.' },
  { n: '03', title: 'AI Monitors', desc: 'Enabled checks run in the browser and send flags to proctors for review.' },
  { n: '04', title: 'Instant Results', desc: 'On submission, answers are auto-graded. Score, grade, and full review are shown immediately.' },
];

export function HomePage() {
  const navigate = useNavigate();
  return (
    <div className="font-sans">
      {/* ── Navbar ── */}
      <nav className="h-16 bg-white/90 dark:bg-surface-dark/90 backdrop-blur-md border-b border-gray-200 dark:border-surface-dark-4 sticky top-0 z-50">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-full flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-brand-600 to-indigo-500 flex items-center justify-center">
              <span className="text-white font-sora font-black text-sm">E</span>
            </div>
            <span className="hidden sm:inline font-sora font-semibold text-gray-900 dark:text-white">Exam<strong className="text-brand-600">AI</strong></span>
          </div>
          <div className="hidden md:flex items-center gap-6 text-sm font-medium text-gray-500">
            <a href="#features" className="hover:text-gray-900 transition-colors">Features</a>
            <a href="#how"      className="hover:text-gray-900 transition-colors">How it works</a>
            <a href="#stack"    className="hover:text-gray-900 transition-colors">Tech Stack</a>
          </div>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <button onClick={() => navigate('/login')}
              className="px-2 sm:px-4 py-2 text-sm font-semibold text-gray-600 dark:text-gray-200 hover:text-brand-600 transition-colors">
              Login
            </button>
            <button onClick={() => navigate('/login', { state: { role: 'admin' } })}
              className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold rounded-xl transition-all shadow-[0_2px_8px_rgba(37,99,235,0.3)] hover:shadow-[0_4px_16px_rgba(37,99,235,0.4)]">
              Admin Login →
            </button>
          </div>
        </div>
      </nav>

      {/* ── Hero ── */}
      <section className="relative overflow-hidden bg-gradient-to-br from-white via-blue-50/30 to-indigo-50/40 dark:from-surface-dark-2 dark:to-surface-dark pt-24 pb-20">
        <div className="absolute inset-0 bg-[linear-gradient(rgba(37,99,235,0.04)_1px,transparent_1px),linear-gradient(90deg,rgba(37,99,235,0.04)_1px,transparent_1px)] bg-[size:40px_40px]" />
        <div className="max-w-6xl mx-auto px-6 relative">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 px-3.5 py-1.5 bg-brand-50 border border-brand-100 text-brand-700 text-xs font-semibold rounded-full mb-6">
              <span className="w-1.5 h-1.5 bg-brand-500 rounded-full animate-pulse-dot" />
              React + TypeScript + FastAPI + Socket.IO
            </span>
            <h1 className="font-sora text-5xl font-extrabold leading-[1.1] tracking-tight text-gray-900 dark:text-white mb-5">
              The Future of<br/><span className="text-gradient">Secure Online</span><br/>Examinations
            </h1>
            <p className="text-lg text-gray-500 dark:text-gray-400 mb-8 leading-relaxed">
              Schedule assessments, monitor active exams and review results. Students can also practice math and reasoning at their own pace.
            </p>
            <div className="flex gap-3 flex-wrap">
              <button onClick={() => navigate('/login', { state: { role: 'admin' } })}
                className="flex items-center gap-2 px-6 py-3 bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded-xl transition-all shadow-[0_4px_20px_rgba(37,99,235,0.35)] hover:shadow-[0_8px_32px_rgba(37,99,235,0.45)] hover:-translate-y-0.5">
                Open Admin Panel <ArrowRight size={15} />
              </button>
              <button onClick={() => navigate('/login')}
                className="flex items-center gap-2 px-6 py-3 bg-white dark:bg-surface-dark border border-gray-200 dark:border-surface-dark-4 text-gray-700 dark:text-gray-300 font-semibold rounded-xl transition-all hover:bg-gray-50 hover:shadow-panel">
                Student Portal
              </button>
              <button onClick={() => navigate('/login', { state: { register: true } })}
                className="text-sm font-semibold text-brand-600 dark:text-brand-400 hover:underline">
                Create student account
              </button>
            </div>
            <a href="/demo" className="mt-6 inline-flex items-center gap-2 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm font-semibold text-blue-800 transition hover:bg-blue-100 dark:bg-blue-950 dark:text-blue-100 dark:border-blue-800">
              Try interactive demo <ArrowRight size={15} /> <span className="font-normal">No sign-in</span>
            </a>
            <div className="flex items-center gap-6 mt-10">
              {[['Live','Monitoring'],['Auto','Grading'],['Daily','Challenges'],['CSV','Reports']].map(([n,l]) => (
                <div key={l}><p className="font-sora text-xl font-extrabold text-gray-900 dark:text-white">{n}</p><p className="text-xs text-gray-400">{l}</p></div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── Features ── */}
      <section className="py-24 bg-white dark:bg-surface-dark" id="features">
        <div className="max-w-6xl mx-auto px-6">
          <div className="text-center mb-14">
            <span className="inline-flex px-3.5 py-1.5 bg-brand-50 border border-brand-100 text-brand-700 text-xs font-bold rounded-full uppercase tracking-wider mb-4">Features</span>
            <h2 className="font-sora text-4xl font-extrabold text-gray-900 dark:text-white tracking-tight mb-3">Everything you need</h2>
            <p className="text-gray-500 max-w-lg mx-auto">A complete end-to-end examination management system with AI proctoring, real-time events, and role-based access.</p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {FEATURES.map(f => (
              <div key={f.title} className="card-hover p-6">
                <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${f.color} flex items-center justify-center mb-4`}>
                  <f.icon size={20} className="text-white" />
                </div>
                <h3 className="font-sora text-base font-bold text-gray-900 dark:text-white mb-2">{f.title}</h3>
                <p className="text-sm text-gray-500 leading-relaxed">{f.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── How it works ── */}
      <section className="py-24 bg-surface-2 dark:bg-surface-dark-2" id="how">
        <div className="max-w-6xl mx-auto px-6">
          <div className="text-center mb-14">
            <span className="inline-flex px-3.5 py-1.5 bg-brand-50 border border-brand-100 text-brand-700 text-xs font-bold rounded-full uppercase tracking-wider mb-4">How It Works</span>
            <h2 className="font-sora text-4xl font-extrabold text-gray-900 dark:text-white tracking-tight">From setup to results in minutes</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            {STEPS.map((s, i) => (
              <div key={s.n} className="card p-6 relative">
                {i < STEPS.length - 1 && <div className="hidden md:block absolute top-8 -right-3 w-6 h-px bg-gray-300 dark:bg-surface-dark-4 z-10" />}
                <span className="font-mono text-xs font-bold text-brand-500 mb-3 block">{s.n}</span>
                <h4 className="font-sora font-bold text-gray-900 dark:text-white mb-2">{s.title}</h4>
                <p className="text-sm text-gray-500 leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Tech Stack ── */}
      <section className="py-20 bg-gray-900 dark:bg-gray-950" id="stack">
        <div className="max-w-6xl mx-auto px-6 text-center">
          <h2 className="font-sora text-3xl font-extrabold text-white mb-3">Built with a real stack</h2>
          <p className="text-gray-400 mb-10">No single-file hacks. Proper separation of concerns, typed throughout.</p>
          <div className="flex flex-wrap justify-center gap-3">
            {['React 18','TypeScript','Vite','Tailwind CSS','React Router','TensorFlow.js','BlazeFace','React Hook Form','FastAPI','Python','Socket.IO','JWT','bcrypt','PostgreSQL','Pydantic','SlowAPI','Structlog','Recharts','Lucide'].map(t => (
              <span key={t} className="px-3.5 py-1.5 bg-white/10 border border-white/15 text-white/80 text-sm font-medium rounded-xl">
                {t}
              </span>
            ))}
          </div>
          <div className="flex gap-3 justify-center mt-10">
            <button onClick={() => navigate('/login', { state: { role: 'admin' } })} className="px-6 py-3 bg-brand-600 hover:bg-brand-700 text-white font-semibold rounded-xl transition-all">
              Open Admin Panel →
            </button>
            <button onClick={() => navigate('/login')} className="px-6 py-3 bg-white/10 hover:bg-white/15 text-white font-semibold rounded-xl transition-all border border-white/20">
              Student Portal
            </button>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-gray-950 text-gray-500 text-sm py-8 text-center border-t border-gray-800">
        © 2026 ExamAI. Built with React + TypeScript + FastAPI + Socket.IO.
      </footer>
    </div>
  );
}
