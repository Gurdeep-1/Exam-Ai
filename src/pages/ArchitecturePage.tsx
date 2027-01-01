import { useState } from 'react';
import { ArrowRight, ChevronDown, Database, Laptop, Server, Radio } from 'lucide-react';
import { PublicHeader } from './HomePage';

const flows = [
  { name: 'Save an answer', path: 'PATCH /api/attempts/{id}/answer', steps: [
    [Laptop, 'React', 'The student selects an option. The browser queues the edit and keeps pending answers in tab storage when available.'],
    [Server, 'FastAPI', 'The API checks the signed-in student, the attempt and the exam deadline before accepting the edit.'],
    [Database, 'PostgreSQL', 'A row lock serializes changes to the same attempt. The browser clears the pending edit after the API confirms the save.'],
  ], note: 'During a disconnect, keep the tab open. Unsaved edits retry while the timer continues.' },
  { name: 'Review a flag', path: 'Socket.IO · proctor:flag', steps: [
    [Laptop, 'Student browser', 'When enabled, TensorFlow.js and BlazeFace check faces locally. The browser also checks tab focus and microphone levels according to exam settings.'],
    [Radio, 'Socket.IO', 'The student sends a flag for the active attempt. The server records the event and relays it to the exam’s proctor room.'],
    [Laptop, 'Admin dashboard', 'A proctor can inspect the event log, resolve a flag, warn the student or end an attempt with a reason.'],
  ], note: 'A flag is a signal for review. Camera previews require separate student consent. Room presence lives in one server process.' },
  { name: 'Grade an exam', path: 'POST /api/attempts/{id}/submit', steps: [
    [Laptop, 'React', 'The browser waits for queued answer saves before submitting the attempt.'],
    [Server, 'FastAPI', 'The server uses the stored answers and exam key to calculate weighted marks, percentage and pass status.'],
    [Database, 'PostgreSQL', 'The saved result powers the student’s answer review and the administrator’s class rankings and question analysis.'],
  ], note: 'Repeating a completed submission returns the stored grade. Disqualified attempts are excluded from rankings.' },
] as const;

export default function ArchitecturePage() {
  const [selected, setSelected] = useState(0);
  const flow = flows[selected];
  return <div className="min-h-screen bg-slate-50 dark:bg-slate-950">
    <PublicHeader />
    <main className="mx-auto max-w-6xl px-5 py-10 sm:px-8 sm:py-16">
      <p className="mb-3 text-xs font-bold uppercase tracking-widest text-blue-700 dark:text-blue-400">System architecture</p>
      <h1 className="text-3xl font-extrabold sm:text-5xl">How ExamAI works</h1>
      <p className="mt-4 max-w-2xl text-slate-600 dark:text-slate-300">Choose an action to trace it through the signed-in application. The public demo runs separately with sample data in your browser.</p>
      <div className="my-7 flex flex-wrap gap-2" role="group" aria-label="Workflow">
        {flows.map(({name},i) => <button key={name} aria-pressed={selected === i} onClick={() => setSelected(i)}
          className={selected === i ? 'btn-primary btn-md' : 'btn-secondary btn-md'}>{name}</button>)}
      </div>
      <section aria-live="polite" className="rounded-3xl bg-[#102659] p-5 text-white sm:p-8">
        <h2 className="mb-6 break-words font-mono text-sm text-blue-200">{flow.path}</h2>
        <ol className="grid gap-10 md:grid-cols-3">
          {flow.steps.map(([Icon,title,description], i) => <li key={title} className="relative rounded-2xl bg-white p-5 text-slate-900">
            <div className="flex items-center justify-between text-blue-600"><Icon/><span className="font-mono text-xs">0{i+1}</span></div>
            <h3 className="mb-2 mt-5 text-lg">{title}</h3>
            <p className="text-sm leading-6 text-slate-600">{description}</p>
            {i < 2 && <><ArrowRight aria-hidden className="absolute -right-8 top-1/2 hidden -translate-y-1/2 text-blue-200 md:block"/><ChevronDown aria-hidden className="absolute -bottom-8 left-1/2 -translate-x-1/2 text-blue-200 md:hidden"/></>}
          </li>)}
        </ol>
        <p className="mt-6 text-sm leading-6 text-blue-100">{flow.note}</p>
      </section>
      <div className="mt-7 flex flex-wrap gap-3">
        <a href="/demo" className="btn-primary btn-md">Try live demo <ArrowRight size={16}/></a>
        <a href="https://github.com/Gurdeep-1/Exam-Ai/tree/main/backend" className="btn-secondary btn-md">View backend code</a>
      </div>
    </main>
  </div>;
}
