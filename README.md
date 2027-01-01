# ExamAI

An online examination platform for building assessments, monitoring live sessions and reviewing grades. Students can resume an interrupted exam, review their answers and download a result certificate.

**[Try the demo](https://exam-ai-aapu.vercel.app/demo) · [Explore the architecture](https://exam-ai-aapu.vercel.app/architecture) · [Sign in](https://exam-ai-aapu.vercel.app/login) · [Run locally](#local-development)**

![ExamAI homepage with an interactive data structures question](docs/screenshots/home.png)

## Take a quick tour

1. Choose **Student** and take the three-question quiz. Submit it, then choose **View in Admin Results** to find the same score in the class report.
2. Choose **Demo → Watch a proctoring simulation**. Play or step through three alerts. Open a student card to review the checks, then resolve an event in the log.
3. Open **Exams**, publish the sample draft and switch to Student to see it on the dashboard. **Reset** restores the examples.

| Student dashboard | Simulated proctor view |
| --- | --- |
| ![Student dashboard with quiz and schedule](docs/screenshots/student.png) | ![Proctor dashboard with sample alerts](docs/screenshots/proctor.png) |

The public demo uses the same React screens with fictional records in the current tab. It never requests camera or microphone access. Live monitoring, account creation, imports, notifications and AI generation require the signed-in application.

## Architecture

![A flag travels from the student browser through Socket.IO to the admin dashboard](docs/screenshots/architecture.png)

| Component | Responsibility |
| --- | --- |
| [React and TypeScript](src/hooks/useExam.ts) | Queue answer edits, show save status and restore an attempt after a reload. |
| [FastAPI](backend/app) | Authenticate users, enforce exam access and deadlines, and grade submitted answers. |
| [PostgreSQL](backend/migrations) | Store exams, attempts and results. Row locks serialize competing edits on the same attempt. |
| [TensorFlow.js and BlazeFace](src/utils/faceModel.ts) | Run enabled face checks in the browser. Sharing a camera preview requires separate consent. |
| [Socket.IO](backend/app/socket_manager.py) | Relay presence, flags, warnings and optional preview frames. Room state is in memory, so the current deployment uses one worker. |

## Local benchmark

One local run on 1 January 2027 verified **250 simulated students, 2,500 saved answers and 250 grades**. The proctor received every join and heartbeat. There were zero HTTP or WebSocket retries.

| Operation | Requests | Median | 95th percentile |
| --- | ---: | ---: | ---: |
| Start attempt | 250 | 161 ms | 196 ms |
| Save answer | 2,500 | 154 ms | 301 ms |
| Resume | 250 | 160 ms | 208 ms |
| Submit | 250 | 242 ms | 337 ms |
| Retrieve result | 250 | 286 ms | 419 ms |

The [load test](backend/tests/exam_load.cjs) ran against a disposable PostgreSQL schema and one local API server. Sign-ins ran in groups of eight. The test staggered initial connections, then synchronized each exam operation. It excludes video streams, browser rendering and internet latency. Hosted capacity remains unmeasured. [Reproduce the benchmark](#javascript-size-and-exam-load-tests).

For a personal pilot, follow the [₹0 Vercel, Render and Neon deployment guide](DEPLOYMENT.md). It includes provider limits, setup steps and a smoke test using two students.

Exam-Ai runs a React examination interface, a FastAPI API, an authenticated Socket.IO server and PostgreSQL. The API applies numbered SQL migrations from `backend/migrations` during startup and creates a superadmin in an empty user table. Questions and options belong to each exam. PostgreSQL stores them as JSONB. Attempts reference both the student and the exam, and updates to the same attempt take a row lock.

## Dashboard and exam controls

- Administrators can set the institution name and a PNG dashboard logo in **Settings → General**. Migration 005 adds the optional logo column. Use a PNG up to 64 KB and 512 × 512 pixels. The name and logo also appear on result certificates.
- **Students** displays the account state separately from integrity scores and flag counts. Changing an account's active state preserves its history.
- The student dashboard shows a countdown to the next scheduled exam. The performance chart opens individual results. Subject averages exclude disqualified and unfinished attempts.
- During an exam, **Mark for review** works on both answered and unanswered questions. Marking a question does not change its grade. The navigator shows which questions still need review.
- **Connected** describes the live connection. **All changes saved** confirms that the answer queue is clear. If changes are pending, keep the original tab open and reconnect before the deadline. The server timer continues during outages. The browser retries saves and uses tab storage when available. Closing the tab can lose unsynced edits.
- **Download certificate (PDF)** generates an unsigned student copy for graded attempts. Use the stored result and attempt ID for verification. Disqualified attempts have no certificate.
- Light and dark mode preferences are saved locally in the browser.

### Rosters, exam preparation and reports

Install the updated backend requirements before restarting the API. Migration 006 adds student grouping fields, the question bank and exam shuffling preferences. Existing exams retain their original order.

1. In **Students → Import students**, download the template. Use UTF-8 CSV or the first sheet of an XLSX file, up to 100 students and 1 MB per upload. The required headers are `name,email,password`. Optional headers are `rollNumber,institution,department,semester,className`. Format roll numbers and passwords as text. Assign each student a unique password of at least eight characters and at most 72 UTF-8 bytes, without surrounding spaces. Keep this file private. Importing does not send invitations.
2. Preview the list and confirm the import. A duplicate email or roll number blocks the whole batch. You can edit a student's department, semester and class later. In the exam editor, search **Selected students** and review all matches before selecting them. This saves individual students, so later group changes do not update existing exam rosters.
3. Save questions to the shared staff question bank and filter by subject, text or difficulty. **Duplicate** copies the questions, roster and settings into an editor with a blank schedule. Set a new date before saving. Shuffling keeps the same order for each student across reloads and result review.
4. Set the review threshold under **Integrity review**. With **Require manual review** enabled, reaching the threshold marks the session for a proctor. Review the timestamped events and enter a reason to confirm disqualification. If you enable automatic disqualification, check its separate threshold before publishing.
5. Download attendance and performance CSV files from **Results**. Attendance includes the selected roster, or the currently active students for an open exam, plus anyone who started an attempt. An open exam's list can change as accounts are added or deactivated.

### Optional AI study tools

Leave `OLLAMA_MODEL` blank to keep AI disabled. To enable it, run Ollama with an installed local model on the API host. Set `OLLAMA_MODEL` to its exact name and `OLLAMA_PORT` to its loopback port (default 11434), then restart the API. The model must be reachable from the API process at `127.0.0.1`. A model running on a student's laptop is unavailable to a hosted API. For local-only inference use a downloaded model and start Ollama with `OLLAMA_NO_CLOUD=1`.

- Staff can upload an unlocked text PDF of up to 3 MB, 20 pages and 12,000 extracted characters. Scans need OCR first. The server sends the extracted text to the model. Review all three draft questions, explanations and answer keys before publication.
- The tutor uses the question, selected answer, key and explanation from a graded mistake. Reports and smart practice use subjects and percentages from up to 20 recent graded exams. Practice targets the lowest average and stays separate from official grades. Generated feedback can be inaccurate.
- Each API worker accepts one generation at a time. To exercise all four features with a local model and synthetic accounts, export the model settings in your shell and run `npm run test:study` with Chrome and the dedicated test database configured. The local test used `qwen3.5:4b`.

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
4. Set `JWT_SECRET` and `JWT_REFRESH_SECRET` to two different hexadecimal values of at least 32 characters each. Run `openssl rand -hex 32` twice. Set `BOOTSTRAP_ADMIN_NAME`, `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD`. Keep the environment file private. Changing the bootstrap password in the environment does not reset a stored password. The email also identifies the administrator eligible for the one-time owner upgrade below.
5. Run `npm run dev`. Open [the frontend](http://localhost:3000) and sign in with the bootstrap account using the admin role. Vite proxies API and Socket.IO traffic to port 5001. Check [database health](http://localhost:3000/api/health) and [development API docs](http://localhost:5001/api/docs).

### Portfolio demo

Run `npm run client:dev` and open [the demo](http://localhost:3000/demo). You can also link directly to `/demo/admin` or `/demo/student`. No API or database is needed for these routes. To test the production build with Chrome installed, run `npm run client:build` followed by `node scripts/check-demo.mjs`. Add `--screenshots` to regenerate the four README screenshots with sample data.

### Login and registration

Migration 004 adds verified registration, optional phone sign-in, administrator account settings and one-time codes. Existing accounts keep their passwords.

- At **Login → Student → Create student account**, enter a full name, a password of at least eight characters and either an email address or an international phone number. Include the plus sign and country code, with no spaces. Roll number and institution are optional. Enter the six-digit code to create the account.
- Students can sign in with a password using their registered email, phone or roll number. **Use a one-time code** and **Forgot password?** require the registered email or phone. Codes expire after five minutes, allow five attempts and work once. Wait 60 seconds to resend. A replacement invalidates its predecessor.
- Choose **Administrator** for both staff roles. On existing installations with no superadmin, sign in as the original administrator matching `BOOTSTRAP_ADMIN_EMAIL`. Go to **Settings → Administrator access → Claim superadmin access** and confirm your current password before changing the original email.
- Superadmins can **Invite administrator** by email. The recipient has five minutes to use the link and code, enter a name and set a password. Set `CLIENT_URL` to the public frontend origin. Staff use **Change my email** with their current password and a code sent to the new inbox. Superadmins can also select up to 20 active administrators for separate exam alert emails. With no selection, email alerts use `NOTIFICATION_EMAIL` when configured.
- Administrators can enable **Set up authenticator** without a delivery provider. Scan the QR code, back up the setup key securely and confirm with a fresh app code within ten minutes. After enrollment, sign-in and password recovery require an app code. The server encrypts enrolled keys using a key derived from `JWT_SECRET`. Preserve it with protected backups and plan migration or re-enrollment before rotating it.
- The API now reserves `POST /api/auth/register` for signed-in administrators creating students. It returns the created user without opening a student session. Public clients use `POST /api/auth/code/request` followed by `POST /api/auth/code/confirm`.

For email codes and invitations, configure the sender described in [Notification setup](#notification-setup). On Render Free use the [optional HTTPS email setup](DEPLOYMENT.md#optional-email). For phone codes, configure `SMS_WEBHOOK_URL` and `SMS_WEBHOOK_TOKEN`. Registration and recovery send directly to the account contact and need neither `NOTIFICATION_EMAIL` nor `SMS_TO`. Configuring a transport enables its code requests independently of exam alert preferences. Consider starting with email only and setting provider spending limits before enabling SMS. Restart the backend after changes. `GET /api/auth/options` checks configuration only. Verify actual receipt separately.

#### Try the flows without a provider

With a dedicated `TEST_DATABASE_URL`, run `npm run demo:accounts`. The terminal prints a local login URL, a temporary administrator password and a private inbox directory. Use synthetic contacts and open the latest JSON file in that directory to read a simulated code or invitation. Press Enter in the terminal to remove the demo schema and inbox. This test server runs separately from the development app. Run `npm run test:accounts` with Chrome installed for automated verification of the same forms.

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

For the free pilot use [DEPLOYMENT.md](DEPLOYMENT.md) and the included Render Blueprint. The following alternative manual setup assumes an always-on service and can incur charges.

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

### Practice, challenges and results

Migration 003 adds separate practice sessions and a notification queue. Practice generates five untimed math and reasoning questions. Each student gets one three-question daily challenge per UTC day. Submitting completes the day for streak purposes. Reloading a completed challenge shows the saved answers and explanations. Practice and challenge scores stay separate from exam grades.

Disqualified attempts are shown separately. Any saved raw marks remain available to administrators for review. Class averages, grades, question analysis and rankings exclude disqualified attempts.

### Proctoring and privacy

The student can choose **Share camera** during an exam that uses video, then **Stop sharing** at any time. A proctor opens the student card to request a low-resolution preview of roughly three frames per second. The application relays frames over Socket.IO without storing them or transmitting microphone audio. Sharing starts off and resets on reload. For hosted use, configure HTTPS for the frontend and API.

Face and head direction checks run in the browser. Head direction is estimated from facial landmarks. Sound checks measure volume. Review flags before treating them as evidence. Print restrictions hide exam content in print layouts and intercept browser-visible print and PrintScreen shortcuts. The display-capture permissions policy also prevents the application from initiating screen capture in supporting browsers. Operating system capture tools and external cameras can still take pictures.

### Notification setup

For [HTTPS email through Brevo](DEPLOYMENT.md#optional-email), set BREVO_API_KEY and a verified SMTP_FROM on the server. When configured, HTTPS replaces the SMTP transport for all email, including direct verification codes. Keep both the API key and SMTP credentials private.

Dashboard notifications work while an administrator is connected. External delivery needs server configuration. Keep these values out of Vite variables. Restart the backend after editing the private environment file and select the desired channels in **Admin → Settings**.

Run `npm run check:delivery` to check both channels locally. The command lists missing or malformed environment variable names and exits with status 1 while either channel needs configuration. It sends no messages. Admin settings responses include `deliveryIssues` and `deliveryQueue` for diagnosing configuration and pending or exhausted delivery attempts. The backend tests use temporary TLS receivers on the loopback interface with synthetic messages.

- Set `SMTP_HOST` to the mail server hostname only, `SMTP_PORT` to its port, `SMTP_FROM` to the approved sender address and `NOTIFICATION_EMAIL` to the fallback administrator inbox. The delivery CLI checks the fallback address even when recipients are selected in Settings. Use `SMTP_USER` and `SMTP_PASSWORD` together if the provider requires login. Port 465 uses implicit TLS. Other ports use STARTTLS. Email can cover flags, submissions or both.
- Set `SMS_WEBHOOK_URL`, `SMS_WEBHOOK_TOKEN` and `SMS_TO` for high-severity flags. Use an HTTPS gateway that accepts a JSON POST containing `to` and `message`, bearer authentication and an `Idempotency-Key` header. Use a phone number with a plus sign and country code. A 2xx response counts as provider acceptance unless the JSON body explicitly reports a failure. Confirm receipt on the phone.
- The application queues notifications with the exam transaction. The worker retries failed deliveries at two-minute intervals up to four total attempts. Successful jobs are removed. Jobs that exhaust retries remain in `notification_queue` for inspection. Configure only approved administrator recipients. Messages include the event type, exam ID and attempt ID.

#### Verify notification delivery

1. Run `npm run test:delivery` with a dedicated `TEST_DATABASE_URL`. This checks the email and SMS adapters using synthetic messages, temporary local receivers and a rolled-back PostgreSQL schema. It includes one intentional gateway outage to verify retries. This does not use a paid provider.
2. For live verification, configure the private backend settings above and run `npm run check:delivery`. This checks the format of the fields only.
3. After checking the intended recipients and any SMS fees, run `npm run check:delivery -- --send-test email` or `npm run check:delivery -- --send-test sms`. The optional `both` selection attempts each configured channel independently. Each test sends a single synthetic message directly, bypassing alert preferences and the queue. It never retries automatically. Confirm the printed reference at the inbox or phone before repeating a test.
4. Restart the backend to load the new settings. In **Admin → Settings → Notifications**, enable the desired events and save. Test commands do not change those preferences. For hosted deployments configure the same private variables on the backend host.

### Browser regression tests

Run `npm run test:browser` from the project root with Chrome installed, a configured `TEST_DATABASE_URL`, and network access for the BlazeFace model. This command builds the frontend, starts a loopback test server, uses synthetic video and audio and drops its temporary PostgreSQL schema on completion. SMTP and SMS delivery are disabled in this test. The suite covers publication retries, scheduling, daily challenges, offline answer recovery, camera consent, device errors, live notifications, termination, results and CSV export.

### JavaScript size and exam load tests

The production build runs `scripts/check-bundle.mjs`. It sums the gzipped size of initial scripts and module preloads, and checks every JavaScript file before compression. The build fails above 125 kB initial gzip or 500 kB for any single file. Admin charts and camera inference load on demand. The FastAPI server allows browsers to cache content-hashed JS and CSS for one year.

Run these tests against the dedicated PostgreSQL test database described above.

```sh
npm run test:load -- --students 250 --questions 10
npm run test:load -- --students 1000 --questions 10 --cold
```

The runner creates a temporary schema and a single local server, seeds synthetic accounts, disables outgoing email and SMS, and removes the schema on exit. It accepts 1–1,000 students and 1–100 questions. Allow at least two open connections per student in both the server and the load generator. The largest tests can keep the CPU busy for several minutes.

Students log in eight at a time by default. Use `--login-batch 100` for groups of up to 100 simultaneous sign-ins. The default mode spreads out initial exam views and socket connections. The `--cold` option opens those connections in simultaneous bursts. Both modes synchronize starts, each answer, resume, submission and result retrieval. The test verifies shuffled order, saved choices, bookmarks, attendance, individual scores, rankings, per-question statistics and proctor events. It reports request latency in milliseconds and counts retries. The 95th percentile includes retry delays. The small CI run uses 25 students and five questions.

The temporary server inherits the same login limits as the application. All simulated students share a single loopback IP. These local tests simulate API and Socket.IO traffic with one proctor. They exclude real network conditions, browser rendering and video traffic. Verify capacity separately on representative staging infrastructure before sizing a deployment.

### Shared school networks

Student logins allow 10 attempts per account and IP every 15 minutes by default. Email, phone and roll number use the same account counter. The same setting (`RATE_LIMIT_AUTH_MAX`) also applies independently to staff login requests per IP and to registrations per IP.

A shared IP allows up to 1,500 student login requests per 15 minutes (`RATE_LIMIT_STUDENT_IP_MAX`). After 60 invalid student credentials from one IP in a minute (`RATE_LIMIT_STUDENT_FAILURES_PER_MINUTE`), that IP's student sign-ins pause until the minute window resets. HTTP 429 includes a retry delay. Limits use process memory and reset on restart. Review these values against expected attendance and retries. Check that the deployment supplies the intended client address to the single backend worker.
