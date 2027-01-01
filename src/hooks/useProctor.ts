import { isDemo } from '../demo/mode';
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
  connected: boolean;
  sessions:    Map<string, StudentSession>;
  recentFlags: Array<ProctoringFlag & { studentName: string }>;
  warnStudent: (studentId: string, message: string) => void;
  terminate:   (studentId: string, reason: string) => void;
  totalActive: number;
  totalFlagged: number;
}

export function useProctor(examId: string): UseProctorReturn {
  const [connected, setConnected] = useState(false);
  const [sessions,    setSessions]    = useState<Map<string, StudentSession>>(new Map());
  const [recentFlags, setRecentFlags] = useState<Array<ProctoringFlag & { studentName: string }>>([]);

  useEffect(() => {
    setSessions(new Map());
    setRecentFlags([]);
    setConnected(false);
    if (!examId) return;
    if (isDemo) {
      let active = true;
      const refresh = async () => {
        const { demo } = await import('../demo/data');
        if (!active) return;
        const next = new Map<string, StudentSession>();
        for (const a of demo.attempts) {
          if (a.examId !== examId || a.status !== 'in_progress') continue;
          const name = demo.students.find(s => s.id === a.studentId)?.name ?? a.studentId;
          next.set(a.studentId, {
            studentId: a.studentId, name, flags: a.flags, joinedAt: new Date(a.startedAt), lastSeen: new Date(), isActive: true,
            status: {
              faceDetected: a.flags.some(f => f.type === 'multiple_faces') ? 'flag' : a.flags.some(f => f.type === 'no_face') ? 'warn' : 'off',
              eyeContact: 'off', audioNormal: a.flags.some(f => f.type === 'audio_spike') ? 'warn' : 'off',
              tabFocus: a.flags.some(f => f.type === 'tab_switch') ? 'warn' : 'ok',
              flagCount: a.flags.length, integrityScore: Math.max(0, 100 - a.flags.length * 10) },
          });
        }
        setSessions(next);
      };
      void refresh();
      window.addEventListener('examai:demo-sessions', refresh);
      return () => { active = false; window.removeEventListener('examai:demo-sessions', refresh); };
    }
    const socket = socketService.connect();
    const joinRoom = () => socketService.joinProctorRoom(examId);
    socket.on('connect', joinRoom);
    const disconnected = () => {
      setConnected(false);
      setSessions(new Map());
    };
    socket.on('disconnect', disconnected);
    if (socket.connected) joinRoom();

    // Snapshot of all current students
    socketService.onSnapshot((snapshot) => {
      setConnected(true);
      setSessions(prev => {
        const next = new Map<string, StudentSession>();
        Object.entries(snapshot).forEach(([sid, entry]) => {
          const raw = entry as ProctorStatus & { name?: string; lastSeen?: string };
          const existing = prev.get(sid);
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

    socketService.onStudentJoin(({ studentId, name, status }) => {
      setSessions(prev => {
        const next = new Map(prev);
        next.set(studentId, {
          studentId, name,
          status,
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
        ...prev,
      ]);
    });

    return () => {
      socket.off('connect', joinRoom);
      socket.off('disconnect', disconnected);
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
  const totalFlagged = Array.from(sessions.values()).filter(s => s.isActive && (s.status.flagCount > 0 || s.flags.length > 0)).length;

  return { connected, sessions, recentFlags, warnStudent, terminate, totalActive, totalFlagged };
}
