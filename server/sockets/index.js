// ═══════════════════════════════════════════════════════════
//  Socket.IO — Real-time Proctoring & Exam Events
// ═══════════════════════════════════════════════════════════
import jwt    from 'jsonwebtoken';
import { logger } from '../utils/logger.js';

const JWT_SECRET = process.env.JWT_SECRET || 'examai_dev_secret';

// Track active sessions: examId → Set<socketId>
const examRooms   = new Map();
// Track student statuses: studentId → ProctorStatus
const studentStatuses = new Map();

export function registerSockets(io) {

  // ── Auth middleware for every socket connection ──────────
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.slice(7);
    if (!token) return next(new Error('Authentication required'));
    try {
      socket.user = jwt.verify(token, JWT_SECRET);
      next();
    } catch {
      next(new Error('Invalid token'));
    }
  });

  io.on('connection', (socket) => {
    const { id: userId, name, role } = socket.user;
    logger.info(`Socket connected: ${name} (${role}) [${socket.id}]`);

    // ── STUDENT EVENTS ─────────────────────────────────────
    if (role === 'student') {

      // Join an exam room
      socket.on('exam:join', ({ examId, attemptId }) => {
        const room = `exam:${examId}`;
        socket.join(room);
        socket.join(`student:${userId}`);

        if (!examRooms.has(examId)) examRooms.set(examId, new Set());
        examRooms.get(examId).add(socket.id);

        logger.info(`Student ${name} joined exam ${examId}`);

        // Notify admins
        socket.to(`admin:${examId}`).emit('proctor:student_join', {
          studentId: userId, name, examId, attemptId, timestamp: new Date(),
        });
      });

      // Proctor heartbeat (sent every 5 seconds by client)
      socket.on('proctor:heartbeat', ({ attemptId, status }) => {
        studentStatuses.set(userId, { ...status, lastSeen: new Date() });
        // Relay to admins watching this exam
        socket.rooms.forEach(room => {
          if (room.startsWith('exam:')) {
            const examId = room.slice(5);
            socket.to(`admin:${examId}`).emit('proctor:update', {
              studentId: userId, name, status, timestamp: new Date(),
            });
          }
        });
      });

      // Flag raised by AI on client
      socket.on('proctor:flag', ({ examId, attemptId, flag }) => {
        logger.warn(`Flag raised: ${name} — ${flag.type} (${flag.severity})`);
        socket.to(`admin:${examId}`).emit('proctor:flag', {
          studentId: userId, name, examId, attemptId, flag, timestamp: new Date(),
        });
      });

      // Student submitted
      socket.on('exam:submit', ({ examId, attemptId, score }) => {
        socket.to(`admin:${examId}`).emit('exam:student_submit', {
          studentId: userId, name, examId, attemptId, score, timestamp: new Date(),
        });
        logger.info(`Exam submitted: ${name} — score ${score}`);
      });
    }

    // ── ADMIN EVENTS ───────────────────────────────────────
    if (role === 'admin' || role === 'superadmin') {

      // Admin joins proctor view for an exam
      socket.on('proctor:join', ({ examId }) => {
        socket.join(`admin:${examId}`);
        logger.info(`Admin ${name} watching exam ${examId}`);

        // Send current snapshot of all student statuses
        const snapshot = {};
        studentStatuses.forEach((status, studentId) => {
          snapshot[studentId] = status;
        });
        socket.emit('proctor:snapshot', { examId, snapshot });
      });

      // Admin sends warning to a student
      socket.on('admin:warn_student', ({ studentId, message, examId }) => {
        io.to(`student:${studentId}`).emit('proctor:warning', {
          message: message || 'Warning: Suspicious activity detected.',
          severity: 'high',
          timestamp: new Date(),
        });
        logger.warn(`Admin warned student ${studentId}: ${message}`);
      });

      // Admin terminates student's exam
      socket.on('admin:terminate', ({ studentId, examId, reason }) => {
        io.to(`student:${studentId}`).emit('exam:terminated', {
          reason: reason || 'Your exam has been terminated by the administrator.',
          timestamp: new Date(),
        });
        logger.warn(`Admin terminated exam for student ${studentId} in exam ${examId}`);
      });
    }

    // ── DISCONNECT ─────────────────────────────────────────
    socket.on('disconnect', (reason) => {
      logger.info(`Socket disconnected: ${name} [${reason}]`);
      // Clean up student from rooms
      if (role === 'student') {
        examRooms.forEach((sockets, examId) => {
          if (sockets.delete(socket.id)) {
            socket.to(`admin:${examId}`).emit('proctor:student_leave', {
              studentId: userId, name, timestamp: new Date(),
            });
          }
        });
        studentStatuses.delete(userId);
      }
    });
  });
}
