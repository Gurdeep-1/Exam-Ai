import { isDemo } from '../../demo/mode';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle, Send, Ban } from 'lucide-react';
import { Badge } from '../../components/shared/Badge';
import { Button } from '../../components/shared/Button';
import { Modal } from '../../components/shared/Modal';
import { useToast } from '../../components/shared/Toast';
import { useCameraPreview } from '../../hooks/useCameraPreview';
import { useProctor } from '../../hooks/useProctor';
import { examService } from '../../services/examService';
import { proctorService, type ProctorFlagItem } from '../../services/proctorService';
import type { ExamSummary, ProctorStatus } from '../../types';

const Simulation = lazy(() => import('../../demo/Simulation'));

type StudentStatus = 'ok' | 'warn' | 'flag';

function overallStatus(s: ProctorStatus, threshold: number): StudentStatus {
  if (s.faceDetected === 'flag' || s.tabFocus === 'flag' || s.flagCount >= threshold) return 'flag';
  if ([s.faceDetected, s.eyeContact, s.audioNormal].includes('unavailable')) return 'warn';
  if (s.faceDetected === 'warn' || ['warn', 'flag'].includes(s.eyeContact) || ['warn', 'flag'].includes(s.audioNormal) || s.tabFocus === 'warn' || s.flagCount > 0) return 'warn';
  return 'ok';
}

const statusBorder = { ok: 'border-gray-200 dark:border-surface-dark-4', warn: 'border-amber-300', flag: 'border-red-400' };
const checkColor   = { off: 'text-gray-400', pending: 'text-gray-400', unavailable: 'text-amber-600', ok: 'text-green-600', warn: 'text-amber-600', flag: 'text-red-600' };

export function ProctorPage() {
  const [searchParams] = useSearchParams();
  const { success, error } = useToast();
  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string>(searchParams.get('examId') || '');
  const [persistedFlags, setPersistedFlags] = useState<ProctorFlagItem[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'flagged'>('all');
  const [confirming, setConfirming] = useState(false);
  const [reason, setReason] = useState('');
  const [terminating, setTerminating] = useState(false);
  const [warnMessage, setWarnMessage] = useState('Please keep your face centered and remain on the exam tab.');

  useEffect(() => {
    let active = true;
    examService.listAll().then(list => {
      if (!active) return;
      setExams(list);
      const initial = list.find(e => e.id === searchParams.get('examId')) ?? list.find(e => e.status === 'live') ?? list[0];
      setSelectedExamId(initial?.id ?? '');
    }).catch(() => { if (active) error('Unable to load exams'); });
    return () => { active = false; };
  }, [searchParams, error]);

  const { connected, sessions, recentFlags, totalActive, totalFlagged } = useProctor(selectedExamId || '');

  useEffect(() => {
    if (!selectedExamId) return;
    let active = true;
    const refresh = () => proctorService.getFlags(selectedExamId).then(flags => { if (active) setPersistedFlags(flags); }).catch(() => {});
    void refresh();
    if (isDemo) window.addEventListener('examai:demo-sessions', refresh);
    return () => {
      active = false;
      if (isDemo) window.removeEventListener('examai:demo-sessions', refresh);
    };
  }, [selectedExamId, connected]);

  useEffect(() => {
    setPersistedFlags([]);
    setSelectedStudentId(null);
  }, [selectedExamId]);

  const sessionList = useMemo(() => Array.from(sessions.values()).filter(s => s.isActive), [sessions]);
  const visible = filter === 'flagged'
    ? sessionList.filter(s => s.status.flagCount > 0 || s.flags.length > 0)
    : sessionList;

  const threshold = exams.find(e => e.id === selectedExamId)?.proctorSettings?.reviewAfterFlags ?? 3;
  const selectedSession = sessionList.find(s => s.studentId === selectedStudentId);

  const preview = useCameraPreview(selectedExamId, selectedSession?.studentId);

  const handleWarn = async (studentId: string) => {
    if (!selectedExamId) return;
    try {
      await proctorService.warnStudent(studentId, selectedExamId, warnMessage);
      success(isDemo ? 'Warning simulated. No message was sent.' : 'Warning sent to student');
      setSelectedStudentId(null);
    } catch (err) {
      error((err as { message?: string } | null)?.message || 'Failed to send warning');
    }
  };

  const handleTerminate = async (studentId: string) => {
    if (!selectedExamId) return;
    if (!reason.trim() || !confirming || terminating) return;
    setTerminating(true);
    try {
      await proctorService.terminateStudent(studentId, selectedExamId, reason);
      success('Student exam terminated');
      setSelectedStudentId(null);
    } catch (err) {
      error((err as { message?: string } | null)?.message || 'Failed to terminate exam');
    } finally { setTerminating(false); }
  };

  const handleResolveFlag = async (flagId: string) => {
    try {
      await proctorService.resolveFlag(flagId);
      const flag = combinedLog.find(f => f.id === flagId);
      if (flag) setPersistedFlags(prev => [...prev.filter(f => f.id !== flagId), { ...flag, resolved: true }]);
      success('Flag marked resolved');
    } catch { error('Could not resolve flag'); }
  };

  const flagsById = new Map(recentFlags.map(f => [f.id, f as ProctorFlagItem]));
  for (const flag of persistedFlags) flagsById.set(flag.id, flag);
  const combinedLog = [...flagsById.values()].sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

  return (
    <div className="space-y-4 page-enter">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-sora font-extrabold text-gray-900 dark:text-white">Live Proctoring</h1>
          {isDemo && <p className="text-sm text-gray-500">Simulated sessions and alerts. No live camera feeds or messages.</p>}
          <div className="flex items-center gap-3 mt-0.5">
            <span className="flex items-center gap-1.5 text-sm text-gray-500">{connected && <span className="live-dot" />}{totalActive} students active</span>
            <span className="text-gray-300">·</span>
            <span className="text-sm text-red-500 font-medium">{totalFlagged} flagged</span>
          </div>
        </div>
        <div className="flex min-w-0 max-sm:w-full gap-2 flex-wrap items-center">
          <select value={selectedExamId} onChange={e => setSelectedExamId(e.target.value)} className="input text-sm py-1.5 min-w-0 w-full sm:w-52">
            {exams.map(e => <option key={e.id} value={e.id}>{e.title} ({e.status})</option>)}
          </select>
          <Button variant={filter === 'all' ? 'primary' : 'secondary'} size="sm" onClick={() => setFilter('all')}>All Students</Button>
          <Button variant={filter === 'flagged' ? 'primary' : 'secondary'} size="sm" onClick={() => setFilter('flagged')}>Flagged Only</Button>
        </div>
      </div>

      {isDemo && selectedExamId === 'quick' && totalActive > 0 && (
        <Suspense fallback={null}><Simulation /></Suspense>
      )}
      <div className="grid grid-cols-1 xl:grid-cols-4 gap-4">
        <div className="xl:col-span-3">
          {visible.length === 0 ? (
            <div className="card p-12 text-center text-sm text-gray-400">
              No active student sessions for this exam right now. When a student joins the exam, their live proctoring card will appear here in real time.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {visible.map(s => {
                const st = overallStatus(s.status, threshold);
                const checks = [s.status.faceDetected, s.status.eyeContact, s.status.audioNormal];
                const pending = st === 'ok' && checks.includes('pending');
                const initials = s.name.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase();
                return (
                  <button key={s.studentId} onClick={() => { setConfirming(false); setReason(''); setSelectedStudentId(s.studentId); }}
                    className={`card cursor-pointer overflow-hidden border-2 transition-all hover:shadow-panel ${statusBorder[st]}`}>
                    <div className="aspect-video bg-gradient-to-br from-gray-900 to-gray-800 flex items-center justify-center relative">
                      <div className={st === 'ok' ? "w-14 h-14 rounded-2xl bg-gradient-to-br from-brand-500 to-indigo-500 text-white font-bold text-lg flex items-center justify-center" : "absolute top-2 left-3 text-xs font-bold text-white"}>
                        {initials}
                      </div>
                      {st !== 'ok' && (
                        <div key={s.flags.length} className={`absolute inset-0 flex items-center justify-center motion-safe:animate-fade-up text-xs font-bold text-white gap-1.5 px-2 text-center ${st === 'flag' ? 'bg-red-600/45' : 'bg-amber-500/35'}`}>
                          <AlertTriangle size={14} /> {s.flags[s.flags.length - 1]?.description || (checks.includes('unavailable') ? 'Monitoring unavailable' : `${s.status.flagCount} flags`)}
                        </div>
                      )}
                      <span className="absolute bottom-2 right-2 text-[10px] font-bold px-2 py-0.5 rounded bg-black/60 text-white">
                        {s.status.integrityScore}% Integrity
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-3 py-2 bg-white dark:bg-surface-dark">
                      <span className="text-xs font-semibold text-gray-800 dark:text-white truncate">{s.name}</span>
                      <Badge variant={pending ? 'amber' : st === 'ok' ? 'live' : st === 'flag' ? 'flag' : 'amber'}>
                        {pending ? 'Checking…' : st === 'ok' ? '✓ OK' : st === 'flag' ? '⚠ Flag' : '! Warn'}
                      </Badge>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-surface-dark-4">
              <span className="text-sm font-bold text-gray-900 dark:text-white">AI Log</span>
              {connected ? <span className="flex items-center gap-1 text-xs text-green-600 font-semibold"><span className="live-dot" />Live</span>
                : <span className="text-xs text-gray-500">{isDemo ? 'Simulation' : selectedExamId ? 'Connecting…' : 'Offline'}</span>}
            </div>
            <div className="divide-y divide-gray-100 dark:divide-surface-dark-4 max-h-80 overflow-y-auto">
              {combinedLog.length === 0 ? (
                <p className="px-4 py-6 text-center text-xs text-gray-400">No violations logged for this exam.</p>
              ) : combinedLog.map((l, i) => (
                <div key={l.id || i} className="flex items-start gap-2.5 px-4 py-3">
                  <div className={`w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0 mt-0.5 ${l.severity === 'high' ? 'bg-red-50 text-red-500' : 'bg-amber-50 text-amber-500'}`}>
                    <AlertTriangle size={11} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs text-gray-700 dark:text-gray-300 leading-relaxed">
                      <b>{l.studentName || l.studentId}</b> — {l.description || l.type}
                    </p>
                    <div className="flex items-center justify-between mt-1">
                      <span className="text-[10px] text-gray-400 font-mono">
                        {l.timestamp ? new Date(l.timestamp).toLocaleString() : ''}
                      </span>
                      {!l.resolved && l.id && (
                        <button onClick={() => handleResolveFlag(l.id)} className="text-[10px] font-semibold text-brand-600 hover:underline">
                          Resolve
                        </button>
                      )}
                      {l.resolved && <span className="text-[10px] text-green-600 flex items-center gap-0.5"><CheckCircle size={10} /> Resolved</span>}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card p-4 space-y-2">
            <p className="text-xs font-bold uppercase tracking-wide text-gray-400 mb-3">Session Summary</p>
            {[
              ['Active Students', String(totalActive), 'ok'],
              ['Flagged', String(totalFlagged), totalFlagged > 0 ? 'flag' : 'ok'],
            ].map(([label, val, s]) => (
              <div key={label} className="flex justify-between text-sm">
                <span className="text-gray-500 dark:text-gray-400">{label}</span>
                <span className={`font-semibold ${checkColor[s as StudentStatus]}`}>{val}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <Modal open={!!selectedSession} onClose={() => setSelectedStudentId(null)} size="md"
        title={selectedSession?.name}
        footer={selectedSession && <>
          <Button variant="secondary" onClick={() => setSelectedStudentId(null)}>Close</Button>
          {confirming ?
            <Button variant="danger" loading={terminating} disabled={!reason.trim()} onClick={() => handleTerminate(selectedSession.studentId)}>Confirm disqualification</Button>
            : <>
              <Button variant="secondary" icon={<Send size={13} />} onClick={() => handleWarn(selectedSession.studentId)}>Send Warning</Button>
              <Button variant="danger" icon={<Ban size={13} />} onClick={() => setConfirming(true)}>Terminate</Button>
            </>}
        </>}
      >
        {selectedSession && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="aspect-video bg-gradient-to-br from-gray-900 to-gray-800 rounded-xl flex items-center justify-center relative overflow-hidden">
                {preview ? <>
                  <img className="h-full w-full object-contain" src={preview} alt="Live camera preview" />
                  <span className="absolute top-2 left-2 rounded bg-red-600 px-2 py-1 text-[10px] font-bold text-white">LIVE</span>
                </> : <span className="p-3 text-center text-xs text-gray-300">No camera preview shared</span>}
              </div>
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wide text-gray-400 mb-1">AI Status</p>
                {[
                  ['Face', selectedSession.status.faceDetected],
                  ['Head direction', selectedSession.status.eyeContact],
                  ['Audio', selectedSession.status.audioNormal],
                  ['Tab', selectedSession.status.tabFocus],
                ].map(([label, val]) => (
                  <div key={label} className="flex flex-wrap gap-1 justify-between items-center bg-gray-50 dark:bg-surface-dark-3 rounded-lg px-3 py-2 text-sm">
                    <span className="text-gray-600 dark:text-gray-400">{label}</span>
                    <span className={`font-semibold uppercase text-xs ${checkColor[val as StudentStatus]}`}>{val}</span>
                  </div>
                ))}
              </div>
            </div>
            <section className="space-y-2 text-sm">
              <h3>Violation history · review threshold {threshold}</h3>
              {selectedSession.status.flagCount >= threshold && <Badge variant="flag">Review required</Badge>}
              <ul className="max-h-36 space-y-2 overflow-auto">
                {combinedLog.filter(f => f.studentId === selectedSession.studentId).map(f =>
                  <li className="break-words" key={f.id}>
                    <span className="text-xs text-slate-500 dark:text-slate-400">{new Date(f.timestamp).toLocaleString()} · {f.resolved ? 'Resolved' : 'Open'}</span>
                    <p>{f.description || f.type}</p>
                  </li>)}
              </ul>
            </section>
            {confirming ? <label className="block space-y-2 text-sm">
              <span>This ends the attempt without a grade. Review the history and enter the reason the student will receive.</span>
              <textarea aria-label="Disqualification reason" className="input" maxLength={500} value={reason} onChange={e => setReason(e.target.value)} />
            </label> : <div>
              <label className="label">Warning Message</label>
              <input className="input text-sm" value={warnMessage} onChange={e => setWarnMessage(e.target.value)} />
            </div>}
          </div>
        )}
      </Modal>
    </div>
  );
}
