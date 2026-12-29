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
  const pendingAnswers = useRef(new Map<string, string | null>());
  const timerRef       = useRef<ReturnType<typeof setInterval>>();
  const heartbeatRef   = useRef<ReturnType<typeof setInterval>>();
  const tabSwitchCount = useRef(0);
  const lastBlurTime   = useRef(0);
  const submittingRef  = useRef(false);
  const answerSaveQueue = useRef(new Map<string, Promise<unknown>>());

  // ── Load exam & restore attempt state ──────────────────
  useEffect(() => {
    let active = true;
    attemptService.getAttempt(attemptId).then(async attemptData => {
        if (!active) return;
        if (attemptData.status !== 'in_progress') {
          window.dispatchEvent(new CustomEvent('proctor:auto_submitted'));
          return;
        }
        const examData = await examService.getExamForStudent(examId);
        if (!active) return;
        setExam(examData as unknown as Exam);

        const totalSec = (examData.duration || 30) * 60;
        let remaining = totalSec;

        if (attemptData) {
          if (attemptData.status !== 'in_progress') {
            setIsSubmitted(true);
            window.dispatchEvent(new CustomEvent('proctor:auto_submitted'));
          }

          if (attemptData.startedAt) {
            const elapsed = Math.floor((Date.now() - new Date(attemptData.startedAt).getTime()) / 1000);
            if (!Number.isNaN(elapsed) && elapsed >= 0) {
              remaining = Math.max(0, Math.min(totalSec, totalSec - elapsed));
            }
          } else if (typeof attemptData.timeRemaining === 'number') {
            remaining = Math.max(0, attemptData.timeRemaining);
          }

          if (Array.isArray(attemptData.answers) && attemptData.answers.length > 0) {
            const restored = new Map<string, Answer>();
            for (const a of attemptData.answers) {
              if (a.selectedOptionId) {
                restored.set(String(a.questionId), {
                  questionId: String(a.questionId),
                  selectedOptionId: a.selectedOptionId,
                  markedForReview: Boolean(a.markedForReview),
                  timeSpent: a.timeSpent ?? 0,
                });
              }
            }
            setAnswers(restored);
          }

          if (Array.isArray(attemptData.flags) && attemptData.flags.length > 0) {
            const fc = attemptData.flags.length;
            setProctorStatus(s => ({
              ...s,
              flagCount: fc,
              integrityScore: Math.max(0, 100 - fc * 10),
            }));
          }
        }

        deadline.current = Math.min(
          Date.now() + remaining * 1000,
          examData.endsAt ? new Date(examData.endsAt).getTime() : Infinity,
        );
        setTimeRemaining(Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000)));
        setIsLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setError(err?.message || 'Could not load exam');
        setIsLoading(false);
      });

    return () => { active = false; };
  }, [examId, attemptId]);

  const raiseFlag = useCallback((type: FlagType, description: string, severity: FlagSeverity = 'medium') => {
    socketService.sendFlag(examId, attemptId, {
      type, description, severity, timestamp: new Date(),
    });
  }, [examId, attemptId]);

  const queueAnswerSave = useCallback((questionId: string, selectedOptionId: string | null) => {
    pendingAnswers.current.set(questionId, selectedOptionId);
    const previous = answerSaveQueue.current.get(questionId) ?? Promise.resolve();
    const next = previous.catch(() => {}).then(() =>
      attemptService.saveAnswer(attemptId, { questionId, selectedOptionId })
    );
    answerSaveQueue.current.set(questionId, next);
    void next.then(() => {
      if (answerSaveQueue.current.get(questionId) === next) pendingAnswers.current.delete(questionId);
    }, () => {
      window.dispatchEvent(new CustomEvent('proctor:alert', {
        detail: 'An answer could not be saved. Keep this tab open and reconnect before the exam closes.',
      }));
    }).finally(() => {
      if (answerSaveQueue.current.get(questionId) === next) answerSaveQueue.current.delete(questionId);
    }).catch(() => {});
    return next;
  }, [attemptId]);

  useEffect(() => {
    function retryUnsavedAnswers() {
      if (submittingRef.current || isSubmitted || Date.now() >= deadline.current) return;
      for (const [id, value] of pendingAnswers.current) {
        if (!answerSaveQueue.current.has(id)) void queueAnswerSave(id, value).catch(() => {});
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
        await Promise.all(Array.from(pendingAnswers.current, ([id, value]) => queueAnswerSave(id, value)));
      }
      await attemptService.submitAttempt(attemptId);
    } catch (error) {
      submittingRef.current = false;
      setIsSubmitted(false);
      throw error;
    }

    if (auto) {
      window.dispatchEvent(new CustomEvent('proctor:auto_submitted'));
    }
  }, [isSubmitted, attemptId, queueAnswerSave]);

  // ── Socket + timer setup ───────────────────────────────
  useEffect(() => {
    if (!exam || isSubmitted) return;

    const socket = socketService.connect();
    const joinRoom = () => socketService.joinExam(examId, attemptId);
    socket.on('connect', joinRoom);
    if (socket.connected) joinRoom();

    socketService.onWarning(({ message }) => {
      setProctorStatus(s => ({ ...s, flagCount: s.flagCount + 1, integrityScore: Math.max(0, s.integrityScore - 10) }));
      window.dispatchEvent(new CustomEvent('proctor:alert', { detail: message }));
    });

    socketService.onTerminated(({ reason }) => {
      setIsSubmitted(true);
      clearInterval(timerRef.current);
      window.dispatchEvent(new CustomEvent('proctor:terminated', { detail: reason }));
    });

    timerRef.current = setInterval(() => {
      const remaining = Math.max(0, Math.ceil((deadline.current - Date.now()) / 1000));
      setTimeRemaining(remaining);
      if (remaining === 0) {
        finalizeSubmission(true).catch(() => {
          window.dispatchEvent(new CustomEvent('proctor:alert', { detail: 'Reconnecting to submit the exam.' }));
        });
      }
    }, 1000);

    heartbeatRef.current = setInterval(() => {
      setProctorStatus(s => {
        socketService.sendHeartbeat(attemptId, s);
        return s;
      });
    }, 5000);

    return () => {
      socket.off('connect', joinRoom);
      socketService.disconnect();
      clearInterval(timerRef.current);
      clearInterval(heartbeatRef.current);
      socketService.off('proctor:warning');
      socketService.off('exam:terminated');
    };
  }, [exam, examId, attemptId, isSubmitted, finalizeSubmission]);

  // ── Security: Tab switch, blur, clipboard & fullscreen ─
  useEffect(() => {
    function handleSwitch(reason: string) {
      if (isSubmitted) return;
      const now = Date.now();
      if (now - lastBlurTime.current < 1000) return;
      lastBlurTime.current = now;

      tabSwitchCount.current++;
      setTabSwitches(tabSwitchCount.current);
      setProctorStatus(s => ({
        ...s,
        tabFocus: tabSwitchCount.current >= 3 ? 'flag' : 'warn',
        flagCount: s.flagCount + 1,
        integrityScore: Math.max(0, s.integrityScore - 15),
      }));
      raiseFlag('tab_switch', `${reason} (${tabSwitchCount.current}×)`, tabSwitchCount.current >= 3 ? 'high' : 'medium');
      window.dispatchEvent(new CustomEvent('proctor:alert', {
        detail: `Tab/window switch detected (${tabSwitchCount.current}×). Please stay on the exam screen!`,
      }));
    }

    function onVisibilityChange() {
      if (document.hidden) handleSwitch('Tab switch / backgrounded');
    }

    function onWindowBlur() {
      handleSwitch('Window lost focus');
    }

    function onFullscreenChange() {
      if (!document.fullscreenElement && !isSubmitted) {
        setProctorStatus(s => ({
          ...s,
          flagCount: s.flagCount + 1,
          integrityScore: Math.max(0, s.integrityScore - 10),
        }));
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
      const block = (e.ctrlKey || e.metaKey) && ['c', 'v', 'x', 'a', 'u', 's', 'p'].includes(e.key.toLowerCase());
      if (block || e.key === 'F12') {
        e.preventDefault();
      }
    }

    document.addEventListener('visibilitychange', onVisibilityChange);
    document.addEventListener('fullscreenchange', onFullscreenChange);
    window.addEventListener('blur',               onWindowBlur);
    document.addEventListener('contextmenu',      onContextMenu);
    document.addEventListener('copy',             onCopy);
    document.addEventListener('cut',              onCut);
    document.addEventListener('paste',            onPaste);
    document.addEventListener('keydown',          onKeyDown);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      window.removeEventListener('blur',               onWindowBlur);
      document.removeEventListener('contextmenu',      onContextMenu);
      document.removeEventListener('copy',             onCopy);
      document.removeEventListener('cut',              onCut);
      document.removeEventListener('paste',            onPaste);
      document.removeEventListener('keydown',          onKeyDown);
    };
  }, [isSubmitted, raiseFlag]);

  // ── Actions ────────────────────────────────────────────
  const selectAnswer = useCallback((questionId: string, optionId: string) => {
    if (!questionId) return;
    setAnswers(prev => {
      const next = new Map(prev);
      next.set(questionId, {
        questionId,
        selectedOptionId: optionId,
        markedForReview:  false,
        timeSpent:        0,
      });
      return next;
    });
    queueAnswerSave(questionId, optionId).catch(() => {});
  }, [queueAnswerSave]);

  const clearAnswer = useCallback((questionId: string) => {
    if (!questionId) return;
    setAnswers(prev => {
      const next = new Map(prev);
      next.delete(questionId);
      return next;
    });
    queueAnswerSave(questionId, null).catch(() => {});
  }, [queueAnswerSave]);

  const goToQuestion = useCallback((index: number) => {
    setCurrentIndex(index);
  }, []);

  const updateFaceStatus = useCallback((status: ProctorStatus['faceDetected'], flagType?: FlagType, description?: string) => {
    setProctorStatus(prev => {
      if (prev.faceDetected === status && !flagType) return prev;
      const penalty = status === 'flag' ? 10 : status === 'warn' ? 5 : 0;
      return {
        ...prev,
        faceDetected: status,
        flagCount: flagType ? prev.flagCount + 1 : prev.flagCount,
        integrityScore: Math.max(0, prev.integrityScore - penalty),
      };
    });
    if (flagType && description) {
      raiseFlag(flagType, description, status === 'flag' ? 'high' : 'medium');
    }
  }, [raiseFlag]);

  const updateEyeStatus = useCallback((status: ProctorStatus['eyeContact'], flagType?: FlagType, description?: string) => {
    setProctorStatus(prev => {
      if (prev.eyeContact === status && !flagType) return prev;
      const penalty = flagType ? (status === 'flag' ? 8 : 4) : 0;
      return {
        ...prev,
        eyeContact: status,
        flagCount: flagType ? prev.flagCount + 1 : prev.flagCount,
        integrityScore: Math.max(0, prev.integrityScore - penalty),
      };
    });
    if (flagType && description) {
      raiseFlag(flagType, description, status === 'flag' ? 'medium' : 'low');
    }
  }, [raiseFlag]);

  const updateAudioStatus = useCallback((status: ProctorStatus['audioNormal'], flagType?: FlagType, description?: string) => {
    setProctorStatus(prev => {
      if (prev.audioNormal === status && !flagType) return prev;
      const penalty = flagType ? 8 : 0;
      return {
        ...prev,
        audioNormal: status,
        flagCount: flagType ? prev.flagCount + 1 : prev.flagCount,
        integrityScore: Math.max(0, prev.integrityScore - penalty),
      };
    });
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
    tabSwitches, selectAnswer, clearAnswer,
    goToQuestion, submitExam, raiseFlag,
    updateFaceStatus, updateEyeStatus, updateAudioStatus,
  };
}
