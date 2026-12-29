# Exam-Ai

Exam-Ai runs a React examination interface, a FastAPI API, an authenticated Socket.IO server and PostgreSQL. The API applies numbered SQL migrations from `backend/migrations` during startup and creates the first administrator in an empty user table. Questions and options belong to each exam. PostgreSQL stores them as JSONB. Attempts reference both the student and the exam, and updates to the same attempt take a row lock.

## Local development

Use Node.js 22, Python 3.12 or later, and PostgreSQL 17. Run the commands from the directory containing `package.json`. On macOS and Linux the npm server scripts use `backend/venv/bin/python`. Windows users can use WSL or use the Docker setup below.

1. Start PostgreSQL. As a PostgreSQL administrator, create a login and two databases. Choose a random password when prompted. A hexadecimal password can be used directly in a connection URL.

   ```sh
   createuser --pwprompt examai
   createdb --owner=examai examai
   createdb --owner=examai examai_test
   ```

2. Install dependencies.

   ```sh
   npm ci
   python3 -m venv backend/venv
   backend/venv/bin/python -m pip install -r backend/requirements.txt
   ```

3. For a fresh checkout, copy `.env.example` to `.env`. Set `DATABASE_URL` to `postgresql://examai:PASSWORD@127.0.0.1:5432/examai`. Set `TEST_DATABASE_URL` to the corresponding URL ending in `/examai_test`. Percent-encode reserved characters in URL passwords. Use the database owner so startup can create tables.
4. Set `JWT_SECRET` and `JWT_REFRESH_SECRET` to two different hexadecimal values of at least 32 characters each. Run `openssl rand -hex 32` twice. Set `BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD`. Keep the environment file private. The bootstrap values are used only for initial account creation.
5. Run `npm run dev`. Open [the frontend](http://localhost:3000) and sign in with the bootstrap account using the admin role. Vite proxies API and Socket.IO traffic to port 5001. Check [database health](http://localhost:3000/api/health) and [development API docs](http://localhost:5001/api/docs).

### Verification

```sh
npm run lint
npm test -- --run
npm run client:build
npm run test:backend
```

The backend suite creates and removes its own schema in the configured test database. It exercises authentication, exam creation and publication, student attempts, grading, result retrieval and settings. For a browser acceptance test, create a student and publish a short exam. Use a second browser profile for the student, grant camera and microphone access, answer a question, reload, submit, and compare the student score with the admin results. Open the admin proctor view during the exam to check the live connection.

## Local Docker deployment

Install Docker with the Compose plugin and start its engine. The app container serves the built frontend, API and Socket.IO on one origin. The database uses a named volume.

1. Create `.env` as described above. Set `POSTGRES_PASSWORD` to a random hexadecimal password, for example the output of `openssl rand -hex 24`. Configure the two JWT keys and the bootstrap administrator. Compose supplies the internal database URL using the service name `db`.
2. Run the stack and check startup.

   ```sh
   docker compose up --build -d
   docker compose ps
   docker compose logs --tail=50 app
   curl --fail http://localhost:8080/api/health
   ```

3. Open [the Docker app](http://localhost:8080). Use `docker compose down` to stop it while keeping the database volume. PostgreSQL reads its initial password on first volume creation. For an existing volume, rotate the role password in PostgreSQL and update the environment together.

## Vercel frontend with Render API and PostgreSQL

Use the directory containing `package.json` as the frontend project root. If your Git repository contains an enclosing directory, include it when setting each service's root directory.

1. Create a **Render PostgreSQL** database and a **Render Web Service** in the same region. Choose an always-on web instance for live exams and a database plan with backups appropriate to your retention requirements.
2. For the web service select the Python runtime and set the root directory to `backend`. Use `pip install -r requirements.txt` as the build command and `uvicorn main:socket_app --host 0.0.0.0 --port $PORT` as the start command. Set `PYTHON_VERSION` to a supported Python 3.12 patch release. Use one instance and one worker because live proctor rooms and presence are held in process memory.
3. Set `DATABASE_URL` to the internal Render PostgreSQL connection string. Set `NODE_ENV=production`, both private JWT secrets, and the three bootstrap values. Set `CLIENT_URL` to your exact Vercel production origin, including `https://` and without a trailing slash. Use `/api/health` as the Render health check. Deploy and confirm the response reports a connected database.
4. Import the repository into **Vercel** using the Vite preset. The included `vercel.json` selects `npm ci`, `npm run client:build`, `dist/client`, and SPA rewrites for deep links. Set the public build variable `VITE_BACKEND_URL` to the Render HTTPS service origin without an `/api` suffix. Keep database passwords and JWT secrets on Render. Deploy or rebuild Vercel after changing its build variable.
5. From the final Vercel domain, test login, a page reload on a nested route, and the two-browser exam workflow above. The browser connects directly to Render for HTTPS and WebSocket traffic. If login or Socket.IO reports an origin error, compare the browser origin with `CLIENT_URL` and verify Vercel used the correct backend URL at build time.

Platform references include the [Vercel Vite guide](https://vercel.com/docs/frameworks/frontend/vite), [Render FastAPI guide](https://render.com/docs/deploy-fastapi), and [Render WebSocket guide](https://render.com/docs/websocket).

## Database operations

Each deployment applies previously unapplied SQL scripts once under a PostgreSQL advisory lock. Add a new numbered SQL file for subsequent schema changes. Take a backup before deploying a schema change and rehearse restoration into a separate database. Use `pg_dump --format=custom` and `pg_restore` with credentials supplied through your PostgreSQL environment or password file. Size the deployment by rehearsing concurrent exams on the target instance and checking save latency, database connections and live socket reconnection.

This setup initializes a new PostgreSQL database. Existing MongoDB records, if any, require a separate import and reconciliation before switching a live installation.

### Session and exam behavior

Deploy migration 002 between exam sittings. It adds a session version to each account. People signed in before this release must sign in again. Logout and password changes invalidate access and refresh tokens across that account’s devices. Connected proctor sockets recheck account access at least every 30 seconds.

Authors can save incomplete questions in drafts. Publishing checks for question text, unique identifiers, four populated options per question, exactly one correct option and a valid exam window. While an exam tab stays open, the client retries unsaved answers after reconnection and every five seconds until the deadline. The server grades the answers it received before the deadline.
