import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';

export function ServerNotice() {
  const [waiting, setWaiting] = useState(false);
  useEffect(() => {
    function update(event: Event) { setWaiting((event as CustomEvent<boolean>).detail); }
    window.addEventListener('examai:waking', update);
    return () => window.removeEventListener('examai:waking', update);
  }, []);
  if (!waiting) return null;
  return (
    <div role="status" className="pointer-events-none fixed inset-x-3 top-3 z-[100] mx-auto flex max-w-md items-center gap-3 rounded-xl bg-blue-700 px-4 py-3 text-sm text-white shadow-lg">
      <Loader2 size={20} className="shrink-0 motion-safe:animate-spin" />
      <div><strong>Connecting to ExamAI…</strong><p className="text-xs text-blue-100">The server may take a minute to wake up. Keep this tab open.</p></div>
    </div>
  );
}

export function LoadingScreen({ message = 'Loading ExamAI…' }: { message?: string }) {
  return (
    <div role="status" className="fixed inset-0 z-50 overflow-hidden bg-slate-50 dark:bg-slate-950">
      <div className="flex h-16 items-center justify-center gap-3 border-b border-slate-200 bg-white text-sm font-semibold dark:border-slate-800 dark:bg-slate-900">
        <span className="grid h-8 w-8 place-items-center rounded-xl bg-brand-600 font-sora font-bold text-white">E</span>
        {message}
      </div>
      <div aria-hidden="true" className="mx-auto max-w-6xl space-y-6 p-5 motion-safe:animate-pulse">
        <div className="h-8 w-2/5 rounded-lg bg-slate-200 dark:bg-slate-800" />
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {[0,1,2,3].map(i => <div key={i} className="h-28 rounded-2xl bg-slate-200 dark:bg-slate-800" />)}
        </div>
        <div className="h-64 rounded-2xl bg-slate-200 dark:bg-slate-800" />
      </div>
    </div>
  );
}
