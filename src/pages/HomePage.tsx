import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Check, Github, GraduationCap, Layers, ScanFace, ShieldCheck, SlidersHorizontal, Trophy } from 'lucide-react';
import { ThemeToggle } from '../components/shared/ThemeToggle';

const features = [
  [SlidersHorizontal, 'Build an exam', 'Choose a roster, reuse questions from the bank and set the schedule and review rules.'],
  [ScanFace, 'Review live flags', 'Follow active sessions, inspect timestamped events and decide when to intervene.'],
  [Trophy, 'Understand results', 'Compare class performance, review individual answers and export attendance and scores.'],
] as const;

export function PublicHeader() {
  const navigate = useNavigate();
  return <header className="border-b border-slate-200 dark:border-slate-800">
    <div className="mx-auto flex h-[72px] max-w-7xl items-center gap-2 px-4 sm:gap-5 sm:px-8">
      <Link to="/" className="mr-auto flex items-center gap-2 font-sora text-lg font-bold tracking-tight sm:text-xl">
        <span className="rounded-xl bg-blue-600 p-2 text-white"><GraduationCap size={22}/></span>
        <span>Exam<span className="text-blue-600 dark:text-blue-400">AI</span></span>
      </Link>
      <nav className="hidden items-center gap-6 text-sm font-semibold md:flex">
        <a href="/#features">Features</a>
        <Link to="/architecture">Architecture</Link>
        <a href="https://github.com/Gurdeep-1/Exam-Ai" className="flex items-center gap-1"><Github size={16}/> GitHub</a>
      </nav>
      <ThemeToggle />
      <button className="btn-secondary btn-md" onClick={() => navigate('/login')}>Login</button>
      <button className="btn-primary btn-md hidden sm:inline-flex" onClick={() => navigate('/login', { state: { role: 'admin' } })}>Admin Login</button>
    </div>
  </header>;
}

function SampleQuestion() {
  const [choice, setChoice] = useState('');
  const answer = 'Queue';
  return <section aria-label="Interactive sample question" className="relative isolate overflow-hidden rounded-[28px] bg-[#102659] p-4 text-white shadow-xl sm:p-8">
    <div aria-hidden className="absolute inset-0 -z-10 opacity-40" style={{ background: 'radial-gradient(#8badff 1px,transparent 1px) 0 0 / 18px 18px, linear-gradient(130deg,#2449ab,transparent)' }} />
    <div className="mb-6 flex items-center justify-between gap-2 text-xs font-semibold">
      <span className="flex items-center gap-2"><span className="size-2 rounded-full bg-emerald-300"/> Interactive preview</span>
      <span className="font-mono text-blue-200">01 / 01</span>
    </div>
    <div className="rounded-2xl bg-white p-5 text-slate-950 shadow-lg sm:p-7">
      <div className="mb-4 flex items-center justify-between text-xs font-bold text-blue-700">
        <span className="rounded-lg bg-blue-50 px-3 py-1.5">Data structures</span><span>2 marks</span>
      </div>
      <h2 className="mb-5 text-lg leading-snug sm:text-xl">Which data structure follows first in, first out (FIFO)?</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        {['Stack', 'Queue', 'Tree', 'Graph'].map((value,i) => (
          <button key={value} onClick={() => setChoice(value)} aria-pressed={choice === value}
            className={'flex items-center gap-3 rounded-xl border p-3 text-sm font-semibold transition ' + (choice !== value ? 'border-slate-200 hover:border-blue-500 hover:bg-blue-50' :
              choice === answer ? 'border-emerald-500 bg-emerald-50 text-emerald-800' : 'border-amber-500 bg-amber-50 text-amber-900')}>
            <span className="grid size-7 place-items-center rounded-lg bg-slate-100 font-mono text-xs text-slate-600">{'ABCD'[i]}</span>{value}
            {choice === value && <Check size={16}/>}
          </button>
        ))}
      </div>
    </div>
    <div className="mt-6 flex min-h-10 items-center justify-between gap-3 text-sm text-blue-100">
      <p aria-live="polite">{!choice ? 'Choose an answer for instant feedback.' : choice === answer ? 'Correct! A queue follows first in, first out.' : 'Try again. Think of a line at a ticket counter.'}</p>
      {choice && <button className="font-bold text-white underline" onClick={() => setChoice('')}>Retry</button>}
    </div>
  </section>;
}

export function HomePage() {
  const navigate = useNavigate();
  return <div className="min-h-screen bg-white text-slate-950 dark:bg-slate-950 dark:text-white">
    <PublicHeader />
    <main>
      <div className="mx-auto grid max-w-7xl items-center gap-10 px-5 py-12 sm:px-8 lg:grid-cols-2 lg:gap-14 lg:py-20">
        <div>
          <p className="mb-5 flex items-center gap-2 text-sm font-bold text-blue-700 dark:text-blue-400"><ShieldCheck size={19}/> AI-assisted online exams</p>
          <h1 className="text-[clamp(2.5rem,5vw,4.5rem)] font-extrabold leading-[1.08] tracking-[-0.055em]">Run the exam.<br/><span className="text-blue-600 dark:text-blue-400">See the results.</span></h1>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-slate-600 dark:text-slate-300">Create a quiz, follow live proctoring alerts and see how the class performed. Try both sides of ExamAI in one browser tab.</p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <a href="/demo" className="btn-primary btn-lg">Try live demo <ArrowRight size={17}/></a>
            <Link to="/architecture" className="btn-secondary btn-lg"><Layers size={17}/> Explore architecture</Link>
          </div>
          <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">Sample data · No account or camera needed</p>
          <a className="mt-5 inline-flex items-center gap-2 text-sm font-semibold hover:underline md:hidden" href="https://github.com/Gurdeep-1/Exam-Ai"><Github size={16}/> View GitHub</a>
        </div>
        <SampleQuestion />
      </div>
      <section id="features" className="border-y border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900">
        <div id="how" className="mx-auto grid max-w-7xl gap-8 px-5 py-12 sm:px-8 md:grid-cols-3">
          {features.map(([Icon,title,description]) => <article key={title}>
            <Icon className="mb-4 text-blue-600 dark:text-blue-400" size={26}/>
            <h2 className="mb-2 text-lg">{title}</h2>
            <p className="max-w-sm text-slate-600 dark:text-slate-300">{description}</p>
          </article>)}
        </div>
      </section>
      <section className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-5 px-5 py-10 sm:px-8">
        <h2 className="text-xl">Here for a scheduled exam?</h2>
        <div className="flex flex-wrap gap-3">
          <button className="btn-primary btn-md" onClick={() => navigate('/login')}>Student Portal <ArrowUpRight size={15}/></button>
          <button className="btn-secondary btn-md" onClick={() => navigate('/login', { state: { register: true } })}>Create student account</button>
          <button className="btn-secondary btn-md" onClick={() => navigate('/login', { state: { role: 'admin' } })}>Open Admin Panel</button>
        </div>
      </section>
    </main>
    <footer id="stack" className="border-t border-slate-200 dark:border-slate-800">
      <div className="mx-auto flex max-w-7xl flex-wrap justify-between gap-4 px-5 py-7 text-sm sm:px-8">
        <p className="text-slate-600 dark:text-slate-300">React · TypeScript · FastAPI · PostgreSQL · Socket.IO · TensorFlow.js</p>
        <Link to="/architecture" className="font-semibold hover:underline">How it works →</Link>
      </div>
    </footer>
  </div>;
}
