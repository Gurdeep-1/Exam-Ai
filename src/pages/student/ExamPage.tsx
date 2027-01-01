import { isDemo } from '../../demo/mode';
import { ThemeToggle } from '../../components/shared/ThemeToggle';
import { microphoneMeter, trackUsable } from '../../utils/mediaChecks';
import { headDirection } from '../../utils/headDirection';
import { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import { LoadingScreen } from '../../components/shared/LoadingScreen';
import { Bookmark, CheckCheck, CloudOff, Loader2, Wifi, WifiOff, Clock, ChevronLeft, ChevronRight, Send, X, AlertTriangle, ShieldAlert, Video } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { Button } from '../../components/shared/Button';
import { Modal } from '../../components/shared/Modal';
import { useCameraSharing } from '../../hooks/useCameraPreview';
import { useExam } from '../../hooks/useExam';
import { attemptService } from '../../services/attemptService';
import type { ProctorCheckStatus, User } from '../../types';

function checkLabel(status: ProctorCheckStatus, ok: string, warning: string) {
  if (status === 'off') return 'Off';
  if (status === 'pending') return 'Checking…';
  if (status === 'unavailable') return 'Unavailable';
  return status === 'ok' ? ok : warning;
}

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
    return <LoadingScreen message="Preparing your exam…" />;
  }

  return (
    <ActiveExamContent
      key={attemptId}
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
    isSubmitted,
    answers,
    currentIndex,
    timeRemaining,
    proctorStatus,
    tabSwitches, connection, saveStatus, toggleReview,
    selectAnswer,
    clearAnswer,
    goToQuestion,
    submitExam,
    updateFaceStatus,
    updateEyeStatus,
    updateAudioStatus,
  } = useExam(examId, attemptId);
  const { sharing, setSharing } = useCameraSharing(attemptId, videoRef, hasCamera && !isSubmitted);

  // ── Webcam, Live AI BlazeFace + Head direction + Web Audio Monitoring ──
  useEffect(() => {
    if (isDemo || !exam || isSubmitted) return;
    const policy = exam.proctorSettings;
    const needVideo = policy.faceDetection || policy.eyeTracking;
    if (!needVideo && !policy.audioMonitoring) return;
    let disposeModel: (() => void) | undefined;
    let isActive = true;
    let detectionTimer: ReturnType<typeof setInterval> | null = null;
    let audioTimer: ReturnType<typeof setInterval> | null = null;
    let meter: ReturnType<typeof microphoneMeter> | undefined;
    let readingFrame = false;

    function videoUnavailable() {
      if (policy.faceDetection) updateFaceStatus('unavailable');
      if (policy.eyeTracking) updateEyeStatus('unavailable');
    }

    async function initCameraAndModel() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: needVideo && { width: 320, height: 240, facingMode: 'user' },
          audio: policy.audioMonitoring,
        });
        if (!isActive) {
          stream.getTracks().forEach(t => t.stop());
          return;
        }

        streamRef.current = stream;
        const videoTrack = stream.getVideoTracks()[0];
        const refreshCamera = () => {
          if (!isActive) return;
          setHasCamera(trackUsable(videoTrack));
          if (needVideo && !trackUsable(videoTrack)) videoUnavailable();
        };
        refreshCamera();
        videoTrack?.addEventListener('mute', refreshCamera);
        videoTrack?.addEventListener('unmute', refreshCamera);
        stream.getVideoTracks()[0]?.addEventListener('ended', () => {
          if (!isActive) return;
          setHasCamera(false);
          videoUnavailable();
        });
        stream.getAudioTracks()[0]?.addEventListener('ended', () => {
          if (isActive) updateAudioStatus('unavailable');
        });
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }

        if (policy.audioMonitoring) {
          try {
            meter = microphoneMeter(stream);
            let loudFrames = 0;
            audioTimer = setInterval(() => {
              if (!isActive) return;
              const rms = meter?.read();
              if (rms == null) {
                loudFrames = 0;
                updateAudioStatus('unavailable');
                return;
              }
              // Require consecutive loud samples so isolated clicks do not count as violations.
              loudFrames = rms > 0.28 ? loudFrames + 1 : 0;
              if (loudFrames < 2) {
                updateAudioStatus('ok');
              } else if (Date.now() - audioSpikeCooldownRef.current > 10000) {
                audioSpikeCooldownRef.current = Date.now();
                updateAudioStatus('warn', 'audio_spike', 'Sustained high audio level detected');
              } else {
                updateAudioStatus('warn');
              }
            }, 200);
          } catch {
            updateAudioStatus('unavailable');
          }
        }

        if (!needVideo) return;
        const { loadFaceModel } = await import('../../utils/faceModel');
        if (!isActive) return;
        const model = await loadFaceModel();
        if (!isActive) { model.dispose(); return; }
        disposeModel = () => model.dispose();

        detectionTimer = setInterval(async () => {
          if (!isActive || readingFrame || !videoRef.current) return;
          if (!trackUsable(stream.getVideoTracks()[0]) || videoRef.current.readyState < 2) {
            consecutiveNoFaceRef.current = 0;
            consecutiveOffGazeRef.current = 0;
            videoUnavailable();
            return;
          }
          if (videoRef.current.readyState >= 2) {
            readingFrame = true;
            try {
              const predictions = await model.estimateFaces(videoRef.current, false);
              if (!isActive || !trackUsable(stream.getVideoTracks()[0])) return;
              const count = predictions.length;

              if (policy.eyeTracking && (count === 0 || count > policy.allowedFaces)) {
                consecutiveOffGazeRef.current = 0;
                updateEyeStatus('unavailable');
              }
              if (count === 0 && policy.faceDetection) {
                consecutiveNoFaceRef.current++;
                if (consecutiveNoFaceRef.current === 1) updateFaceStatus('pending');
                if (consecutiveNoFaceRef.current >= 2 && Date.now() - lastFaceFlagAtRef.current > 15000) {
                  lastFaceFlagAtRef.current = Date.now();
                  updateFaceStatus('flag', 'no_face', 'No face detected in camera frame');
                  setAlert('Warning: No face detected! You must remain visible on camera at all times.');
                } else if (consecutiveNoFaceRef.current >= 2) updateFaceStatus('flag');
              } else if (policy.faceDetection && count > policy.allowedFaces) {
                consecutiveNoFaceRef.current = 0;
                if (Date.now() - lastFaceFlagAtRef.current > 15000) {
                  lastFaceFlagAtRef.current = Date.now();
                  updateFaceStatus('flag', 'multiple_faces', `${count} faces detected in camera frame`);
                } else updateFaceStatus('flag');
                setAlert(`Violation: Multiple faces (${count}) detected in camera view!`);
              } else if (count > 0) {
                consecutiveNoFaceRef.current = 0;
                if (policy.faceDetection) updateFaceStatus('ok');

                if (policy.eyeTracking) {
                  const direction = count === 1 ? headDirection(predictions[0].landmarks as number[][]) : 'unavailable';
                  if (direction === 'unavailable') {
                    consecutiveOffGazeRef.current = 0;
                    updateEyeStatus('unavailable');
                  } else if (direction === 'turned') {
                    consecutiveOffGazeRef.current++;
                    if (consecutiveOffGazeRef.current >= 3) {
                      consecutiveOffGazeRef.current = 0;
                      updateEyeStatus('warn', 'eye_gaze', 'Sustained head turn detected');
                    }
                  } else {
                    consecutiveOffGazeRef.current = 0;
                    updateEyeStatus('ok');
                  }
                }
              }
            } catch {
              if (isActive) videoUnavailable();
            } finally {
              readingFrame = false;
            }
          }
        }, 2000);
      } catch {
        if (!isActive) return;
        videoUnavailable();
        if (policy.audioMonitoring && !audioTimer) updateAudioStatus('unavailable');
        setAlert('Proctor monitoring could not start. Check device permissions and model availability.');
      }
    }

    initCameraAndModel();

    return () => {
      isActive = false;
      disposeModel?.();
      if (detectionTimer) clearInterval(detectionTimer);
      if (audioTimer) clearInterval(audioTimer);
      meter?.close();
      setHasCamera(false);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => t.stop());
      }
    };
  }, [exam, isSubmitted, updateFaceStatus, updateEyeStatus, updateAudioStatus, setAlert]);

  const q = exam?.questions?.[currentIndex];

  const mins = Math.floor(timeRemaining / 60) || 0;
  const secs = timeRemaining % 60 || 0;
  const isUrgent = timeRemaining < 300;

  const totalQuestions = exam?.questions?.length ?? 0;
  const entries = Array.from(answers.values());
  const answered = entries.filter(a => a.selectedOptionId).length;
  const markedCount = entries.filter(a => a.markedForReview).length;
  const marked = !!answers.get(idOf(q))?.markedForReview;
  const pending = saveStatus === 'pending';
  const offline = connection === 'offline';
  const unattempted = Math.max(0, totalQuestions - answered);

  function select(optId: string) { if (!q) return; selectAnswer(idOf(q), optId); }
  function clear() { if (!q) return; clearAnswer(idOf(q)); }

  async function doSubmit() {
    setShowConfirm(false);
    try {
      await submitExam();
      if (streamRef.current) streamRef.current.getTracks().forEach(t => t.stop());
      if (!isDemo && document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
      navigate(`/result/${attemptId}`, { replace: true });
    } catch {
      setAlert('Submission could not be saved. Check your connection, then submit again.');
    }
  }

  if (loadError) return <div role="alert" className="p-8">{loadError} <button onClick={() => window.location.reload()}>Retry</button></div>;
  if (isLoading) return <LoadingScreen message="Loading your saved attempt…" />;

  return (
    <div data-restrict-print={exam?.proctorSettings.screenshotBlock} className="min-h-screen flex flex-col bg-surface-2 dark:bg-surface-dark-2 font-sans select-none">
      <header className="sticky top-0 z-10 shrink-0">
      <div className="h-14 bg-white dark:bg-surface-dark border-b border-gray-200 dark:border-surface-dark-4 flex items-center justify-between gap-2 px-3 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <div className="hidden shrink-0 sm:flex w-7 h-7 rounded-lg bg-gradient-to-br from-brand-600 to-indigo-500 items-center justify-center">
            <span className="text-white font-sora font-black text-xs">E</span>
          </div>
          <div className="hidden sm:block h-4 w-px bg-gray-200 dark:bg-surface-dark-4" />
          <span className="truncate text-sm font-semibold text-gray-700 dark:text-gray-300">
            {exam?.title ?? 'Exam in Progress'}
          </span>
        </div>

        <div className={`flex shrink-0 items-center gap-2 px-2 sm:px-4 py-1.5 rounded-xl border font-mono font-bold text-lg transition-colors ${
          isUrgent ? 'bg-red-50 border-red-200 text-red-600 dark:bg-red-900/20 dark:border-red-800 dark:text-red-400 animate-pulse'
                   : 'bg-amber-50 border-amber-200 text-amber-700 dark:bg-amber-900/20 dark:border-amber-700'}`}>
          <Clock size={15} />
          <span>{pad(mins)}:{pad(secs)}</span>
        </div>

        <div className="flex items-center gap-2">
          <ThemeToggle />
          <div className="hidden sm:flex w-7 h-7 rounded-lg bg-gradient-to-br from-brand-500 to-indigo-500 text-white text-xs font-bold items-center justify-center">
            {user?.name?.[0] ?? 'A'}
          </div>
          <span className="text-sm font-medium text-gray-700 dark:text-gray-300 hidden sm:block">{user?.name}</span>
        </div>
      </div>
      {!isSubmitted && <div role="status" aria-live="polite" className="border-b border-slate-200 bg-white px-3 py-2 text-xs font-medium dark:border-slate-700 dark:bg-slate-900 sm:px-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className={`flex items-center gap-1.5 ${connection === 'online' ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-300'}`}>
            {offline ? <WifiOff size={14} /> : <Wifi size={14} />}
            {isDemo ? 'Local demo' : offline ? 'Offline' : connection === 'online' ? 'Connected' : 'Connecting…'}
          </span>
          <span className={`flex items-center gap-1.5 ${pending ? 'text-amber-700 dark:text-amber-300' : 'text-slate-600 dark:text-slate-300'}`}>
            {pending ? <><CloudOff size={14} /> Changes pending</> : saveStatus === 'saving'
              ? <><Loader2 size={14} className="motion-safe:animate-spin" /> Saving…</>
              : <><CheckCheck size={15} /> All changes saved</>}
          </span>
        </div>
        {(pending || offline) && <p className="mt-1 text-amber-800 dark:text-amber-300">
          {pending && 'An answer could not be saved. '}Keep this tab open and reconnect before time runs out. Changes retry automatically.
        </p>}
      </div>}
      </header>
      {hasCamera && !isSubmitted && (
        <div className="flex flex-wrap items-center justify-center gap-2 bg-indigo-50 px-4 py-2 text-xs text-indigo-900">
          <span>{sharing ? 'Camera sharing is on. Exam proctors can see your video.' : 'Camera sharing is off. You can share live video with exam proctors.'} No audio is shared. ExamAI saves no video.</span>
          <button type="button" aria-pressed={sharing} className="font-bold underline" onClick={() => setSharing(!sharing)}>
            {sharing ? 'Stop sharing' : 'Share camera'}
          </button>
        </div>
      )}

      {alert && (
        <div className="fixed top-24 w-[calc(100%-1.5rem)] left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 bg-red-600 text-white text-sm font-semibold px-5 py-3 rounded-xl shadow-2xl animate-slide-down max-w-lg">
          <AlertTriangle size={16} className="flex-shrink-0 text-amber-300" />
          <span className="flex-1">{alert}</span>
          <button onClick={() => setAlert(null)} className="p-1 hover:bg-white/20 rounded-lg transition-colors">
            <X size={14} />
          </button>
        </div>
      )}

      <div className="flex flex-1 flex-col lg:flex-row">
        <main className="min-w-0 flex-1 p-3 sm:p-5 lg:p-8">
          <div className="max-w-2xl mx-auto">
            <div className="card mb-4 p-4 sm:p-6 [overflow-wrap:anywhere]">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <span className="text-xs font-bold uppercase tracking-wide text-brand-600 dark:text-brand-400">
                  Question {currentIndex + 1} of {totalQuestions}
                </span>
                <button type="button" disabled={isSubmitted} aria-pressed={marked}
                  onClick={() => toggleReview(idOf(q))}
                  className={`flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold ${marked ? 'bg-amber-100 text-amber-900' : 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-200'}`}>
                  <Bookmark size={15} fill={marked ? 'currentColor' : 'none'} />
                  {marked ? 'Marked for review' : 'Mark for review'}
                </button>
              </div>
              <div className="h-1.5 bg-gray-100 dark:bg-surface-dark-4 rounded-full mb-5 overflow-hidden">
                <div className="h-full bg-gradient-to-r from-brand-500 to-indigo-500 rounded-full transition-all duration-500"
                  style={{ width: `${((currentIndex + 1) / Math.max(1, totalQuestions)) * 100}%` }} />
              </div>

              <p className="mb-2 text-xs text-slate-500 dark:text-slate-400">{q?.marks ?? 4} marks · No negative marking</p>
              <p className="text-base font-semibold text-gray-900 dark:text-white leading-relaxed mb-5 select-none">
                {q?.text}
              </p>

              {answers.get(idOf(q))?.selectedOptionId && (
                <button disabled={isSubmitted} onClick={clear} className="flex items-center gap-1 min-h-9 text-xs text-slate-600 dark:text-slate-300 hover:text-red-500 transition-colors mb-2">
                  <X size={11} /> Clear answer
                </button>
              )}

              <div className="space-y-2.5">
                {(q?.options ?? []).map((opt, i) => {
                  const optId = idOf(opt) || String(i);
                  const selected = answers.get(idOf(q))?.selectedOptionId === optId;
                  return (
                    <button key={optId} aria-pressed={selected} disabled={isSubmitted} onClick={() => select(optId)}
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

            <div className="flex flex-wrap items-center justify-between gap-2 [&_.btn]:min-h-11 [&_.btn]:px-3">
              <Button variant="secondary" icon={<ChevronLeft size={14}/>}
                onClick={() => goToQuestion(Math.max(0, currentIndex - 1))}
                disabled={currentIndex === 0}>
                Previous
              </Button>
              {currentIndex < totalQuestions - 1
                ? <Button iconRight={<ChevronRight size={14}/>} onClick={() => goToQuestion(currentIndex + 1)}>Next</Button>
                : <Button icon={<Send size={13}/>} disabled={isSubmitted} onClick={() => setShowConfirm(true)}>Submit Exam</Button>
              }
            </div>
          </div>
        </main>

        <aside className="flex w-full flex-col gap-3 border-t border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-surface-dark lg:w-64 lg:shrink-0 lg:border-l lg:border-t-0">
          <div className="hidden lg:block">
          <div className="aspect-[4/3] bg-gradient-to-br from-gray-900 to-gray-800 rounded-xl mb-3 flex items-center justify-center relative overflow-hidden shadow-inner">
            <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
            {!hasCamera && (
              <div className="absolute inset-0 flex flex-col items-center justify-center bg-gray-900 text-gray-400 gap-2">
                <Video size={24} className="animate-pulse" />
                <span className="text-[11px] font-medium">{proctorStatus.faceDetected === 'unavailable' || proctorStatus.eyeContact === 'unavailable' ? 'Camera unavailable' : exam?.proctorSettings.faceDetection || exam?.proctorSettings.eyeTracking ? 'Connecting camera…' : 'Camera off for this exam'}</span>
              </div>
            )}
            {hasCamera && <div className="absolute top-2 left-2 flex items-center gap-1 bg-red-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-md">
              <span className="w-1.5 h-1.5 bg-white rounded-full animate-pulse-dot" /> {sharing ? 'SHARING' : 'LOCAL'}
            </div>}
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
                  {checkLabel(proctorStatus.faceDetected, '✓ In Frame', '⚠ Issue')}
                </span>
              </div>

              <div className="flex justify-between items-center py-1 border-b border-gray-100 dark:border-surface-dark-4">
                <span className="text-gray-500 dark:text-gray-400">Head direction</span>
                <span className={`font-semibold ${proctorStatus.eyeContact === 'ok' ? 'text-green-600' : 'text-amber-600'}`}>
                  {checkLabel(proctorStatus.eyeContact, '✓ Centered', '⚠ Head turned')}
                </span>
              </div>

              <div className="flex justify-between items-center py-1 border-b border-gray-100 dark:border-surface-dark-4">
                <span className="text-gray-500 dark:text-gray-400">Audio Stream</span>
                <span className={`font-semibold ${proctorStatus.audioNormal === 'ok' ? 'text-green-600' : 'text-amber-600'}`}>
                  {checkLabel(proctorStatus.audioNormal, '✓ Normal', '⚠ Spike')}
                </span>
              </div>

              <div className="flex justify-between items-center py-1 border-b border-gray-100 dark:border-surface-dark-4">
                <span className="text-gray-500 dark:text-gray-400">Tab Focus</span>
                <span className={`font-semibold ${tabSwitches > 0 ? 'text-amber-600' : 'text-green-600'}`}>
                  {!exam?.proctorSettings.tabSwitchDetection ? 'Off' : tabSwitches > 0 ? `⚠ ${tabSwitches} switch${tabSwitches > 1 ? 'es' : ''}` : '✓ Focused'}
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

          </div>
          <div className="mx-auto w-full max-w-2xl">
          <p className="mb-3 flex justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
            Question navigator <span>{markedCount} marked</span>
          </p>
          <div className="grid grid-cols-5 gap-1.5 mb-2">
            {(exam?.questions ?? []).map((q2, i) => {
              const hasAnswered = !!answers.get(idOf(q2))?.selectedOptionId;
              const isCurrent = i === currentIndex;
              return (
                <button
                  key={idOf(q2) || i}
                  aria-label={`Question ${i + 1}, ${hasAnswered ? 'answered' : 'unanswered'}${answers.get(idOf(q2))?.markedForReview ? ', marked for review' : ''}`}
                  aria-current={isCurrent ? 'step' : undefined}
                  onClick={() => { goToQuestion(i); window.scrollTo({ top: 0, behavior: 'instant' }); }}
                  className={`relative h-11 lg:h-9 rounded-lg text-xs font-semibold transition-all ${
                    isCurrent
                      ? 'bg-brand-600 text-white shadow-sm ring-2 ring-brand-300'
                      : hasAnswered
                      ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 border border-green-200'
                      : 'bg-gray-100 dark:bg-surface-dark-3 text-gray-500 hover:bg-gray-200'
                  }`}
                >
                  {i + 1}
                  {answers.get(idOf(q2))?.markedForReview && <Bookmark size={13} className="absolute -top-1 right-0 fill-amber-400 text-amber-700" />}
                </button>
              );
            })}
          </div>
          <p className="text-xs text-gray-400">
            <span className="text-green-600 font-semibold">{answered}</span> answered ·{' '}
            <span className="text-amber-600 font-semibold">{unattempted}</span> skipped
          </p>
          </div>
          <p className="text-center text-xs text-slate-600 dark:text-slate-300 lg:hidden">Integrity {proctorStatus.integrityScore}% · {proctorStatus.flagCount} flags</p>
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
          {markedCount > 0 && <p className="mb-3 text-sm font-semibold text-amber-700 dark:text-amber-300">{markedCount} marked for review</p>}
          {saveStatus !== 'saved' && <p className="mb-3 text-sm text-amber-700 dark:text-amber-300">Some changes are still pending. Wait for confirmation before submitting.</p>}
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
