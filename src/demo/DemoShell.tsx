import { useEffect, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowRight, GraduationCap, LayoutDashboard } from 'lucide-react';
import { ThemeToggle } from '../components/shared/ThemeToggle';
import { DemoSession } from '../context/AuthContext';
import { admin, demo, resetDemo, saveDemo } from './data';
import './demo.css';

function ChooseRole() {
  return (
    <main className="min-h-screen bg-gradient-to-b from-blue-50 to-white px-5 dark:from-slate-900 dark:to-slate-950 dark:text-white">
      <div className="mx-auto flex h-20 max-w-5xl items-center justify-between">
        <a className="font-sora text-xl font-bold" href="/">Exam<span className="text-blue-600">AI</span></a>
        <ThemeToggle />
      </div>
      <div className="mx-auto max-w-3xl pb-10 pt-6 sm:pt-24">
        <p className="text-center text-xs font-bold uppercase tracking-widest text-blue-700 dark:text-blue-400">Interactive demo</p>
        <h1 className="my-4 text-center font-sora text-3xl font-extrabold sm:text-4xl">Explore both sides of an exam</h1>
        <p className="mx-auto max-w-xl text-center text-slate-600 dark:text-slate-300">
          Try a three-question quiz, then switch to Admin to see your score alongside the class. No sign-in, camera or microphone required.
        </p>
        <div className="my-8 grid gap-4 sm:grid-cols-2">
          {[
            { title: 'Student', path: '/student', Icon: GraduationCap, text: 'Take a timed quiz, review each answer and download a sample certificate.' },
            { title: 'Admin', path: '/admin', Icon: LayoutDashboard, text: 'Build an exam, investigate a simulated proctoring alert and compare results.' },
          ].map(({ title, path, Icon, text }) => (
            <Link key={path} to={path} className="card group flex flex-col gap-4 p-6 transition hover:border-blue-500 hover:shadow-lg focus-visible:ring-2">
              <span className="flex items-center gap-3 font-sora text-xl font-bold">
                <span className="rounded-xl bg-blue-100 p-3 text-blue-700"><Icon size={22} /></span>{title}
              </span>
              <span className="grow text-sm leading-6 text-slate-600 dark:text-slate-300">{text}</span>
              <span className="flex items-center gap-2 font-semibold text-blue-700 dark:text-blue-400">Try as {title} <ArrowRight size={16} /></span>
            </Link>
          ))}
        </div>
        <Link to="/admin/proctor?examId=quick&play=1" className="mx-auto mb-5 flex w-fit items-center gap-2 text-sm font-bold text-blue-700 hover:underline dark:text-blue-400">
          Watch a proctoring simulation <ArrowRight size={16}/>
        </Link>
        <p className="text-center text-sm text-slate-500 dark:text-slate-400">Sample data stays in this tab. Switch roles anytime or reset to start over.</p>
        <a href="/" className="mt-5 block text-center text-sm font-semibold hover:underline">Back to ExamAI</a>
      </div>
    </main>
  );
}

export default function DemoShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useEffect(() => { saveDemo(); window.scrollTo(0, 0); }, [pathname]);
  if (pathname === '/' || pathname === '/login' || pathname === '/student/smart') return <ChooseRole />;

  const staff = pathname.startsWith('/admin');
  const result = pathname.startsWith('/result/') && demo.attempts.find(a => a.id === pathname.split('/')[2]);
  const target = result ? '/admin/results?examId=' + result.examId : staff ? '/student' : '/admin';
  return (
    <div className="demo-shell">
      <nav aria-label="Demo controls" className="sticky top-0 z-40 flex h-11 items-center gap-3 bg-slate-900 px-3 text-xs font-semibold text-white sm:gap-5 sm:px-6 sm:text-sm">
        <Link to="/" className="mr-auto hover:underline">Demo<span className="hidden sm:inline font-normal text-slate-300"> · Sample data in this tab</span></Link>
        <Link className="rounded-lg bg-blue-600 px-3 py-1.5 hover:bg-blue-500" to={target}>
          {result ? 'View in Admin Results' : staff ? 'Switch to Student' : 'Switch to Admin'}
        </Link>
        <button onClick={() => { resetDemo(); navigate('/'); }} className="hover:underline">Reset</button>
        <a href="/" className="hover:underline">Exit</a>
      </nav>
      <DemoSession user={staff ? admin : demo.students[0]}>{children}</DemoSession>
    </div>
  );
}
