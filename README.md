# ExamAI — Secure Online Examination Platform

A full-stack examination system with live AI proctoring, real-time monitoring, role-based access control, and instant auto-grading.

---

## Tech Stack

| Layer        | Technology |
|--------------|-----------|
| Frontend     | React 18, TypeScript, Vite, Tailwind CSS |
| AI Proctoring| TensorFlow.js, BlazeFace, Web Audio API |
| Routing      | React Router v6 (protected routes per role) |
| Backend      | FastAPI (Python 3.9+, Uvicorn ASGI) |
| Real-time    | Socket.IO (`python-socketio` + `socket.io-client`) |
| Auth         | JWT (access + refresh tokens, memory-only access token) |
| Database     | MongoDB + Motor + Beanie ODM |
| Security     | Security headers, CORS, SlowAPI rate limiting, bcrypt, Pydantic validation |
| Logging      | Structlog (JSON file + console logs) |
| Icons/Charts | Lucide React, Recharts |

---

## Project Structure

```
examai-pro/
├── index.html                      # Vite entry
├── package.json
├── vite.config.ts                  # Aliases, proxy (/api, /socket.io -> :5001), chunks
├── tailwind.config.js
├── tsconfig.json
│
├── backend/                        # Python / FastAPI backend
│   ├── main.py                     # App bootstrap, middleware, lifespan, SPA serving
│   ├── requirements.txt
│   ├── tests/                      # FastAPI integration tests
│   └── app/
│       ├── config.py               # Pydantic settings (.env)
│       ├── database.py             # Async Motor + Beanie connection
│       ├── logger.py               # Structlog setup
│       ├── socket_manager.py       # Socket.IO real-time events + flag persistence
│       ├── middleware/auth.py      # JWT verify + role guards
│       ├── models/                 # Beanie documents (User, Exam, Attempt, Settings)
│       ├── schemas/                # CamelCase-compatible Pydantic schemas
│       ├── routers/                # FastAPI routers (auth, exams, attempts, results, proctor, users, settings)
│       ├── controllers/            # Business logic
│       └── utils/                  # Shared backend helpers
│
└── src/                            # React frontend
    ├── main.tsx
    ├── App.tsx
    ├── types/index.ts
    ├── context/AuthContext.tsx
    ├── services/                   # api, authService, examService, attemptService, resultService, proctorService, userService, settingsService, socketService
    ├── hooks/                      # useExam, useProctor
    ├── utils/tokenStorage.ts
    ├── components/shared/
    └── pages/
        ├── HomePage.tsx
        ├── LoginPage.tsx
        ├── InstructionsPage.tsx
        ├── NotFoundPage.tsx
        ├── admin/                  # AdminLayout, Dashboard, Exams, StudentsPage, ProctorPage, ResultsPage, SettingsPage
        └── student/                # StudentDashboard, ExamPage, ResultPage
```

---

## Getting Started

### Prerequisites
- Node.js 18+
- Python 3.9+
- MongoDB 6+ (local or MongoDB Atlas)

### Setup

```bash
# 1. Install frontend dependencies
npm install

# 2. Set up Python backend virtual environment
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cd ..

# 3. Configure environment
cp .env.example .env
# Edit .env — set MONGODB_URI, JWT_SECRET, JWT_REFRESH_SECRET,
# BOOTSTRAP_ADMIN_NAME, BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_PASSWORD

# 4. Run in development (React + FastAPI concurrently)
npm run dev
```

- **Client** → http://localhost:3000
- **Server** → http://localhost:5001
- **API**    → http://localhost:5001/api
- **Docs**   → http://localhost:5001/api/docs

### First Administrator

Set `BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ADMIN_EMAIL`, and `BOOTSTRAP_ADMIN_PASSWORD` in `.env` before starting with an empty database. The backend creates this administrator once. Admins can create student accounts from the Students page.

---

## Testing

```bash
npm run lint           # ESLint
npm run client:build   # TypeScript + Vite production build
npx vitest run         # Frontend unit tests
npm run test:backend   # FastAPI integration tests
```
