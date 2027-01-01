import { isDemo } from '../demo/mode';
import { persistPending, readPending } from '../utils/pendingAnswers';
import { watchExamFocus } from '../utils/examFocus';
import { useNavigate } from 'react-router-dom';
import { useState, useEffect, useCallback, useRef } from 'react';
import type { Exam, Answer, ProctorStatus, FlagType, FlagSeverity } from '../types';
import { socketService }  from '../services/socketService';
import { examService }    from '../services/examService';
import { attemptService } from '../services/attemptService';

interface UseExamReturn {
  exam:             Exam | null;
  answers:          Map<string, Answer>;
  currentIndex:     number;
  timeRemaining:    number;
  proctorStatus:    ProctorStatus;
  isSubmitted:      boolean;
  isLoading:        boolean;
  error:            string | null;
  tabSwitches:      number;
  connection: 'online' | 'offline' | 'connecting';
  saveStatus: 'saved' | 'saving' | 'pending';
  toggleReview: (questionId: string) => void;
  selectAnswer:     (questionId: string, optionId: string) => void;
  clearAnswer:      (questionId: string) => void;
  goToQuestion:     (index: number) => void;
  submitExam:       () => Promise<void>;
  raiseFlag:        (type: FlagType, description: string, severity?: FlagSeverity) => void;
  updateFaceStatus: (status: ProctorStatus['faceDetected'], flagType?: FlagType, description?: string) => void;
  updateEyeStatus:  (status: ProctorStatus['eyeContact'], flagType?: FlagType, description?: string) => void;
  updateAudioStatus:(status: ProctorStatus['audioNormal'], flagType?: FlagType, description?: string) => void;
}

export function useExam(examId: string, attemptId: string): UseExamReturn {
  const navigate = useNavigate();
  const [exam,          setExam]          = useState<Exam | null>(null);
  const [answers,       setAnswers]       = useState<Map<string, Answer>>(new Map());
  const [currentIndex,  setCurrentIndex]  = useState(0);
  const [timeRemaining, setTimeRemaining] = useState(0);
  const [isSubmitted,   setIsSubmitted]   = useState(false);
  const [isLoading,     setIsLoading]     = useState(true);
  const [error,         setError]         = useState<string | null>(null);
  const [tabSwitches,   setTabSwitches]   = useState(0);
  const [proctorStatus, setProctorStatus] = useState<ProctorStatus>({
    faceDetected:   'ok',
    eyeContact:     'ok',
    audioNormal:    'ok',
    tabFocus:       'ok',
    flagCount:      0,
    integrityScore: 100,
  });

  const deadline = useRef(0);
  const pendingAnswers = useRef(new Map<string, Answer>());
  const [saveStatus, setSaveStatus] = useState<UseExamReturn['saveStatus']>('saved');
  const [connection, setConnection] = useState<UseExamReturn['connection']>('connecting');
  const timerRef       = useRef<ReturnType<typeof setInterval>>();
  const heartbeatRef   = useRef<ReturnType<typeof setInterval>>();
  const tabSwitchCount = useRef(0);
  const lastBlurTime   = useRef(0);
  const submittingRef  = useRef(false);
  const answerSaveQueue = useRef(new Map<string, Promise<unknown>>());

  const queueAnswerSave = useCallback((answer: Answer) => {
    const { questionId } = answer;
    pendingAnswers.current.set(questionId, answer);
    persistPending(attemptId, pendingAnswers.current);
    const previous = answerSaveQueue.current.get(questionId) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(() =>
      attemptService.saveAnswer(attemptId, { ...answer })
    );
    answerSaveQueue.current.set(questionId, next);
    function updateStatus() {
      const pending = pendingAnswers.current.size;
      setSaveStatus(!pending ? 'saved' : pending > answerSaveQueue.current.size ? 'pending' : 'saving');
    }
    updateStatus();
    void next.then(() => {
      if (answerSaveQueue.current.get(questionId) === next) {
        pendingAnswers.current.delete(questionId);
        persistPending(attemptId, pendingAnswers.current);
      }
    }, (error) => {
      if (error?.code === 'EXAM_EXPIRED' || error?.code === 'ALREADY_SUBMITTED') {
        persistPending(attemptId, new Map());
        navigate(`/result/${attemptId}`, { replace: true });
        return;
      }
    }).finally(() => {
      if (answerSaveQueue.current.get(questionId) === next) {
        answerSaveQueue.current.delete(questionId);
        updateStatus();
      }
    }).catch(() => {});
    return next;
  }, [attemptId, navigate]);

  // ── Load exam & restore attempt state ──────────────────
  useEffect(() => {
    let active = true;
    attemptService.getAttempt(attemptId).then(async attemptData => {
        if (!active) return;
        if (attemptData.status !== 'in_progress') {
          persistPending(attemptId, new Map());
          navigate(`/result/${attemptId}`, { replace: true });
          return;
        }
        if (attemptData.examId !== examId) throw new Error("This attempt belongs to a different exam.");
        const examData = await examService.getExamForStudent(examId);
        if (!active) return;
        setExam(examData as unknown as Exam);
        const policy = examData.proctorSettings;
        setProctorStatus(s => ({
          ...s,
          faceDetected: policy.faceDetection ? 'pending' : 'off',
          eyeContact: policy.eyeTracking ? 'pending' : 'off',
          audioNormal: policy.audioMonitoring ? 'pending' : 'off',
          tabFocus: policy.tabSwitchDetection ? 'ok' : 'off',
        }));

        const totalSec = (examData.duration || 30) * 60;
        let remaining = totalSec;

        if (attemptData) {
          if (attemptData.startedAt) {
            const elapsed = Math.floor((Date.now() - new Date(attemptData.startedAt).getTime()) / 1000);
            if (!Number.isNaN(elapsed) && elapsed >= 0) {
              remaining = Math.max(0, Math.min(totalSec, totalSec - elapsed));
            }
          } else if (typeof attemptData.timeRemaining === 'number') {
            remaining = Math.max(0, attemptData.timeRemaining);
          }

          const restored = new Map(attemptData.answers.map(a => [a.questionId, a]));
          pendingAnswers.current = readPending(attemptId, restored);
          for (const [id, change] of pendingAnswers.current) restored.set(id, change);
          setAnswers(restored);

          if (Array.isArray(attemptData.flags) && attemptData.flags.length > 0) {
            const fc = attemptData.flags.length;
            const switches = attemptData.flags.filter(f => f.type === 'tab_switch').length;
            tabSwitchCount.current = switches;
            setTabSwitches(switches);
            setProctorStatus(s => ({
              ...s,
              tabFocus: !policy.tabSwitchDetection ? 'off' : switches >= (policy.reviewAfterFlags ?? 3) ? 'flag' : switches ? 'warn' : 'ok',
              flagCount: fc,
              integrityScore: Math.max(0, 100 - fc * 10),
            }));
          }
        }

        deadline.current = Math.min(
          Date.now() + remaining * 1000,
          examData.endsAt ? new Date(examData.endsAt).getTime() : Infinity,
        );
        if (Date.now() < deadline.current) {
          for (const answer of pendingAnswers.current.values()) {
            void queueAnswerSave(answer).catch(() => {});
          }
        }
        setTimeRemaining(Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000)));
        setIsLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err?.message || 'Could not load exam');
        setIsLoading(false);
      });

    return () => { active = false; };
  }, [examId, attemptId, navigate, queueAnswerSave]);

  const raiseFlag = useCallback((type: FlagType, description: string, severity: FlagSeverity = 'medium') => {
    // Match the saved attempt, student history and result calculations.
    setProctorStatus(s => ({
      ...s,
      flagCount: s.flagCount + 1,
      integrityScore: Math.max(0, 100 - (s.flagCount + 1) * 10),
    }));
    socketService.sendFlag(examId, attemptId, {
      type, description, severity, timestamp: new Date(),
    });
  }, [examId, attemptId]);

  useEffect(() => {
    function retryUnsavedAnswers() {
      if (submittingRef.current || isSubmitted || Date.now() >= deadline.current) return;
      for (const [id, value] of pendingAnswers.current) {
        if (!answerSaveQueue.current.has(id)) void queueAnswerSave(value).catch(() => {});
      }
    }
    window.addEventListener('online', retryUnsavedAnswers);
    const retryTimer = window.setInterval(() => {
      if (navigator.onLine) retryUnsavedAnswers();
    }, 5000);
    return () => {
      window.removeEventListener('online', retryUnsavedAnswers);
      window.clearInterval(retryTimer);
    };
  }, [isSubmitted, queueAnswerSave]);

  const finalizeSubmission = useCallback(async (auto = false) => {
    if (submittingRef.current || isSubmitted) return;
    submittingRef.current = true;
    setIsSubmitted(true);
    clearInterval(timerRef.current);
    clearInterval(heartbeatRef.current);

    try {
      await Promise.allSettled(answerSaveQueue.current.values());
      if (Date.now() < deadline.current) {
        await Promise.all(Array.from(pendingAnswers.current.values(), queueAnswerSave));
      }
      await attemptService.submitAttempt(attemptId);
      persistPending(attemptId, new Map());
    } catch (error) {
      submittingRef.current = false;
      setIsSubmitted(false);
      throw error;
    }

    if (auto) {
      window.dispatchEvent(new CustomEvent('proctor:auto_submitted'));
    }
  }, [isSubmitted, attemptId, queueAnswerSave]);

  const latestStatus = useRef(proctorStatus);
  useEffect(() => {
    latestStatus.current = proctorStatus;
    if (!isSubmitted && exam && socketService.getSocket()?.connected) {
      socketService.sendHeartbeat(attemptId, proctorStatus);
    }
  }, [proctorStatus, exam, attemptId, isSubmitted]);

  useEffect(() => {
    if (!exam || isSubmitted) return;
    timerRef.current = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000));
      setTimeRemaining(remaining);
      if (remaining === 0) {
        finalizeSubmission(true).catch(() => {
          window.dispatchEvent(new CustomEvent('proctor:alert', { detail: 'Reconnecting to submit the exam.' }));
        });
      }
    }, 1000);

    return () => clearInterval(timerRef.current);
  }, [exam, isSubmitted, finalizeSubmission]);

  // ── Live connection ───────────────────────────────────
  useEffect(() => {
    if (!exam || isSubmitted) return;

    if (isDemo) return;
    const socket = socketService.connect();
    const joinRoom = () => socketService.joinExam(examId, attemptId, latestStatus.current);
    function syncConnection() {
      setConnection(!navigator.onLine ? 'offline' : socket.connected ? 'online' : 'connecting');
    }
    syncConnection();
    window.addEventListener('offline', syncConnection);
    window.addEventListener('online', syncConnection);
    socket.on('connect', syncConnection);
    socket.on('disconnect', syncConnection);
    socket.on('connect', joinRoom);
    if (socket.connected) joinRoom();

    socket.on('exam:completed', (event: { attemptId: string }) => {
      if (event.attemptId !== attemptId) return;
      persistPending(attemptId, new Map());
      navigate(`/result/${attemptId}`, { replace: true });
    });

    socketService.onWarning(({ message }) => {
      window.dispatchEvent(new CustomEvent('proctor:alert', { detail: message }));
    });

    socketService.onTerminated(({ reason }) => {
      persistPending(attemptId, new Map());
      setIsSubmitted(true);
      clearInterval(timerRef.current);
      window.dispatchEvent(new CustomEvent('proctor:terminated', { detail: reason }));
    });

    heartbeatRef.current = setInterval(() => {
      if (socket.connected) socketService.sendHeartbeat(attemptId, latestStatus.current);
    }, 5000);

    return () => {
      window.removeEventListener('offline', syncConnection);
      window.removeEventListener('online', syncConnection);
      socket.off('connect', syncConnection);
      socket.off('disconnect', syncConnection);
      socket.off('connect', joinRoom);
      socket.off('exam:completed');
      socketService.disconnect();
      clearInterval(heartbeatRef.current);
      socketService.off('proctor:warning');
      socketService.off('exam:terminated');
    };
  }, [exam, examId, attemptId, isSubmitted, navigate]);

  // ── Security: Tab switch, blur, clipboard & fullscreen ─
  useEffect(() => {
    if (isDemo || !exam || isSubmitted) return;
    const policy = exam.proctorSettings;
    function handleSwitch(reason: string) {
      const now = Date.now();
      if (now - lastBlurTime.current < 1000) return;
      lastBlurTime.current = now;

      tabSwitchCount.current++;
      setTabSwitches(tabSwitchCount.current);
      setProctorStatus(s => ({
        ...s,
        tabFocus: tabSwitchCount.current >= (policy.reviewAfterFlags ?? 3) ? 'flag' : 'warn',
      }));
      raiseFlag('tab_switch', `${reason} (${tabSwitchCount.current}×)`, tabSwitchCount.current >= (policy.reviewAfterFlags ?? 3) ? 'high' : 'medium');
      window.dispatchEvent(new CustomEvent('proctor:alert', {
        detail: `Tab/window switch detected (${tabSwitchCount.current}×). Please stay on the exam screen!`,
      }));
    }

    function onFullscreenChange() {
      if (!document.fullscreenElement && !isSubmitted) {
        raiseFlag('fullscreen_exit', 'Student exited fullscreen mode', 'medium');
        window.dispatchEvent(new CustomEvent('proctor:alert', {
          detail: 'Fullscreen exited. Please remain in fullscreen during the exam.',
        }));
      }
    }

    function onContextMenu(e: MouseEvent) {
      e.preventDefault();
      window.dispatchEvent(new CustomEvent('proctor:alert', {
        detail: 'Right-click is disabled during the exam.',
      }));
    }

    function onCopy(e: ClipboardEvent) {
      e.preventDefault();
      raiseFlag('copy_attempt', 'Copy attempt detected', 'medium');
      window.dispatchEvent(new CustomEvent('proctor:alert', {
        detail: 'Copying is disabled during the exam.',
      }));
    }

    function onCut(e: ClipboardEvent)   { e.preventDefault(); }
    function onPaste(e: ClipboardEvent) { e.preventDefault(); }

    function onKeyDown(e: KeyboardEvent) {
      const print = (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p';
      if (policy.screenshotBlock && (print || e.key === 'PrintScreen')) {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent('proctor:alert', { detail: 'Printing and screen capture are restricted during this exam.' }));
        return;
      }
      if (!policy.copyPasteBlocking) return;
      const block = (e.ctrlKey || e.metaKey) && ['c', 'v', 'x', 'a', 'u', 's'].includes(e.key.toLowerCase());
      if (block || e.key === 'F12') {
        e.preventDefault();
      }
    }

    const stopWatchingFocus = policy.tabSwitchDetection ? watchExamFocus(handleSwitch) : undefined;
    document.addEventListener('fullscreenchange', onFullscreenChange);
    if (policy.copyPasteBlocking) {
      document.addEventListener('contextmenu',      onContextMenu);
      document.addEventListener('copy',             onCopy);
      document.addEventListener('cut',              onCut);
      document.addEventListener('paste',            onPaste);
    }
    if (policy.screenshotBlock || policy.copyPasteBlocking) {
      document.addEventListener('keydown', onKeyDown);
    }

    return () => {
      stopWatchingFocus?.();
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      document.removeEventListener('contextmenu',      onContextMenu);
      document.removeEventListener('copy',             onCopy);
      document.removeEventListener('cut',              onCut);
      document.removeEventListener('paste',            onPaste);
      document.removeEventListener('keydown',          onKeyDown);
    };
  }, [exam, isSubmitted, raiseFlag]);

  // ── Actions ────────────────────────────────────────────
  function editAnswer(questionId: string, change: Partial<Pick<Answer, 'selectedOptionId' | 'markedForReview'>>) {
    if (!questionId || isSubmitted) return;
    const current = answers.get(questionId);
    const answer = { questionId, selectedOptionId: null, markedForReview: false, timeSpent: 0, ...current, ...change };
    setAnswers(prev => new Map(prev).set(questionId, answer));
    void queueAnswerSave(answer).catch(() => {});
  }

  function selectAnswer(questionId: string, optionId: string) {
    editAnswer(questionId, { selectedOptionId: optionId });
  }

  function clearAnswer(questionId: string) {
    editAnswer(questionId, { selectedOptionId: null });
  }

  function toggleReview(questionId: string) {
    editAnswer(questionId, { markedForReview: !answers.get(questionId)?.markedForReview });
  }

  const goToQuestion = useCallback((index: number) => {
    setCurrentIndex(index);
  }, []);

  const updateFaceStatus = useCallback((status: ProctorStatus['faceDetected'], flagType?: FlagType, description?: string) => {
    setProctorStatus(prev => prev.faceDetected === status ? prev : { ...prev, faceDetected: status });
    if (flagType && description) {
      raiseFlag(flagType, description, status === 'flag' ? 'high' : 'medium');
    }
  }, [raiseFlag]);

  const updateEyeStatus = useCallback((status: ProctorStatus['eyeContact'], flagType?: FlagType, description?: string) => {
    setProctorStatus(prev => prev.eyeContact === status ? prev : { ...prev, eyeContact: status });
    if (flagType && description) {
      raiseFlag(flagType, description, status === 'flag' ? 'medium' : 'low');
    }
  }, [raiseFlag]);

  const updateAudioStatus = useCallback((status: ProctorStatus['audioNormal'], flagType?: FlagType, description?: string) => {
    setProctorStatus(prev => prev.audioNormal === status ? prev : { ...prev, audioNormal: status });
    if (flagType && description) {
      raiseFlag(flagType, description, 'medium');
    }
  }, [raiseFlag]);

  const submitExam = useCallback(async () => {
    await finalizeSubmission(false);
  }, [finalizeSubmission]);

  return {
    exam, answers, currentIndex, timeRemaining,
    proctorStatus, isSubmitted, isLoading, error,
    tabSwitches, selectAnswer, clearAnswer, toggleReview, connection, saveStatus,
    goToQuestion, submitExam, raiseFlag,
    updateFaceStatus, updateEyeStatus, updateAudioStatus,
  };
}
