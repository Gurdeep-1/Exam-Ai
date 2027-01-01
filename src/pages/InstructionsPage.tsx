import { isDemo } from '../demo/mode';
import { useState, useEffect, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CheckCircle, Loader2, ShieldCheck, AlertCircle, Clock, FileText, Star, type LucideIcon } from 'lucide-react';
import { trackUsable } from '../utils/mediaChecks';
import { useAuth } from '../context/AuthContext';
import { Button } from '../components/shared/Button';
import { useToast } from '../components/shared/Toast';
import { attemptService } from '../services/attemptService';
import { examService } from '../services/examService';
import type { Exam, Question } from '../types';

type StudentExam = Omit<Exam, 'questions'> & { questions: Omit<Question, 'options'>[] };

type CheckState = 'checking' | 'ok' | 'error';

interface Check { label: string; state: CheckState; }

const RULES = [
  { allow: true,  parts: ['Allow the devices listed in the system check for this exam.'], devices: true },
  { allow: true,  parts: ['You must remain visible on ', 'camera', ' throughout the exam.'] },
  { allow: false, parts: ['Do not switch ', 'tab', 's or open other applications during the exam.'] },
  { allow: false, parts: ['No other person should be visible in your ', 'camera', ' frame.'] },
  { allow: false, parts: ['Copy', ', ', 'paste', ', and ', 'right-click', ' are disabled during the exam.'] },
  { allow: true,  parts: ['Questions are auto-graded immediately according to each question’s marks.'] },
  { allow: true,  parts: ['You can navigate between questions using the navigator panel.'] },
  { allow: true,  parts: ['Results will be shown immediately after submission.'] },
];

const HIGHLIGHT_TERMS = new Set(['camera', 'microphone', 'tab', 'Copy', 'paste', 'right-click']);

export function InstructionsPage() {
  const { user }    = useAuth();
  const navigate    = useNavigate();
  const toast       = useToast();
  const [searchParams] = useSearchParams();
  const examId      = searchParams.get('examId');

  const [exam,      setExam]      = useState<StudentExam | null>(null);
  const [examError, setExamError] = useState<string | null>(null);
  const [starting,  setStarting]  = useState(false);
  const [agreed,    setAgreed]    = useState(false);
  const [hasStream, setHasStream] = useState(false);
  const [checks,    setChecks]    = useState<Check[]>([
    { label: 'Camera', state: 'checking' },
    { label: 'Microphone', state: 'checking' },
    { label: 'Face detected', state: 'checking' },
    { label: 'Connection', state: 'checking' },
  ]);

  useEffect(() => {
    if (!examId) {
      setExamError('No exam was selected. Return to your dashboard and choose an exam.');
      return;
    }
    examService.getExamForStudent(examId)
      .then(setExam)
      .catch((err: { message?: string } | null) => setExamError(err?.message || 'Could not load this exam.'));
  }, [examId]);

  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (!exam) return;
    const policy = exam.proctorSettings;
    const needVideo = policy.faceDetection || policy.eyeTracking;
    setChecks([
      ...(needVideo ? ['Camera', 'Face detected'] : []),
      ...(policy.audioMonitoring ? ['Microphone'] : []),
      'Connection',
    ].map(label => ({ label, state: label === 'Connection' ? 'ok' : 'checking' })));
    if (isDemo || (!needVideo && !policy.audioMonitoring)) return;
    let stream: MediaStream | null = null;
    let isActive = true;
    let disposeModel: (() => void) | undefined;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    function setCheck(label: string, state: CheckState) {
      if (!isActive) return;
      setChecks(prev => prev.some(c => c.label === label && c.state !== state)
        ? prev.map(c => c.label === label ? { ...c, state } : c)
        : prev);
    }

    async function initCheck() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: needVideo, audio: policy.audioMonitoring });
        if (!isActive) {
          stream.getTracks().forEach(t => t.stop());
          return;
        }

        if (videoRef.current && needVideo) videoRef.current.srcObject = stream;
        const camera = stream.getVideoTracks()[0];
        const microphone = stream.getAudioTracks()[0];
        const refresh = () => {
          if (!isActive) return;
          if (needVideo) {
            const available = trackUsable(camera);
            setHasStream(available);
            setCheck('Camera', available ? 'ok' : 'error');
            if (!available) setCheck('Face detected', 'checking');
          }
          if (policy.audioMonitoring) setCheck('Microphone', trackUsable(microphone) ? 'ok' : 'error');
        };
        for (const track of stream.getTracks()) {
          for (const event of ['mute', 'unmute', 'ended']) track.addEventListener(event, refresh);
        }
        refresh();

        if (!needVideo) return;
        const { loadFaceModel } = await import('../utils/faceModel');
        if (!isActive) return;
        const model = await loadFaceModel();
        if (!isActive) { model.dispose(); return; }
        disposeModel = () => model.dispose();

        const checkFace = async () => {
          if (!isActive || !videoRef.current) return;
          try {
            if (trackUsable(camera) && videoRef.current.readyState >= 2) {
              const faces = await model.estimateFaces(videoRef.current, false);
              if (!isActive) return;
              const valid = trackUsable(camera) && faces.length > 0 && faces.length <= policy.allowedFaces;
              setCheck('Face detected', valid ? 'ok' : 'checking');
            } else {
              setCheck('Face detected', 'checking');
            }
          } catch {
            setCheck('Face detected', 'error');
          }
          if (isActive) timerId = setTimeout(checkFace, 750);
        };
        await checkFace();
      } catch {
        if (!isActive) return;
        setChecks(prev => prev.map(c => c.state === 'checking' ? { ...c, state: 'error' } : c));
      }
    }

    initCheck();

    return () => {
      isActive = false;
      disposeModel?.();
      if (timerId) clearTimeout(timerId);
      stream?.getTracks().forEach(t => t.stop());
    };
  }, [exam]);

  const visibleRules = RULES.filter(rule => {
    if (isDemo && rule.devices) return false;
    const text = rule.parts;
    if (text.includes('camera')) return exam?.proctorSettings.faceDetection || exam?.proctorSettings.eyeTracking;
    if (text.includes('tab')) return exam?.proctorSettings.tabSwitchDetection;
    if (text.includes('Copy')) return exam?.proctorSettings.copyPasteBlocking;
    return true;
  });
  const allOk = checks.every(c => c.state === 'ok');

  const examHighlights: [string, LucideIcon][] = [
    [`${exam?.questions.length ?? '—'} Questions`, FileText],
    [`${exam?.duration ?? '—'} Minutes`, Clock],
    [exam ? `${exam.passingMarks}% to Pass` : '— to Pass', Star],
  ];

  return (
    <div className="min-h-screen bg-surface-2 dark:bg-surface-dark-2 font-sans py-10 px-4">
      <div className="max-w-2xl mx-auto mb-6 flex items-center justify-between">
        <button onClick={() => navigate('/student')} className="flex items-center gap-2 text-gray-500 hover:text-brand-600 transition-colors text-sm font-medium">
          ← Back
        </button>
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-brand-600 to-indigo-500 flex items-center justify-center">
            <span className="text-white font-sora font-black text-xs">E</span>
          </div>
          <span className="font-sora font-semibold text-gray-900 dark:text-white">Exam<strong className="text-brand-600">AI</strong></span>
        </div>
      </div>

      <div className="max-w-2xl mx-auto space-y-4 page-enter">
        <div className="card p-6 bg-gradient-to-br from-brand-50 to-indigo-50 dark:from-brand-900/20 dark:to-indigo-900/20 border-brand-100 dark:border-brand-800">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-xl bg-brand-600 flex items-center justify-center flex-shrink-0">
              <FileText size={22} className="text-white" />
            </div>
            <div className="flex-1">
              <h1 className="font-sora text-xl font-extrabold text-gray-900 dark:text-white">{exam?.title ?? (examError ? 'Exam unavailable' : 'Loading exam…')}</h1>
              <p className="text-sm text-gray-500 mt-0.5">
                {exam ? `${exam.grade} · ${new Date(exam.scheduledAt).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })}` : '—'}
              </p>
            </div>
          </div>
          <div className="flex gap-3 mt-4 flex-wrap">
            {examHighlights.map(([label, Icon]) => (
              <span key={label} className="flex items-center gap-1.5 px-3 py-1.5 bg-white dark:bg-surface-dark/60 rounded-xl text-xs font-semibold text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-surface-dark-4">
                <Icon size={12} className="text-brand-600" /> {label}
              </span>
            ))}
          </div>
        </div>

        <div className="card p-6">
          <h2 className="font-sora font-bold text-gray-900 dark:text-white mb-4">Instructions — Read carefully</h2>
          <ul className="space-y-3">
            {exam?.proctorSettings.screenshotBlock && <li className="text-sm text-gray-600 dark:text-gray-400">Printing and supported capture shortcuts are restricted. Do not take screenshots.</li>}
            {(exam?.proctorSettings.faceDetection || exam?.proctorSettings.eyeTracking) &&
              <li className="text-sm text-gray-600 dark:text-gray-400">Camera checks run locally. Sharing a live camera preview with exam proctors is optional and starts only when you choose Share camera. You can stop at any time.</li>}
            {visibleRules.map((r, i) => (
              <li key={i} className="flex items-start gap-3 text-sm text-gray-600 dark:text-gray-400">
                {r.allow
                  ? <CheckCircle size={15} className="text-green-500 flex-shrink-0 mt-0.5" />
                  : <AlertCircle size={15} className="text-red-500 flex-shrink-0 mt-0.5" />}
                <span>
                  {r.parts.map((part, idx) =>
                    HIGHLIGHT_TERMS.has(part) ? <strong key={idx}>{part}</strong> : <span key={idx}>{part}</span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {isDemo ? <p className="card p-5 text-sm">This demo runs in your browser. Camera, microphone and fullscreen checks are off.</p> :
        <div className="card p-6">
          <h2 className="font-sora font-bold text-gray-900 dark:text-white mb-4">System Check</h2>
          <div className="grid grid-cols-2 gap-3">
            <div className="aspect-[4/3] bg-gradient-to-br from-gray-900 to-gray-800 rounded-xl flex items-center justify-center relative overflow-hidden">
              <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
              {!hasStream && (
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-brand-500 to-indigo-500 text-white font-bold text-xl flex items-center justify-center">
                    {user?.name?.[0] ?? 'A'}
                  </div>
                </div>
              )}
              {hasStream && <div className="absolute top-2 left-2 flex items-center gap-1 bg-red-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-md">
                <span className="w-1.5 h-1.5 bg-white rounded-full animate-pulse-dot" /> LIVE
              </div>}
            </div>

            <div className="flex flex-col justify-center gap-2.5">
              {checks.map(c => (
                <div key={c.label} className="flex items-center gap-2.5 text-sm">
                  {c.state === 'checking'
                    ? <Loader2 size={15} className="text-gray-400 animate-spin" />
                    : c.state === 'ok'
                    ? <CheckCircle size={15} className="text-green-500" />
                    : <AlertCircle size={15} className="text-red-500" />}
                  <span className="text-gray-600 dark:text-gray-400">{c.label}</span>
                  <span className={`ml-auto text-xs font-semibold ${c.state === 'ok' ? 'text-green-600' : c.state === 'checking' ? 'text-gray-400' : 'text-red-500'}`}>
                    {c.state === 'checking' ? '…' : c.state === 'ok' ? 'Ready' : 'Failed'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>}

        <div className="card p-5">
          <label className="flex items-start gap-3 cursor-pointer">
            <input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)}
              className="mt-0.5 w-4 h-4 accent-brand-600 cursor-pointer flex-shrink-0" />
            <span className="text-sm text-gray-600 dark:text-gray-400">
              {isDemo ? 'I’m ready to try this sample exam.' : 'I have read and agree to the exam instructions and conduct rules. I understand that any violation will be recorded.'}
            </span>
          </label>
        </div>

        {examError && (
          <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600 dark:border-red-800 dark:bg-red-900/20 dark:text-red-400">
            {examError}
          </div>
        )}

        <div className="flex gap-3 justify-end">
          <Button variant="secondary" onClick={() => navigate('/student')}>Cancel</Button>
          <Button
            disabled={!agreed || !allOk || !exam || starting}
            onClick={async () => {
              if (!agreed || !allOk || !exam || !examId) return;
              setStarting(true);
              try {
                const attempt = await attemptService.startAttempt(examId);
                if (!isDemo) document.documentElement.requestFullscreen?.().catch(() => {});
                navigate(`/exam/${examId}?attemptId=${attempt.id}`);
              } catch (err) {
                const message = (err as { message?: string } | null)?.message || 'Could not start the exam. Please try again.';
                toast.error(message);
              } finally {
                setStarting(false);
              }
            }}
            icon={<ShieldCheck size={14} />}
          >
            {starting ? 'Starting…' : 'Start Exam'}
          </Button>
        </div>
      </div>
    </div>
  );
}
