// ═══════════════════════════════════════════════════════════
//  ExamAI Server — Express + Socket.IO + Security Middleware
// ═══════════════════════════════════════════════════════════
import 'dotenv/config';
import express from 'express';
import { createServer } from 'http';
import { Server as SocketServer } from 'socket.io';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import path from 'path';
import { fileURLToPath } from 'url';
import crypto from 'crypto';

import { connectDB }       from './utils/database.js';
import { logger }          from './utils/logger.js';
import { errorHandler, notFound } from './middleware/errorHandler.js';
import { registerSockets } from './sockets/index.js';
import { setIO }           from './utils/io.js';
import mongoose from 'mongoose';
import Exam from './models/Exam.js';

// Routes
import authRoutes    from './routes/auth.js';
import examRoutes    from './routes/exams.js';
import attemptRoutes from './routes/attempts.js';
import userRoutes    from './routes/users.js';
import resultRoutes  from './routes/results.js';
import proctorRoutes from './routes/proctor.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app        = express();
const httpServer = createServer(app);

// ── Socket.IO ─────────────────────────────────────────────
const io = new SocketServer(httpServer, {
  cors: {
    origin:      process.env.CLIENT_URL || 'http://localhost:3000',
    methods:     ['GET', 'POST'],
    credentials: true,
  },
  pingTimeout:  60000,
  pingInterval: 25000,
});
registerSockets(io);
setIO(io);           // make io available to controllers without circular import

// ── Security Middleware ───────────────────────────────────
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc:    ["'self'"],
      scriptSrc:     ["'self'"],
      styleSrc:      ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
      fontSrc:       ["'self'", 'https://fonts.gstatic.com'],
      imgSrc:        ["'self'", 'data:', 'blob:'],
      connectSrc:    ["'self'", 'wss:', 'ws:'],
      mediaSrc:      ["'self'", 'blob:'],
      frameAncestors:["'none'"],
    },
  },
  hsts:               { maxAge: 31536000, includeSubDomains: true, preload: true },
  noSniff:            true,
  referrerPolicy:     { policy: 'strict-origin-when-cross-origin' },
  crossOriginEmbedderPolicy: false,
}));

app.use(cors({
  origin:      process.env.CLIENT_URL || 'http://localhost:3000',
  credentials: true,
  methods:     ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
}));

// ── Rate Limiting ─────────────────────────────────────────
const globalLimit = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000'),
  max:      parseInt(process.env.RATE_LIMIT_MAX       || '100'),
  standardHeaders: true,
  legacyHeaders:   false,
  message: { success: false, message: 'Too many requests, please try again later.' },
});

const authLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  max:      parseInt(process.env.RATE_LIMIT_AUTH_MAX || '10'),
  message:  { success: false, message: 'Too many login attempts, please try again in 15 minutes.' },
});

app.use('/api/',      globalLimit);
app.use('/api/auth/', authLimit);

// ── General Middleware ────────────────────────────────────
app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));
app.use(morgan('combined', { stream: { write: (msg) => logger.http(msg.trim()) } }));

// Request ID for tracing
app.use((req, _res, next) => {
  req.id = req.headers['x-request-id'] || crypto.randomUUID();
  next();
});

// ── API Routes ────────────────────────────────────────────
app.use('/api/auth',     authRoutes);
app.use('/api/exams',    examRoutes);
app.use('/api/attempts', attemptRoutes);
app.use('/api/users',    userRoutes);
app.use('/api/results',  resultRoutes);
app.use('/api/proctor',  proctorRoutes);

// Health check
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString(), uptime: process.uptime() });
});

// ── Serve React Build ─────────────────────────────────────
if (process.env.NODE_ENV === 'production') {
  const clientBuild = path.join(__dirname, '../dist/client');
  app.use(express.static(clientBuild, { maxAge: '1y', etag: true }));
  app.get('*', (_req, res) => res.sendFile(path.join(clientBuild, 'index.html')));
}

// ── Error Handling ────────────────────────────────────────
app.use(notFound);
app.use(errorHandler);

// ── Start ─────────────────────────────────────────────────
const PORT = parseInt(process.env.PORT || '5000');

function listenWithFallback(port) {
  return new Promise((resolve, reject) => {
    const onError = (err) => {
      if (err && err.code === 'EADDRINUSE') {
        logger.warn(`Port ${port} in use, trying ${port + 1}`);
        httpServer.removeListener('error', onError);
        // try next port
        return listenWithFallback(port + 1).then(resolve).catch(reject);
      }
      httpServer.removeListener('error', onError);
      reject(err);
    };

    httpServer.once('error', onError);
    httpServer.listen(port, () => {
      httpServer.removeListener('error', onError);
      logger.info(`🚀 Server running on http://localhost:${port}`);
      logger.info(`📡 Socket.IO ready`);
      logger.info(`🌍 Environment: ${process.env.NODE_ENV}`);
      resolve(port);
    });
  });
}

async function start() {
  try {
    const mongoReady = await connectDB();

    if (mongoReady) {
      try {
        const count = await Exam.countDocuments();
        if (count === 0) {
          await Exam.create({
            title: 'Demo Exam — General Knowledge',
            subject: 'General',
            grade: 'Demo',
            duration: 30,
            passingMarks: 10,
            scheduledAt: new Date(Date.now() - 1000 * 60),
            endsAt: new Date(Date.now() + 1000 * 60 * 60),
            status: 'live',
            questions: [
              { text: 'What is 2 + 2?', marks: 2, options: [ { text: '3' }, { text: '4', isCorrect: true }, { text: '5' }, { text: '22' } ] },
              { text: 'Which planet is known as the Red Planet?', marks: 2, options: [ { text: 'Earth' }, { text: 'Mars', isCorrect: true }, { text: 'Venus' }, { text: 'Jupiter' } ] },
            ],
            createdBy: new mongoose.Types.ObjectId(),
          });
          logger.info('Created demo exam');
        }
      } catch (e) {
        logger.warn('Seeding demo exam failed:', e);
      }
    } else {
      logger.warn('Running with demo-only exam data because MongoDB is unavailable.');
    }

    await listenWithFallback(PORT);
  } catch (err) {
    logger.error('Failed to start server:', err);
    process.exit(1);
  }
}

start();

// io is accessible via server/utils/io.js → getIO()
