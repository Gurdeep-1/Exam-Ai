import { useState, useEffect, useCallback, useRef } from 'react';
import type { Exam, Answer, ProctorStatus, FlagType } from '../types';
import { socketService }  from '../services/socketService';
import { examService }    from '../services/examService';
import { attemptService } from '../services/attemptService';

interface UseExamReturn {
  exam:           Exam | null;
  answers:        Map<string, Answer>;
  currentIndex:   number;
  timeRemaining:  number;
  proctorStatus:  ProctorStatus;
  isSubmitted:    boolean;
  isLoading:      boolean;
  error:          string | null;
  tabSwitches:    number;
  selectAnswer:   (questionId: string, optionId: string) => void;
  clearAnswer:    (questionId: string) => void;
  goToQuestion:   (index: number) => void;
  submitExam:     () => Promise<void>;
  raiseFlag:      (type: FlagType, description: string) => void;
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

  const timerRef       = useRef<ReturnType<typeof setInterval>>();
  const heartbeatRef   = useRef<ReturnType<typeof setInterval>>();
  const tabSwitchCount = useRef(0);

  // ── Load exam ──────────────────────────────────────────
  useEffect(() => {
    examService.getExamForStudent(examId)
      .then((e) => {
        setExam(e as unknown as Exam);
        setTimeRemaining(e.duration * 60);
        setIsLoading(false);
      })
      .catch((err) => { setError(err.message); setIsLoading(false); });
  }, [examId]);

  // ── Socket + timer setup ───────────────────────────────
  useEffect(() => {
    if (!exam) return;

    // Connect and join
    socketService.connect();
    socketService.joinExam(examId, attemptId);

    // Listen for admin warnings
    socketService.onWarning(({ message }) => {
      // Surface warning to UI via proctorStatus
      setProctorStatus(s => ({ ...s, flagCount: s.flagCount + 1, integrityScore: Math.max(0, s.integrityScore - 10) }));
      window.dispatchEvent(new CustomEvent('proctor:alert', { detail: message }));
    });

    // Listen for termination
    socketService.onTerminated(({ reason }) => {
      setIsSubmitted(true);
      window.dispatchEvent(new CustomEvent('proctor:terminated', { detail: reason }));
    });

    // Timer
    timerRef.current = setInterval(() => {
      setTimeRemaining(t => {
        if (t <= 1) { clearInterval(timerRef.current); handleAutoSubmit(); return 0; }
        return t - 1;
      });
    }, 1000);

    // Heartbeat every 5s
    heartbeatRef.current = setInterval(() => {
      setProctorStatus(s => {
        socketService.sendHeartbeat(attemptId, s);
        return s;
      });
    }, 5000);

    return () => {
      clearInterval(timerRef.current);
      clearInterval(heartbeatRef.current);
      socketService.off('proctor:warning');
      socketService.off('exam:terminated');
    };
  }, [exam, examId, attemptId]);

  // ── Security: Tab switch detection ────────────────────
  useEffect(() => {
    function onVisibilityChange() {
      if (document.hidden && !isSubmitted) {
        tabSwitchCount.current++;
        setTabSwitches(tabSwitchCount.current);
        setProctorStatus(s => ({
          ...s,
          tabFocus: tabSwitchCount.current >= 3 ? 'flag' : 'warn',
          flagCount: s.flagCount + 1,
          integrityScore: Math.max(0, s.integrityScore - 15),
        }));
        raiseFlag('tab_switch', `Tab switch detected (${tabSwitchCount.current}×)`);
      }
    }

    function onContextMenu(e: MouseEvent) { e.preventDefault(); }
    function onCopy(e: ClipboardEvent)    { e.preventDefault(); raiseFlag('copy_attempt', 'Copy attempt'); }
    function onKeyDown(e: KeyboardEvent) {
      const block = (e.ctrlKey || e.metaKey) && ['c','v','a','u','s','p'].includes(e.key.toLowerCase());
      if (block || e.key === 'F12') { e.preventDefault(); }
    }

    document.addEventListener('visibilitychange', onVisibilityChange);
    document.addEventListener('contextmenu',      onContextMenu);
    document.addEventListener('copy',             onCopy);
    document.addEventListener('keydown',          onKeyDown);

    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      document.removeEventListener('contextmenu',      onContextMenu);
      document.removeEventListener('copy',             onCopy);
      document.removeEventListener('keydown',          onKeyDown);
    };
  }, [isSubmitted]);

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
    attemptService.saveAnswer(attemptId, { questionId, selectedOptionId: optionId }).catch(() => {});
  }, [attemptId]);

  const clearAnswer = useCallback((questionId: string) => {
    if (!questionId) return;
    setAnswers(prev => {
      const next = new Map(prev);
      next.set(questionId, { ...next.get(questionId)!, selectedOptionId: null });
      return next;
    });
    attemptService.saveAnswer(attemptId, { questionId, selectedOptionId: null }).catch(() => {});
  }, [attemptId]);

  const goToQuestion = useCallback((index: number) => {
    setCurrentIndex(index);
  }, []);

  const raiseFlag = useCallback((type: FlagType, description: string) => {
    socketService.sendFlag(examId, attemptId, {
      type, description, severity: 'medium', timestamp: new Date(),
    });
  }, [examId, attemptId]);

  const handleAutoSubmit = useCallback(async () => {
    if (isSubmitted) return;
    setIsSubmitted(true);
    clearInterval(timerRef.current);
    socketService.submitExam(examId, attemptId, 0);
  }, [isSubmitted, examId, attemptId]);

  const submitExam = useCallback(async () => {
    if (isSubmitted) return;
    setIsSubmitted(true);
    clearInterval(timerRef.current);
    socketService.submitExam(examId, attemptId, answers.size);
  }, [isSubmitted, examId, attemptId, answers]);

  return {
    exam, answers, currentIndex, timeRemaining,
    proctorStatus, isSubmitted, isLoading, error,
    tabSwitches, selectAnswer, clearAnswer,
    goToQuestion, submitExam, raiseFlag,
  };
}
