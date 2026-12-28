import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle, Send, Ban } from 'lucide-react';
import { Badge } from '../../components/shared/Badge';
import { Button } from '../../components/shared/Button';
import { Modal } from '../../components/shared/Modal';
import { useToast } from '../../components/shared/Toast';
import { useProctor } from '../../hooks/useProctor';
import { examService } from '../../services/examService';
import { proctorService, type ProctorFlagItem } from '../../services/proctorService';
import type { ExamSummary, ProctorStatus } from '../../types';

type StudentStatus = 'ok' | 'warn' | 'flag';

function overallStatus(s: ProctorStatus): StudentStatus {
  if (s.faceDetected === 'flag' || s.tabFocus === 'flag' || s.flagCount >= 3) return 'flag';
  if (s.faceDetected === 'warn' || s.eyeContact !== 'ok' || s.audioNormal !== 'ok' || s.tabFocus === 'warn' || s.flagCount > 0) return 'warn';
  return 'ok';
}

const statusBorder = { ok: 'border-gray-200 dark:border-surface-dark-4', warn: 'border-amber-300', flag: 'border-red-400' };
const checkColor   = { ok: 'text-green-600', warn: 'text-amber-600', flag: 'text-red-600' };

export function ProctorPage() {
  const [searchParams] = useSearchParams();
  const { success, error } = useToast();
  const [exams, setExams] = useState<ExamSummary[]>([]);
  const [selectedExamId, setSelectedExamId] = useState<string>(searchParams.get('examId') || '');
  const [persistedFlags, setPersistedFlags] = useState<ProctorFlagItem[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'flagged'>('all');
  const [warnMessage, setWarnMessage] = useState('Please keep your face centered and remain on the exam tab.');

  useEffect(() => {
    examService.getExams({ limit: 50 }).then(page => {
      setExams(page.data);
      if (!selectedExamId && page.data.length > 0) {
        const live = page.data.find(e => e.status === 'live') || page.data[0];
        setSelectedExamId(live.id);
      }
    }).catch(() => {});
  }, [selectedExamId]);

  const { sessions, recentFlags, totalActive, totalFlagged } = useProctor(selectedExamId || '');

  useEffect(() => {
    if (!selectedExamId) return;
    proctorService.getFlags(selectedExamId).then(setPersistedFlags).catch(() => setPersistedFlags([]));
  }, [selectedExamId, recentFlags.length]);

  const sessionList = useMemo(() => Array.from(sessions.values()), [sessions]);
  const visible = filter === 'flagged'
    ? sessionList.filter(s => overallStatus(s.status) !== 'ok')
    : sessionList;

  const selectedSession = selectedStudentId ? sessions.get(selectedStudentId) ?? null : null;

  const handleWarn = async (studentId: string) => {
    if (!selectedExamId) return;
    try {
      await proctorService.warnStudent(studentId, selectedExamId, warnMessage);
      success('Warning sent to student');
      setSelectedStudentId(null);
    } catch (err) {
      error((err as { message?: string } | null)?.message || 'Failed to send warning');
    }
  };

  const handleTerminate = async (studentId: string) => {
    if (!selectedExamId) return;
    const reason = 'Exam terminated by proctor due to integrity violations.';
    try {
      await proctorService.terminateStudent(studentId, selectedExamId, reason);
      success('Student exam terminated');
      setSelectedStudentId(null);
    } catch (err) {
      error((err as { message?: string } | null)?.message || 'Failed to terminate exam');
    }
  };

  const handleResolveFlag = async (flagId: string) => {
    try {
      await proctorService.resolveFlag(flagId);
      setPersistedFlags(prev => prev.map(f => f.id === flagId ? { ...f, resolved: true } : f));
      success('Flag marked resolved');
    } catch { /* ignore */ }
  };

  const combinedLog = recentFlags.length > 0 ? recentFlags : persistedFlags;

  return (
    <div className="space-y-4 page-enter">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-sora font-extrabold text-gray-900 dark:text-white">Live Proctoring</h1>
          <div className="flex items-center gap-3 mt-0.5">
            <span className="flex items-center gap-1.5 text-sm text-gray-500"><span className="live-dot" />{totalActive} students active</span>
            <span className="text-gray-300">·</span>
            <span className="text-sm text-red-500 font-medium">{totalFlagged} flagged</span>
          </div>
        </div>
        <div className="flex gap-2 flex-wrap items-center">
          <select value={selectedExamId} onChange={e => setSelectedExamId(e.target.value)} className="input text-sm py-1.5 w-52">
            {exams.map(e => <option key={e.id} value={e.id}>{e.title} ({e.status})</option>)}
          </select>
          <Button variant={filter === 'all' ? 'primary' : 'secondary'} size="sm" onClick={() => setFilter('all')}>All Students</Button>
          <Button variant={filter === 'flagged' ? 'primary' : 'secondary'} size="sm" onClick={() => setFilter('flagged')}>Flagged Only</Button>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-4 gap-4">
        <div className="xl:col-span-3">
          {visible.length === 0 ? (
            <div className="card p-12 text-center text-sm text-gray-400">
              No active student sessions for this exam right now. When a student joins the exam, their live proctoring card will appear here in real time.
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
              {visible.map(s => {
                const st = overallStatus(s.status);
                const initials = s.name.split(' ').map(p => p[0]).join('').slice(0, 2).toUpperCase();
                return (
                  <div key={s.studentId} onClick={() => setSelectedStudentId(s.studentId)}
                    className={`card cursor-pointer overflow-hidden border-2 transition-all hover:shadow-panel ${statusBorder[st]}`}>
                    <div className="aspect-video bg-gradient-to-br from-gray-900 to-gray-800 flex items-center justify-center relative">
                      <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-brand-500 to-indigo-500 text-white font-bold text-lg flex items-center justify-center">
                        {initials}
                      </div>
                      {st !== 'ok' && (
                        <div className={`absolute inset-0 flex items-center justify-center text-xs font-bold text-white gap-1.5 px-2 text-center ${st === 'flag' ? 'bg-red-600/45' : 'bg-amber-500/35'}`}>
                          <AlertTriangle size={14} /> {s.flags[s.flags.length - 1]?.description || `${s.status.flagCount} flags`}
                        </div>
                      )}
                      <span className="absolute bottom-2 right-2 text-[10px] font-bold px-2 py-0.5 rounded bg-black/60 text-white">
                        {s.status.integrityScore}% Integrity
                      </span>
                    </div>
                    <div className="flex items-center justify-between px-3 py-2 bg-white dark:bg-surface-dark">
                      <span className="text-xs font-semibold text-gray-800 dark:text-white truncate">{s.name}</span>
                      <Badge variant={st === 'ok' ? 'live' : st === 'flag' ? 'flag' : 'amber'}>
                        {st === 'ok' ? '✓ OK' : st === 'flag' ? '⚠ Flag' : '! Warn'}
                      </Badge>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-col gap-3">
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 dark:border-surface-dark-4">
              <span className="text-sm font-bold text-gray-900 dark:text-white">AI Log</span>
              <span className="flex items-center gap-1 text-xs text-green-600 font-semibold"><span className="live-dot" />Live</span>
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
                        {l.timestamp ? new Date(l.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}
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
              ['Face Detection', 'Active', 'ok'],
              ['Eye Tracking', 'Active', 'ok'],
              ['Tab Monitor', 'Active', 'ok'],
              ['Audio Analysis', 'Active', 'ok'],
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
          <Button variant="secondary" icon={<Send size={13} />} onClick={() => handleWarn(selectedSession.studentId)}>Send Warning</Button>
          <Button variant="danger" icon={<Ban size={13} />} onClick={() => handleTerminate(selectedSession.studentId)}>Terminate</Button>
        </>}
      >
        {selectedSession && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="aspect-video bg-gradient-to-br from-gray-900 to-gray-800 rounded-xl flex items-center justify-center relative overflow-hidden">
                <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-brand-500 to-indigo-500 text-white font-bold text-xl flex items-center justify-center">
                  {selectedSession.name.split(' ').map(p => p[0]).join('').slice(0, 2)}
                </div>
                <div className="absolute top-2 left-2 flex items-center gap-1 bg-red-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-md"><span className="live-dot scale-75" />LIVE</div>
              </div>
              <div className="space-y-2">
                <p className="text-xs font-bold uppercase tracking-wide text-gray-400 mb-1">AI Status</p>
                {[
                  ['Face', selectedSession.status.faceDetected],
                  ['Eyes', selectedSession.status.eyeContact],
                  ['Audio', selectedSession.status.audioNormal],
                  ['Tab', selectedSession.status.tabFocus],
                ].map(([label, val]) => (
                  <div key={label} className="flex justify-between items-center bg-gray-50 dark:bg-surface-dark-3 rounded-lg px-3 py-2 text-sm">
                    <span className="text-gray-600 dark:text-gray-400">{label}</span>
                    <span className={`font-semibold uppercase text-xs ${checkColor[val as StudentStatus]}`}>{val}</span>
                  </div>
                ))}
              </div>
            </div>
            <div>
              <label className="label">Warning Message</label>
              <input className="input text-sm" value={warnMessage} onChange={e => setWarnMessage(e.target.value)} />
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
