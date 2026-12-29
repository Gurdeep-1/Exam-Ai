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
    if (!examId) return;
    const socket = socketService.connect();
    const joinRoom = () => socketService.joinProctorRoom(examId);
    socket.on('connect', joinRoom);
    if (socket.connected) joinRoom();

    // Snapshot of all current students
    socketService.onSnapshot((snapshot) => {
      setSessions(prev => {
        const next = new Map(prev);
        Object.entries(snapshot).forEach(([sid, entry]) => {
          const raw = entry as ProctorStatus & { name?: string; lastSeen?: string };
          const existing = next.get(sid);
          const cleanStatus: ProctorStatus = {
            faceDetected: raw.faceDetected ?? 'ok',
            eyeContact: raw.eyeContact ?? 'ok',
            audioNormal: raw.audioNormal ?? 'ok',
            tabFocus: raw.tabFocus ?? 'ok',
            flagCount: raw.flagCount ?? 0,
            integrityScore: raw.integrityScore ?? 100,
          };
          if (existing) {
            next.set(sid, {
              ...existing,
              name: raw.name || existing.name,
              status: cleanStatus,
              lastSeen: raw.lastSeen ? new Date(raw.lastSeen) : new Date(),
              isActive: true,
            });
          } else {
            next.set(sid, {
              studentId: sid,
              name: raw.name || sid,
              status: cleanStatus,
              joinedAt: raw.lastSeen ? new Date(raw.lastSeen) : new Date(),
              lastSeen: raw.lastSeen ? new Date(raw.lastSeen) : new Date(),
              flags: [],
              isActive: true,
            });
          }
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
      socket.off('connect', joinRoom);
      socketService.disconnect();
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
