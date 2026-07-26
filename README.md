# ExamAI — Secure Online Examination Platform

A production-grade, full-stack examination system with AI proctoring, real-time monitoring, role-based access control, and instant auto-grading.
# Project Link - https://exam-ai-2-r100.onrender.com

---

## Tech Stack

| Layer        | Technology |
|--------------|-----------|
| Frontend     | React 18, TypeScript, Vite, Tailwind CSS |
| State        | Zustand, React Query, React Hook Form, Zod |
| Routing      | React Router v6 (protected routes per role) |
| Backend      | Express.js (Node 22) |
| Real-time    | Socket.IO (live proctoring events) |
| Auth         | JWT (access + refresh tokens, memory-only storage) |
| Database     | MongoDB + Mongoose |
| Security     | Helmet, CORS, Rate Limiting, bcrypt, input validation |
| Logging      | Winston (file + console, rotating logs) |
| Icons        | Lucide React |
| Charts       | Recharts |

---

## Project Structure

```
examai-pro/
├── index.html                      # Vite entry
├── package.json
├── vite.config.ts                  # Aliases, proxy, code splitting
├── tailwind.config.js              # Custom tokens
├── tsconfig.json
│
├── server/                         # Express backend
│   ├── index.js                    # App bootstrap, middleware, routes
│   ├── sockets/index.js            # Socket.IO real-time events
│   ├── models/
│   │   ├── User.js                 # Mongoose user schema
│   │   ├── Exam.js                 # Exam + questions schema
│   │   └── Attempt.js             # Student attempt + auto-grading
│   ├── routes/
│   │   ├── auth.js                 # Login, register, refresh, me
│   │   ├── exams.js                # Exam CRUD + question management
│   │   ├── attempts.js             # Start, answer, submit
│   │   ├── results.js              # Results, stats, review
│   │   ├── proctor.js              # Flags, warnings, terminate
│   │   └── users.js                # User management (admin)
│   ├── controllers/                # Business logic (one per resource)
│   ├── middleware/
│   │   ├── auth.js                 # JWT verify + role guards
│   │   ├── errorHandler.js         # Centralized error handling
│   │   └── validate.js             # express-validator result handler
│   └── utils/
│       ├── database.js             # MongoDB connection
│       └── logger.js               # Winston logger
│
└── src/                            # React frontend
    ├── main.tsx                    # React root
    ├── App.tsx                     # Router + protected routes
    ├── index.css                   # Tailwind + custom utilities
    ├── types/index.ts              # All shared TypeScript interfaces
    ├── context/
    │   └── AuthContext.tsx         # Auth state, JWT refresh, roles
    ├── services/
    │   ├── api.ts                  # Axios instance + interceptors
    │   ├── authService.ts          # Auth API calls
    │   ├── examService.ts          # Exam API calls
    │   └── socketService.ts        # Socket.IO client (typed)
    ├── hooks/
    │   ├── useExam.ts              # Student exam state + security
    │   └── useProctor.ts           # Admin real-time proctoring state
    ├── utils/
    │   └── tokenStorage.ts         # Secure memory-only token storage
    ├── components/shared/
    │   ├── Button.tsx              # Polymorphic button component
    │   ├── Badge.tsx               # Status chips
    │   ├── Modal.tsx               # Accessible dialog
    │   ├── Toast.tsx               # Toast notification system
    │   └── LoadingScreen.tsx       # Full-page loader
    └── pages/
        ├── HomePage.tsx            # Public landing page
        ├── LoginPage.tsx           # Student/Admin login with tabs
        ├── InstructionsPage.tsx    # Pre-exam camera check + rules
        ├── NotFoundPage.tsx        # 404 / unauthorized
        ├── admin/
        │   ├── AdminLayout.tsx     # Sidebar + header shell
        │   ├── Dashboard.tsx       # Stats, exam table, flag alerts, chart
        │   ├── ExamsPage.tsx       # Exam list + create/edit modal
        │   ├── StudentsPage.tsx    # Student table + profile modal
        │   ├── ProctorPage.tsx     # Live feeds + AI log + detail overlay
        │   ├── ResultsPage.tsx     # Leaderboard + distribution + q-analysis
        │   └── SettingsPage.tsx    # Toggle switches for proctoring config
        └── student/
            ├── ExamPage.tsx        # Full exam interface + security hooks
            └── ResultPage.tsx      # Score ring + answer review
```

---

## Getting Started

### Prerequisites
- Node.js 18+
- MongoDB (local or Atlas)

### Setup

```bash
# 1. Clone and install
git clone https://github.com/your-org/examai-pro
cd examai-pro
npm install

# 2. Configure environment
cp .env.example .env
# Edit .env — set MONGODB_URI, JWT_SECRET, JWT_REFRESH_SECRET

# 3. Run in development (client + server concurrently)
npm run dev
```

- **Client** → http://localhost:3000
- **Server** → http://localhost:5000
- **API**    → http://localhost:5000/api

### Demo Credentials

| Role  | Email | Password |
|-------|-------|----------|
| Admin | admin@examai.in | Admin@123 |
| Student | aditya@student.examai.in | Student@123 |

---

## Security Features

| Feature | Implementation |
|---------|---------------|
| JWT Auth | Access token (15m) + refresh token (7d), access token stored in memory only |
| Password hashing | bcrypt with 12 rounds |
| Rate limiting | 100 req/15min global, 10 req/15min on auth routes |
| Helmet | CSP, HSTS, X-Frame, noSniff, referrer policy |
| Input validation | express-validator on every route |
| CORS | Restricted to CLIENT_URL only |
| Role guards | JWT middleware + `authorize()` on every protected route |
| Exam security | Right-click, copy, tab-switch, F12, PrintScreen all blocked |
| Token storage | Access token in JS memory (never localStorage/cookie) |

---

## API Reference

### Auth
| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| POST | /api/auth/login | — | Login, returns token + refreshToken |
| POST | /api/auth/register | — | Register new user |
| POST | /api/auth/refresh | — | Refresh access token |
| POST | /api/auth/logout | ✓ | Invalidate session |
| GET  | /api/auth/me | ✓ | Get current user |

### Exams
| Method | Endpoint | Role | Description |
|--------|----------|------|-------------|
| GET | /api/exams | Any | List exams |
| POST | /api/exams | Admin | Create exam |
| GET | /api/exams/:id | Any | Get exam details |
| PUT | /api/exams/:id | Admin | Update exam |
| PATCH | /api/exams/:id/publish | Admin | Publish exam |
| DELETE | /api/exams/:id | Admin | Delete exam |

### Attempts
| Method | Endpoint | Role | Description |
|--------|----------|------|-------------|
| POST | /api/attempts | Student | Start exam |
| PATCH | /api/attempts/:id/answer | Student | Save answer |
| POST | /api/attempts/:id/submit | Student | Submit exam |
| GET | /api/attempts/me | Student | My attempts |

---

## Socket.IO Events

### Student → Server
| Event | Payload | Description |
|-------|---------|-------------|
| `exam:join` | `{ examId, attemptId }` | Join exam room |
| `proctor:heartbeat` | `{ attemptId, status }` | Send AI status every 5s |
| `proctor:flag` | `{ examId, flag }` | Report a violation |
| `exam:submit` | `{ examId, score }` | Notify submission |

### Server → Admin
| Event | Payload | Description |
|-------|---------|-------------|
| `proctor:student_join` | student info | Student joined |
| `proctor:update` | `{ studentId, status }` | Status heartbeat |
| `proctor:flag` | flag details | Violation detected |
| `exam:student_submit` | result info | Student submitted |

### Server → Student
| Event | Payload | Description |
|-------|---------|-------------|
| `proctor:warning` | `{ message }` | Admin warning |
| `exam:terminated` | `{ reason }` | Admin terminated exam |

---

## License
MIT
