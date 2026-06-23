import { useState, useEffect, useCallback } from 'react';
import { socketService }   from '../services/socketService';
import type { ProctorStatus, ProctoringFlag } from '../types';

interface StudentSession {
  studentId:  string;
  name:       string;
  status:     ProctorStatus;
  joinedAt:   Date;
  lastSeen:   Date;
  flags:      ProctoringFlag[];
  isActive:   boolean;
}

interface UseProctorReturn {
  sessions:    Map<string, StudentSession>;
  recentFlags: Array<ProctoringFlag & { studentName: string }>;
  warnStudent: (studentId: string, message: string) => void;
  terminate:   (studentId: string, reason: string) => void;
  totalActive: number;
  totalFlagged: number;
}

export function useProctor(examId: string): UseProctorReturn {
  const [sessions,    setSessions]    = useState<Map<string, StudentSession>>(new Map());
  const [recentFlags, setRecentFlags] = useState<Array<ProctoringFlag & { studentName: string }>>([]);

  useEffect(() => {
    socketService.connect();
    socketService.joinProctorRoom(examId);

    // Snapshot of all current students
    socketService.onSnapshot((snapshot) => {
      setSessions(prev => {
        const next = new Map(prev);
        Object.entries(snapshot).forEach(([sid, status]) => {
          if (next.has(sid)) next.get(sid)!.status = status;
        });
        return next;
      });
    });

    socketService.onStudentJoin(({ studentId, name }) => {
      setSessions(prev => {
        const next = new Map(prev);
        next.set(studentId, {
          studentId, name,
          status: { faceDetected:'ok', eyeContact:'ok', audioNormal:'ok', tabFocus:'ok', flagCount:0, integrityScore:100 },
          joinedAt: new Date(), lastSeen: new Date(), flags: [], isActive: true,
        });
        return next;
      });
    });

    socketService.onStudentLeave(({ studentId }) => {
      setSessions(prev => {
        const next = new Map(prev);
        const s = next.get(studentId);
        if (s) next.set(studentId, { ...s, isActive: false });
        return next;
      });
    });

    socketService.onProctorUpdate(({ studentId, name, status }) => {
      setSessions(prev => {
        const next = new Map(prev);
        const existing = next.get(studentId) || {
          studentId, name, status,
          joinedAt: new Date(), lastSeen: new Date(), flags: [], isActive: true,
        };
        next.set(studentId, { ...existing, status, lastSeen: new Date() });
        return next;
      });
    });

    socketService.onFlag(({ studentId, name, flag }) => {
      setSessions(prev => {
        const next = new Map(prev);
        const s = next.get(studentId);
        if (s) next.set(studentId, { ...s, flags: [...s.flags, flag as ProctoringFlag] });
        return next;
      });
      setRecentFlags(prev => [
        { ...(flag as ProctoringFlag), studentName: name },
        ...prev.slice(0, 49),
      ]);
    });

    return () => {
      socketService.off('proctor:snapshot');
      socketService.off('proctor:student_join');
      socketService.off('proctor:student_leave');
      socketService.off('proctor:update');
      socketService.off('proctor:flag');
    };
  }, [examId]);

  const warnStudent = useCallback((studentId: string, message: string) => {
    socketService.warnStudent(studentId, message, examId);
  }, [examId]);

  const terminate = useCallback((studentId: string, reason: string) => {
    socketService.terminateStudent(studentId, examId, reason);
    setSessions(prev => {
      const next = new Map(prev);
      const s = next.get(studentId);
      if (s) next.set(studentId, { ...s, isActive: false });
      return next;
    });
  }, [examId]);

  const totalActive  = Array.from(sessions.values()).filter(s => s.isActive).length;
  const totalFlagged = Array.from(sessions.values()).filter(s => s.flags.length > 0).length;

  return { sessions, recentFlags, warnStudent, terminate, totalActive, totalFlagged };
}
