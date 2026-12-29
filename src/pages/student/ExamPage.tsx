import { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { Clock, ChevronLeft, ChevronRight, Send, X, AlertTriangle, ShieldAlert, Video } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/shared/Button';
import { Modal } from '../../components/shared/Modal';
import { useExam } from '../../hooks/useExam';
import { attemptService } from '../../services/attemptService';
import type { User } from '../../types';

function idOf(item: unknown): string {
  const obj = item as { _id?: string; id?: string } | null | undefined;
  return obj?._id ?? obj?.id ?? '';
}

export function ExamPage() {
  const { examId } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { user } = useAuth();

  const search = new URLSearchParams(location.search);
  const initialAttemptId = search.get('attemptId') || null;
  const [attemptId, setAttemptId] = useState<string | null>(initialAttemptId);
  const [startError, setStartError] = useState<string | null>(null);
  const [showConfirm, setShowConfirm] = useState(false);
  const [alert, setAlert] = useState<string | null>(null);

  useEffect(() => {
    if (!examId || attemptId) return;
    (async () => {
      try {
        const attempt = await attemptService.startAttempt(examId);
        setAttemptId(String(attempt.id));
        navigate(`/exam/${examId}?attemptId=${attempt.id}`, { replace: true });
      } catch (err) {
        const msg = (err as { message?: string } | null)?.message || 'Unable to start exam.';
        setStartError(msg);
      }
    })();
  }, [examId, attemptId, navigate]);

  useEffect(() => {
    const handleAlert = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (detail) setAlert(detail);
    };
    const handleAutoSubmit = () => {
      if (attemptId) navigate(`/result/${attemptId}`, { replace: true });
      else navigate('/student', { replace: true });
    };
    const handleTerminated = (e: Event) => {
      const reason = (e as CustomEvent<string>).detail || 'Your exam was terminated by the proctor.';
      setAlert(`Exam Terminated: ${reason}`);
      setTimeout(() => {
        if (attemptId) navigate(`/result/${attemptId}`, { replace: true });
        else navigate('/student', { replace: true });
      }, 2500);
    };

    window.addEventListener('proctor:alert', handleAlert);
    window.addEventListener('proctor:auto_submitted', handleAutoSubmit);
    window.addEventListener('proctor:terminated', handleTerminated);

    return () => {
      window.removeEventListener('proctor:alert', handleAlert);
      window.removeEventListener('proctor:auto_submitted', handleAutoSubmit);
      window.removeEventListener('proctor:terminated', handleTerminated);
    };
  }, [attemptId, navigate]);

  function pad(n: number) { return String(n).padStart(2, '0'); }

  if (startError) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 font-sans text-gray-600 px-4">
        <p className="text-red-600 font-semibold">{startError}</p>
        <Button variant="secondary" onClick={() => navigate('/student')}>Back to Dashboard</Button>
      </div>
    );
  }

  if (!examId || !attemptId) {
    return (
      <div className="min-h-screen flex items-center justify-center font-sans text-gray-500">
        Preparing secure exam environment…
      </div>
    );
  }

  return (
    <ActiveExamContent
      examId={examId}
      attemptId={attemptId}
      alert={alert}
      setAlert={setAlert}
      showConfirm={showConfirm}
      setShowConfirm={setShowConfirm}
      user={user}
      pad={pad}
    />
  );
}

interface ActiveExamContentProps {
  examId: string;
  attemptId: string;
  alert: string | null;
  setAlert: (msg: string | null) => void;
  showConfirm: boolean;
  setShowConfirm: (val: boolean) => void;
  user: User | null;
  pad: (n: number) => string;
}

function ActiveExamContent({
  examId,
  attemptId,
  alert,
  setAlert,
  showConfirm,
  setShowConfirm,
  user,
  pad,
}: ActiveExamContentProps) {
  const navigate = useNavigate();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [hasCamera, setHasCamera] = useState(false);
  const consecutiveNoFaceRef = useRef(0);
  const consecutiveOffGazeRef = useRef(0);
  const lastFaceFlagAtRef = useRef(0);
  const audioSpikeCooldownRef = useRef(0);

  const {
    exam,
    error: loadError,
    isLoading,
    answers,
    currentIndex,
    timeRemaining,
    proctorStatus,
    tabSwitches,
    selectAnswer,
    clearAnswer,
    goToQuestion,
    submitExam,
    updateFaceStatus,
    updateEyeStatus,
    updateAudioStatus,
  } = useExam(examId, attemptId);

  // ── Webcam, Live AI BlazeFace + Eye Gaze + Web Audio Monitoring ──
  useEffect(() => {
    if (!exam) return;
    let disposeModel: (() => void) | undefined;
    let isActive = true;
    let detectionTimer: ReturnType<typeof setInterval> | null = null;
    let audioTimer: ReturnType<typeof setInterval> | null = null;
    let audioCtx: AudioContext | null = null;

    async function initCameraAndModel() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: 320, height: 240, facingMode: 'user' },
          audio: true,
        });
        if (!isActive) {
          stream.getTracks().forEach(t => t.stop());
          return;
        }

        streamRef.current = stream;
        setHasCamera(true);
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }

        // Web Audio RMS monitoring for background voice/noise spikes
        try {
          const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          if (AudioCtx && stream.getAudioTracks().length > 0) {
            audioCtx = new AudioCtx();
            const source = audioCtx.createMediaStreamSource(stream);
            const analyser = audioCtx.createAnalyser();
            analyser.fftSize = 512;
            source.connect(analyser);
            const dataArr = new Uint8Array(analyser.frequencyBinCount);

            audioTimer = setInterval(() => {
              if (!isActive) return;
              analyser.getByteTimeDomainData(dataArr);
              let sumSq = 0;
              for (let i = 0; i < dataArr.length; i++) {
                const v = (dataArr[i] - 128) / 128;
                sumSq += v * v;
              }
              const rms = Math.sqrt(sumSq / dataArr.length);
              const now = Date.now();
              if (rms > 0.28) {
                if (now - audioSpikeCooldownRef.current > 10000) {
                  audioSpikeCooldownRef.current = now;
                  updateAudioStatus('warn', 'audio_spike', 'High background audio / speech detected');
                }
              } else {
                updateAudioStatus('ok');
              }
            }, 1500);
          }
        } catch { /* audio monitoring optional if AudioContext blocked */ }

        const [tf, blazeface] = await Promise.all([
          import('@tensorflow/tfjs'),
          import('@tensorflow-models/blazeface'),
        ]);
        if (!isActive) return;

        await tf.ready();
        const model = await blazeface.load();
        if (!isActive) { model.dispose(); return; }
        disposeModel = () => model.dispose();

        detectionTimer = setInterval(async () => {
          if (!isActive || !videoRef.current) return;
          if (videoRef.current.readyState >= 2) {
            try {
              const predictions = await model.estimateFaces(videoRef.current, false);
              const count = predictions.length;

              if (count === 0) {
                consecutiveNoFaceRef.current++;
                if (consecutiveNoFaceRef.current >= 2 && Date.now() - lastFaceFlagAtRef.current > 15000) {
                  lastFaceFlagAtRef.current = Date.now();
                  updateFaceStatus('flag', 'no_face', 'No face detected in camera frame');
                  setAlert('Warning: No face detected! You must remain visible on camera at all times.');
                }
              } else if (count > 1) {
                consecutiveNoFaceRef.current = 0;
                if (Date.now() - lastFaceFlagAtRef.current > 15000) {
                  lastFaceFlagAtRef.current = Date.now();
                  updateFaceStatus('flag', 'multiple_faces', `${count} faces detected in camera frame`);
                }
                setAlert(`Violation: Multiple faces (${count}) detected in camera view!`);
              } else {
                consecutiveNoFaceRef.current = 0;
                updateFaceStatus('ok');

                // Basic head/gaze alignment check using eye & nose landmarks
                const pred = predictions[0] as { landmarks?: number[][]; topLeft?: number[]; bottomRight?: number[] };
                if (pred.landmarks && pred.landmarks.length >= 3) {
                  const [rightEye, leftEye, nose] = pred.landmarks;
                  const eyeSpan = Math.abs(leftEye[0] - rightEye[0]) || 1;
                  const eyeMidX = (rightEye[0] + leftEye[0]) / 2;
                  const deviation = Math.abs(nose[0] - eyeMidX) / eyeSpan;
                  if (deviation > 0.45) {
                    consecutiveOffGazeRef.current++;
                    if (consecutiveOffGazeRef.current >= 3) {
                      consecutiveOffGazeRef.current = 0;
                      updateEyeStatus('warn', 'eye_gaze', 'Sustained off-screen gaze detected');
                    }
                  } else {
                    consecutiveOffGazeRef.current = 0;
                    updateEyeStatus('ok');
                  }
                }
              }
            } catch { /* ignore transient frame read error */ }
          }
        }, 2000);
      } catch {
        setAlert('Camera access is required for proctoring. Please allow camera permissions.');
      }
    }

    initCameraAndModel();

    return () => {
      isActive = false;
      disposeModel?.();
      if (detectionTimer) clearInterval(detectionTimer);
      if (audioTimer) clearInterval(audioTimer);
      audioCtx?.close().catch(() => {});
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
      }
    };
  }, [exam, updateFaceStatus, updateEyeStatus, updateAudioStatus, setAlert]);

  const q = exam?.questions?.[currentIndex];

  const mins = Math.floor(timeRemaining / 60) || 0;
  const secs = timeRemaining % 60 || 0;
  const isUrgent = timeRemaining < 300;

  const totalQuestions = exam?.questions?.length ?? 0;
  const answered = answers.size;
  const unattempted = Math.max(0, totalQuestions - answered);

  function select(optId: string) { if (!q) return; selectAnswer(idOf(q), optId); }
  function clear() { if (!q) return; clearAnswer(idOf(q)); }

  async function doSubmit() {
    setShowConfirm(false);
    try {
      await submitExam();
      if (streamRef.current) streamRef.current.getTracks().forEach(t => t.stop());
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
      navigate(`/result/${attemptId}`, { replace: true });
    } catch {
      setAlert('Submission could not be saved. Check your connection, then submit again.');
    }
  }

  if (loadError) return <div role="alert" className="p-8">{loadError} <button onClick={() => window.location.reload()}>Retry</button></div>;
  if (isLoading) return <div role="status" className="p-8">Loading your saved attempt…</div>;

  return (
    <div className="min-h-screen flex flex-col bg-surface-2 dark:bg-surface-dark-2 font-sans select-none">
      <header className="h-14 bg-white dark:bg-surface-dark border-b border-gray-200 dark:border-surface-dark-4 flex items-center justify-between px-5 sticky top-0 z-10 flex-shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-brand-600 to-indigo-500 flex items-center justify-center">
            <span className="text-white font-sora font-black text-xs">E</span>
          </div>
          <div className="h-4 w-px bg-gray-200 dark:bg-surface-dark-4" />
          <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">
            {exam?.title ?? 'Exam in Progress'}
          </span>
        </div>

        <div className={`flex items-center gap-2 px-4 py-1.5 rounded-xl border font-mono font-bold text-lg transition-colors ${
          isUrgent ? 'bg-red-50 border-red-200 text-red-600 dark:bg-red-900/20 dark:border-red-800 dark:text-red-400 animate-pulse'
                   : 'bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-900/20 dark:border-amber-700'}`}>
          <Clock size={15} />
          <span>{pad(mins)}:{pad(secs)}</span>
        </div>

        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-brand-500 to-indigo-500 text-white text-xs font-bold flex items-center justify-center">
            {user?.name?.[0] ?? 'A'}
          </div>
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300 hidden sm:block">{user?.name}</span>
        </div>
      </header>

      {alert && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 bg-red-600 text-white text-sm font-semibold px-5 py-3 rounded-xl shadow-2xl animate-slide-down max-w-lg">
          <AlertTriangle size={16} className="flex-shrink-0 text-amber-300" />
          <span className="flex-1">{alert}</span>
          <button onClick={() => setAlert(null)} className="p-1 hover:bg-white/20 rounded-lg transition-colors">
            <X size={14} />
          </button>
        </div>
      )}

      <div className="flex flex-1 overflow-hidden">
        <main className="flex-1 overflow-y-auto p-5 lg:p-8">
          <div className="max-w-2xl mx-auto">
            <div className="card p-6 mb-4">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs font-bold uppercase tracking-wide text-brand-600">
                  Question {currentIndex + 1} of {totalQuestions}
                </span>
                <span className="text-xs font-medium text-gray-500 bg-gray-100 dark:bg-surface-dark-3 px-2.5 py-1 rounded-lg">
                  {q?.marks ?? 4} Marks · No negative marking
                </span>
              </div>
              <div className="h-1.5 bg-gray-100 dark:bg-surface-dark-4 rounded-full mb-5 overflow-hidden">
                <div className="h-full bg-gradient-to-r from-brand-500 to-indigo-500 rounded-full transition-all duration-500"
                  style={{ width: `${((currentIndex + 1) / Math.max(1, totalQuestions)) * 100}%` }} />
              </div>

              <p className="text-base font-semibold text-gray-900 dark:text-white leading-relaxed mb-5 select-none">
                {q?.text}
              </p>

              {answers.get(idOf(q))?.selectedOptionId && (
                <button onClick={clear} className="flex items-center gap-1 text-xs text-gray-400 hover:text-red-500 transition-colors mb-3">
                  <X size={11} /> Clear answer
                </button>
              )}

              <div className="space-y-2.5">
                {(q?.options ?? []).map((opt, i) => {
                  const optId = idOf(opt) || String(i);
                  const selected = answers.get(idOf(q))?.selectedOptionId === optId;
                  return (
                    <button key={optId} onClick={() => select(optId)}
                      className={`w-full flex items-center gap-3.5 p-3.5 rounded-xl border-2 text-left transition-all select-none ${
                        selected
                          ? 'border-brand-500 bg-brand-50 dark:bg-brand-900/20 text-gray-900 dark:text-white'
                          : 'border-gray-200 dark:border-surface-dark-4 bg-white dark:bg-surface-dark hover:border-brand-300 hover:bg-blue-50/50 dark:hover:bg-brand-900/10 text-gray-700 dark:text-gray-300'
                      }`}>
                      <span className={`w-7 h-7 rounded-lg text-xs font-bold flex items-center justify-center flex-shrink-0 transition-all ${
                        selected ? 'bg-brand-600 text-white' : 'bg-gray-100 dark:bg-surface-dark-3 text-gray-500'
                      }`}>
                        {['A','B','C','D'][i]}
                      </span>
                      <span className="text-sm font-medium">{opt.text}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <Button variant="secondary" icon={<ChevronLeft size={14}/>}
                onClick={() => goToQuestion(Math.max(0, currentIndex - 1))}
                disabled={currentIndex === 0}>
                Previous
              </Button>
              {currentIndex < totalQuestions - 1
                ? <Button iconRight={<ChevronRight size={14}/>} onClick={() => goToQuestion(currentIndex + 1)}>Next</Button>
                : <Button icon={<Send size={13}/>} onClick={() => setShowConfirm(true)}>Submit Exam</Button>
              }
            </div>
          </div>
        </main>

        <aside className="w-64 flex-shrink-0 border-l border-gray-200 dark:border-surface-dark-4 bg-white dark:bg-surface-dark overflow-y-auto p-4 hidden lg:block">
          <div className="aspect-[4/3] bg-gradient-to-br from-gray-900 to-gray-800 rounded-xl mb-3 flex items-center justify-center relative overflow-hidden shadow-inner">
            <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
            {!hasCamera && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-gray-900 text-gray-400 gap-2">
                <Video size={24} className="animate-pulse" />
                <span className="text-[11px] font-medium">Connecting camera…</span>
              </div>
            )}
            <div className="absolute top-2 left-2 flex items-center gap-1 bg-red-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-md">
              <span className="w-1.5 h-1.5 bg-white rounded-full animate-pulse-dot" /> LIVE
            </div>
          </div>

          <div className="card p-3 mb-3">
            <div className="flex items-center justify-between mb-2">
              <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400 flex items-center gap-1">
                <ShieldAlert size={12} className="text-brand-500" /> AI Proctor
              </p>
              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                proctorStatus.integrityScore >= 80 ? 'bg-green-100 text-green-700' : 'bg-amber-100 text-amber-700'
              }`}>
                {proctorStatus.integrityScore}% Score
              </span>
            </div>

            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between items-center py-1 border-b border-gray-100 dark:border-surface-dark-4">
                <span className="text-gray-500 dark:text-gray-400">Face Visibility</span>
                <span className={`font-semibold ${proctorStatus.faceDetected === 'ok' ? 'text-green-600' : 'text-red-500'}`}>
                  {proctorStatus.faceDetected === 'ok' ? '✓ In Frame' : '⚠ Issue'}
                </span>
              </div>

              <div className="flex justify-between items-center py-1 border-b border-gray-100 dark:border-surface-dark-4">
                <span className="text-gray-500 dark:text-gray-400">Eye Gaze</span>
                <span className={`font-semibold ${proctorStatus.eyeContact === 'ok' ? 'text-green-600' : 'text-amber-600'}`}>
                  {proctorStatus.eyeContact === 'ok' ? '✓ On Screen' : '⚠ Looking Away'}
                </span>
              </div>

              <div className="flex justify-between items-center py-1 border-b border-gray-100 dark:border-surface-dark-4">
                <span className="text-gray-500 dark:text-gray-400">Audio Stream</span>
                <span className={`font-semibold ${proctorStatus.audioNormal === 'ok' ? 'text-green-600' : 'text-amber-600'}`}>
                  {proctorStatus.audioNormal === 'ok' ? '✓ Normal' : '⚠ Spike'}
                </span>
              </div>

              <div className="flex justify-between items-center py-1 border-b border-gray-100 dark:border-surface-dark-4">
                <span className="text-gray-500 dark:text-gray-400">Tab Focus</span>
                <span className={`font-semibold ${tabSwitches > 0 ? 'text-amber-600' : 'text-green-600'}`}>
                  {tabSwitches > 0 ? `⚠ ${tabSwitches} switch${tabSwitches > 1 ? 'es' : ''}` : '✓ Focused'}
                </span>
              </div>

              <div className="flex justify-between items-center py-1">
                <span className="text-gray-500 dark:text-gray-400">Proctor Flags</span>
                <span className={`font-semibold ${proctorStatus.flagCount > 0 ? 'text-red-500' : 'text-green-600'}`}>
                  {proctorStatus.flagCount} recorded
                </span>
              </div>
            </div>
          </div>

          <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400 mb-2">Question Navigator</p>
          <div className="grid grid-cols-5 gap-1.5 mb-2">
            {(exam?.questions ?? []).map((q2, i) => {
              const hasAnswered = !!answers.get(idOf(q2))?.selectedOptionId;
              const isCurrent = i === currentIndex;
              return (
                <button
                  key={idOf(q2) || i}
                  onClick={() => goToQuestion(i)}
                  className={`h-8 rounded-lg text-xs font-semibold transition-all ${
                    isCurrent
                      ? 'bg-brand-600 text-white shadow-sm ring-2 ring-brand-300'
                      : hasAnswered
                      ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 border border-green-200'
                      : 'bg-gray-100 dark:bg-surface-dark-3 text-gray-500 hover:bg-gray-200'
                  }`}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-gray-400">
            <span className="text-green-600 font-semibold">{answered}</span> answered ·{' '}
            <span className="text-amber-600 font-semibold">{unattempted}</span> skipped
          </p>
        </aside>
      </div>

      <Modal open={showConfirm} onClose={() => setShowConfirm(false)} size="sm"
        title="Submit Exam?"
        footer={<>
          <Button variant="secondary" onClick={() => setShowConfirm(false)}>Review More</Button>
          <Button icon={<Send size={13}/>} onClick={doSubmit}>Submit Now</Button>
        </>}
      >
        <div className="text-center py-2">
          <p className="text-4xl mb-3">📋</p>
          <p className="text-gray-600 dark:text-gray-400 text-sm mb-4">
            Results will be shown immediately after submission. Once submitted, you cannot change your answers.
          </p>
          <div className="flex justify-center gap-6">
            <div className="text-center"><p className="font-sora text-2xl font-bold text-green-600">{answered}</p><p className="text-xs text-gray-400">Answered</p></div>
            <div className="text-center"><p className="font-sora text-2xl font-bold text-amber-500">{unattempted}</p><p className="text-xs text-gray-400">Skipped</p></div>
            <div className="text-center"><p className="font-sora text-2xl font-bold text-gray-700 dark:text-gray-300">{totalQuestions}</p><p className="text-xs text-gray-400">Total</p></div>
          </div>
        </div>
      </Modal>
    </div>
  );
}
