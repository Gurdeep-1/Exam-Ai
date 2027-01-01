import { isDemo } from '../demo/mode';
import { io, Socket } from 'socket.io-client';
import { backendOrigin } from './backendReady';
import { tokenStorage } from '../utils/tokenStorage';
import type { ProctorStatus, ProctoringFlag } from '../types';

import { socket, connectSocket, disconnectSocket } from './socketSession';

export function openSocket(): Socket {
  if (isDemo) throw new Error('Live connections are disabled in the demo.');
  const client = io(backendOrigin || window.location.origin, {
    auth: (cb) => cb({ token: tokenStorage.get()?.token }),
    transports: ['websocket', 'polling'],
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
  });

  const debug = (import.meta as { env?: { DEV?: boolean } }).env?.DEV ?? false;
  client.on('connect', () => debug && console.info('[Socket] Connected'));
  client.on('disconnect', (reason) => {
    if (reason === 'io server disconnect' && tokenStorage.get()) client.connect();
  });
  client.on('connect_error', (e) => console.error('[Socket] Error:', e.message));

  return client;
}

export const socketService = {
  connect(): Socket {
    return connectSocket(openSocket);
  },

  disconnect: disconnectSocket,

  // ── Student ──────────────────────────────────
  joinExam(examId: string, attemptId: string, status: ProctorStatus): void {
    socket?.emit('exam:join', { examId, attemptId, status });
  },

  sendHeartbeat(attemptId: string, status: ProctorStatus): void {
    socket?.emit('proctor:heartbeat', { attemptId, status });
  },

  sendFlag(examId: string, attemptId: string, flag: Partial<ProctoringFlag>): void {
    socket?.emit('proctor:flag', { examId, attemptId, flag });
  },

  submitExam(examId: string, attemptId: string, score: number): void {
    socket?.emit('exam:submit', { examId, attemptId, score });
  },

  onWarning(cb: (data: { message: string; severity: string }) => void): void {
    socket?.on('proctor:warning', cb);
  },

  onTerminated(cb: (data: { reason: string }) => void): void {
    socket?.on('exam:terminated', cb);
  },

  // ── Admin ─────────────────────────────────────
  joinProctorRoom(examId: string): void {
    socket?.emit('proctor:join', { examId });
  },

  warnStudent(studentId: string, message: string, examId: string): void {
    socket?.emit('admin:warn_student', { studentId, message, examId });
  },

  terminateStudent(studentId: string, examId: string, reason: string): void {
    socket?.emit('admin:terminate', { studentId, examId, reason });
  },

  onProctorUpdate(cb: (data: { studentId: string; name: string; status: ProctorStatus }) => void): void {
    socket?.on('proctor:update', cb);
  },

  onStudentJoin(cb: (data: { studentId: string; name: string; status: ProctorStatus }) => void): void {
    socket?.on('proctor:student_join', cb);
  },

  onStudentLeave(cb: (data: { studentId: string; name: string }) => void): void {
    socket?.on('proctor:student_leave', cb);
  },

  onFlag(cb: (data: { studentId: string; name: string; flag: ProctoringFlag }) => void): void {
    socket?.on('proctor:flag', cb);
  },

  onSnapshot(cb: (data: Record<string, ProctorStatus>) => void): void {
    socket?.on('proctor:snapshot', (d) => cb(d.snapshot));
  },

  off(event: string): void {
    socket?.off(event);
  },

  getSocket(): Socket | null {
    return socket;
  },
};
