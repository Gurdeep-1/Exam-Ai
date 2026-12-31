// ═══════════════════════════════════════════
//  ExamAI — Shared TypeScript Types
// ═══════════════════════════════════════════

// ── Auth ──────────────────────────────────
export type UserRole = 'admin' | 'student' | 'superadmin';

export interface User {
  id: string;
  name: string;
  email: string | null;
  phone?: string | null;
  authenticatorEnabled?: boolean;
  role: UserRole;
  rollNumber?: string;
  institution?: string;
  department?: string;
  semester?: string;
  className?: string;
  avatar?: string;
  createdAt: Date;
  lastLogin?: Date;
}

export interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
}

export interface LoginCredentials {
  email: string;
  password: string;
  authenticatorCode?: string;
  role: UserRole;
}

export interface AuthResponse {
  user: User;
  token: string;
  refreshToken: string;
}

// ── Exam ──────────────────────────────────
export type ExamStatus = 'draft' | 'scheduled' | 'live' | 'ended' | 'cancelled';
export type DifficultyLevel = 'easy' | 'medium' | 'hard';

export interface ExamOption {
  id: string;
  text: string;
  isCorrect: boolean;
}

export interface Question {
  id: string;
  text: string;
  options: ExamOption[];
  marks: number;
  difficulty: DifficultyLevel;
  explanation?: string;
}

export interface Exam {
  id: string;
  title: string;
  subject: string;
  grade: string;
  description?: string;
  duration: number;            // minutes
  totalMarks: number;
  passingMarks: number;
  scheduledAt: Date;
  endsAt?: Date;
  status: ExamStatus;
  questions: Question[];
  allowedStudents: string[];   // student IDs
  shuffleQuestions?: boolean;
  shuffleOptions?: boolean;
  proctorSettings: ProctorSettings;
  createdBy: string;           // admin ID
  createdAt: Date;
  updatedAt: Date;
}

export interface ExamSummary {
  id: string;
  title: string;
  subject: string;
  grade: string;
  duration: number;
  totalMarks: number;
  status: ExamStatus;
  scheduledAt: Date;
  endsAt?: Date;
  studentCount: number;
  attemptedCount: number;
  proctorSettings?: ProctorSettings;
}

// ── Proctoring ────────────────────────────
export interface ProctorSettings {
  faceDetection: boolean;
  eyeTracking: boolean;
  tabSwitchDetection: boolean;
  audioMonitoring: boolean;
  copyPasteBlocking: boolean;
  screenshotBlock: boolean;
  reviewAfterFlags?: number;
  autoDisqualifyOnFlags: number;  // 0 = disabled, n = flag count
  allowedFaces: number;           // usually 1
}

export type FlagSeverity = 'low' | 'medium' | 'high';
export type FlagType =
  | 'multiple_faces'
  | 'no_face'
  | 'tab_switch'
  | 'audio_spike'
  | 'eye_gaze'
  | 'copy_attempt'
  | 'fullscreen_exit';

export interface ProctoringFlag {
  id: string;
  attemptId: string;
  studentId: string;
  examId: string;
  type: FlagType;
  severity: FlagSeverity;
  description: string;
  timestamp: Date;
  screenshotUrl?: string;
  resolved: boolean;
}

export type ProctorCheckStatus = 'ok' | 'warn' | 'flag' | 'off' | 'pending' | 'unavailable';

export interface ProctorStatus {
  faceDetected: ProctorCheckStatus;
  eyeContact: ProctorCheckStatus;
  audioNormal: ProctorCheckStatus;
  tabFocus: ProctorCheckStatus;
  flagCount: number;
  integrityScore: number;  // 0–100
}

// ── Attempt ───────────────────────────────
export type AttemptStatus = 'not_started' | 'in_progress' | 'submitted' | 'auto_submitted' | 'disqualified';

export interface Answer {
  questionId: string;
  selectedOptionId: string | null;
  markedForReview: boolean;
  timeSpent: number;  // seconds
}

export interface ExamAttempt {
  id: string;
  examId: string;
  studentId: string;
  status: AttemptStatus;
  answers: Answer[];
  startedAt: Date;
  submittedAt?: Date;
  timeRemaining: number;
  flags: ProctoringFlag[];
  score?: number;
  percentage?: number;
  grade?: string;
  passed?: boolean;
  ipAddress?: string;
  browserInfo?: string;
}

// ── Results ───────────────────────────────
export interface QuestionResult {
  question: Question;
  selectedOption: ExamOption | null;
  correctOption: ExamOption;
  isCorrect: boolean;
  marksAwarded: number;
}

export interface ExamResult {
  attempt: ExamAttempt;
  exam: Exam;
  student: User;
  questionResults: QuestionResult[];
  score: number;
  percentage: number;
  grade: string;
  passed: boolean;
  rank?: number;
  timeTaken: number;  // minutes
}

export interface ClassResult {
  exam: ExamSummary;
  results: ExamResult[];
  stats: ExamStats;
}

export interface ExamStats {
  totalStudents: number;
  disqualified: number;
  attempted: number;
  passed: number;
  failed: number;
  avgScore: number;
  avgPercentage: number;
  highestScore: number;
  lowestScore: number;
  passRate: number;
  flaggedStudents: number;
  distribution: ScoreDistribution[];
  questionAnalysis: QuestionAnalysis[];
}

export interface ScoreDistribution {
  range: string;
  label: string;
  count: number;
  percentage: number;
}

export interface QuestionAnalysis {
  questionId: string;
  questionText: string;
  correctCount: number;
  incorrectCount: number;
  skippedCount: number;
  accuracy: number;
  difficulty: DifficultyLevel;
}

// ── API ───────────────────────────────────
export interface ApiResponse<T> {
  success: boolean;
  data: T;
  message?: string;
  errors?: Record<string, string[]>;
}

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ApiError {
  message: string;
  code: string;
  statusCode: number;
  errors?: Record<string, string[]>;
}

// ── UI ────────────────────────────────────
export interface Toast {
  id: string;
  type: 'success' | 'error' | 'warning' | 'info';
  message: string;
  duration?: number;
}

export interface ModalState {
  isOpen: boolean;
  type: string | null;
  data?: unknown;
}

export interface NavItem {
  label: string;
  path: string;
  icon: string;
  badge?: number;
  children?: NavItem[];
}

// ── Socket ────────────────────────────────
export interface SocketEvents {
  // Student → Server
  'exam:join':         { examId: string; studentId: string };
  'exam:answer':       { attemptId: string; answer: Answer };
  'proctor:heartbeat': { attemptId: string; status: ProctorStatus };

  // Server → Admin
  'proctor:flag':      ProctoringFlag;
  'proctor:update':    { studentId: string; status: ProctorStatus };
  'exam:student_join': { student: User; examId: string };
  'exam:student_submit': { studentId: string; examId: string; score: number };
}
