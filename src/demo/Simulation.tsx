import { useEffect, useState } from 'react';
import { Pause, Play, SkipForward } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { demo, saveDemo } from './data';

const scenes = [
  { index: 2, type: 'no_face', description: 'Face missing from frame', severity: 'medium' },
  { index: 1, type: 'audio_spike', description: 'Sudden background noise', severity: 'low' },
  { index: 1, type: 'multiple_faces', description: 'Second face detected', severity: 'high' },
] as const;

function remaining() {
  return scenes.flatMap(scene => {
    const student = demo.students[scene.index];
    const attempt = demo.attempts.find(a => a.examId === 'quick' && a.studentId === student.id && a.status === 'in_progress');
    const id = 'simulation-' + scene.type;
    if (!attempt || attempt.flags.some(f => f.id === id)) return [];
    return [{ scene, student, attempt, id }];
  });
}

export default function Simulation() {
  const [params] = useSearchParams();
  const [playing, setPlaying] = useState(params.get('play') === '1' && !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [message, setMessage] = useState('Review the sample alerts in the log or open a student card.');
  const left = remaining().length;
  function advance() {
    const next = remaining()[0];
    if (!next) { setPlaying(false); return; }
    const { scene, student, attempt, id } = next;
    const { type, severity, description } = scene;
    attempt.flags.push({ id, examId: 'quick', attemptId: attempt.id, studentId: student.id,
      type, severity, description, timestamp: new Date(), resolved: false });
    saveDemo();
    setMessage(student.name + ' · ' + description);
    window.dispatchEvent(new Event('examai:demo-sessions'));
  }
  useEffect(() => {
    if (!playing || !left) return;
    const timer = window.setTimeout(advance, 4500);
    return () => window.clearTimeout(timer);
  }, [playing, left]);

  return <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-blue-950 p-4 text-white">
    <div>
      <p className="mb-1 text-xs font-bold uppercase tracking-widest text-blue-200">{left ? 'Alert simulation' : 'Simulation complete · Reset demo to repeat'}</p>
      <p key={message} aria-live="polite" className="text-sm motion-safe:animate-fade-up">{message}</p>
    </div>
    {left > 0 && <div className="flex gap-2">
      <button className="btn-primary btn-sm" onClick={() => setPlaying(!playing)}>
        {playing ? <><Pause size={14}/> Pause</> : <><Play size={14}/> Play alerts</>}
      </button>
      <button className="btn btn-sm bg-white/15 hover:bg-white/25" onClick={advance}><SkipForward size={14}/> Next alert</button>
    </div>}
  </section>;
}
