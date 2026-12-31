# ExamAI · ₹0 staging guide

Use this configuration for a personal, non-commercial pilot with synthetic student data. The free services have usage limits. A local load test cannot predict capacity on a shared cloud instance.

## Keep spending at zero

- Use [Vercel Hobby](https://vercel.com/docs/plans/hobby), [Render Free](https://render.com/docs/free) and [Neon Free](https://neon.com/pricing). Use free workspaces without a payment method and stop if a provider requests a paid upgrade or card. Check usage before a test. Render can bill excess bandwidth or build usage if a payment method is attached.
- Keep SMS and paid add-ons disabled. Use the included provider domains. No custom domain or external uptime monitor is needed.
- Render Free can sleep after 15 idle minutes and may take about a minute to restart. Background grading and queued messages pause while the process is asleep. Its free PostgreSQL database expires after 30 days. The included blueprint provisions only the API and uses an external PostgreSQL URL.

## Public site and trusted previews

The public frontend uses `https://exam-ai-aapu.vercel.app`. Set `VITE_BACKEND_URL` in both Vercel Production and Preview to the FastAPI HTTPS origin. Vercel builds production from `main` and previews from feature branches.

The active Render service, `Exam-Ai-API`, follows `feat/fastapi-migration-and-live-proctoring`. Verify that the API and public frontend have compatible code before each release. The older Node services still track `main`. Use [Render's skip phrase](https://render.com/docs/deploys#skipping-an-auto-deploy) `[skip render]` on a merge into `main` when the API is already deployed and those services should stay unchanged.

On Render set `CLIENT_URL` to the public frontend origin. Invitations use this address. To share the same API and database with trusted previews, set `PREVIEW_CLIENT_URLS` to their exact HTTPS branch origins separated by commas. Leave it empty for production-only access. Both HTTP and Socket.IO use this list. Keep preview protection enabled. Run `npm run check:deployment -- API_ORIGIN FRONTEND_ORIGIN` for each configured site after deploying.

## Setting up a separate preview

Use the existing [Gurdeep-1/Exam-Ai](https://github.com/Gurdeep-1/Exam-Ai) repository, branch `feat/fastapi-migration-and-live-proctoring`, and Vercel project `exam-ai-aapu`. The following steps describe a standalone staging setup with its own FastAPI service and database.

### 1. Create the database

In the [Neon console](https://console.neon.tech/) create a Free project near Singapore if available. Choose PostgreSQL 17 if offered. Click **Connect**, select the database and role, turn connection pooling off and copy the direct PostgreSQL URL including SSL options. Keep it private. ExamAI has its own connection pool. See [Neon's connection guide](https://neon.com/docs/connect/connect-from-any-app).

Use a fresh staging database. The API creates its tables and the first superadmin on startup. Local accounts and results stay local. If reusing a database, take and restore a backup in a separate database first. Never set TEST_DATABASE_URL to the hosted app database.

### 2. Create the API from the existing GitHub branch

In [Render](https://dashboard.render.com/) choose **New → Blueprint**, connect the repository and select the feature branch above. The [Blueprint file](render.yaml) is at the repository root. Verify the branch, one Free web service, no extra services and no payment before applying. Choose a unique name if the default is unavailable. [Render's Blueprint instructions](https://render.com/docs/infrastructure-as-code) explain the setup.

Use the following private values when prompted. Generate the two keys on your own computer by running `openssl rand -hex 32` twice. Keep both in a password manager. JWT_SECRET also protects enrolled authenticator keys.

| Key | Render value |
|---|---|
| DATABASE_URL | Direct Neon URL |
| CLIENT_URL | Use the stable Vercel branch origin if known. Otherwise use `https://examai.invalid` temporarily until step 5. Login from a browser will be unavailable until you replace it. |
| JWT_SECRET | First generated value |
| JWT_REFRESH_SECRET | Second generated value |
| BOOTSTRAP_ADMIN_NAME | Full administrator name |
| BOOTSTRAP_ADMIN_EMAIL | Administrator email |
| BOOTSTRAP_ADMIN_PASSWORD | Unique password, preferably 16 or more characters, maximum 72 UTF-8 bytes |

The Blueprint sets NODE_ENV to production, uses a single worker for live proctor rooms and disables automatic code deployment. If setting up a **Web Service** manually instead, use the same branch, the Python runtime, Singapore and the Free instance. Leave Root Directory empty and enter the variables above plus `NODE_ENV=production`. Use these values from [render.yaml](render.yaml).

| Field | Value |
|---|---|
| Build Command | `pip install -r backend/requirements.txt` |
| Start Command | `cd backend && exec uvicorn main:socket_app --host 0.0.0.0 --port $PORT --workers 1` |
| Health Check Path | `/api/health` |
| Auto-Deploy | Off |

After Render is live, copy the new **public service URL**. Open it with `/api/health` appended. You should see `"status":"ok"` and `"database":"connected"`. The bare API root can return 404. For a second check, run the following in this updated project folder. Replace the example hostname with the real one.

```sh
npm run check:deployment -- https://YOUR-API.onrender.com
```

The check verifies the health response and sign-in configuration. Email and SMS can both be false. If you get HTML or no database field, recheck the service and branch.

### 3. Fix the failed Vercel Preview configuration

Open [the existing Vercel project](https://vercel.com/gurdeep-1s-projects/exam-ai-aapu). Under **Settings → Environment Variables**, add `VITE_BACKEND_URL` for **Preview**, preferably restricted to the feature branch. Its value is the public Render HTTPS origin only, e.g. `https://YOUR-API.onrender.com`. Do not include `/api`, a dashboard link, database credentials or quotation marks. All VITE_ values become public.

Use the repository root, Vite preset, and the install, build and output settings in [vercel.json](vercel.json). Remove project-level command overrides if they conflict. Save before pushing. The [variable applies to a new build](https://vercel.com/docs/environment-variables), so a previously failed preview does not update in place.

### 4. Publish the tested fixes when ready

The previous remote branch already contains the Blueprint and can be used for step 2. The latest fixes must also reach both hosts. In the project directory check the branch and commit, then push when ready to trigger the connected Vercel Preview build and GitHub verification.

```sh
git status -sb
git log -1 --oneline
git push origin feat/fastapi-migration-and-live-proctoring
```

If the push is rejected, reconcile the remote changes before proceeding. Do not force-push. In Render select **Manual Deploy → Deploy latest commit** on that same branch. Verify both hosts show the new Git commit. If Vercel missed the push, create a deployment for the latest branch commit. When only a variable changed, redeploy the latest preview. Avoid redeploying the old failed commit after updating code. See [Render manual deployments](https://render.com/docs/deploys) and [Vercel deployments](https://vercel.com/docs/deployments/managing-deployments).

### 5. Connect the browser and test

On the ready preview, copy the [stable Git branch URL](https://vercel.com/docs/deployments/generated-urls) under Domains. Pick the alias for this exact feature branch, not a different branch, a single-build hash or the dashboard URL. Use the same alias to open ExamAI. If Vercel requires viewer sign-in, sign in privately.

Set `CLIENT_URL` in Render to that HTTPS origin with no path. Save and deploy the API again. Use these checks with your own addresses, in this order.

```sh
npm run check:deployment -- https://YOUR-API.onrender.com https://YOUR-BRANCH.vercel.app
```

This checks the API and browser cross-origin permissions, including the sign-in preflight. It never submits a login. It cannot verify an actual user session, the Vercel build's embedded URL or the WebSocket connection. Perform the browser test below. Check the new commit on GitHub for **verify**, **Vercel Preview Comments** and **Vercel**. A previous commit keeps its own status.

If the site opens but login stalls, compare the browser address with CLIENT_URL, confirm the Preview variable, then check Render logs. After a Vercel variable change rebuild the frontend. After a Render variable change redeploy the backend. If a release fails, keep the existing production site and restore the last working preview and matching API version. Review migration compatibility before rolling back.

## First test with no email or SMS account

1. Sign in as **Administrator** and choose **Students → Add Student**. Create two synthetic accounts with unique contacts and passwords.
2. Create a short exam. Under **Who can take this exam?**, choose **Selected students** and select one account before publishing. **All students** includes future registrations and is the default for existing unrestricted exams. Grade is a label and does not enroll a class.
3. In separate browser profiles confirm only the assigned student sees the exam. Test sign-in, a saved answer, reload, proctor presence, submission and grading. Verify a nested admin page still loads on refresh.
4. For a test after an idle period allow time for startup. ExamAI checks health on demand and waits up to approximately 90 seconds. It does not send background keep-alive requests to prevent host sleep.
5. Check actual usage, backup and restore, and WebSocket reconnection before expanding a pilot. Repeat with simulated devices on the intended network. Use only synthetic records until access policies and privacy requirements are reviewed.

## Optional email

[Render Free restricts SMTP](https://render.com/docs/outbound-connections). Password sign-in and app-based administrator authentication work without email. For email registration, recovery and invitations, optionally use a verified sender with [Brevo Free](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan). Check that your account is on the free plan, with no auto-upgrade. Its daily allowance is shared by codes and alerts.

Set BREVO_API_KEY and SMTP_FROM privately in Render. SMTP_FROM holds the verified sender address even for the [HTTPS API](https://developers.brevo.com/docs/send-a-transactional-email). Leave SMTP_HOST blank. The API key selects HTTPS delivery and disables SMTP fallback. Choose alert recipients under **Settings → Administrator access** or set NOTIFICATION_EMAIL as a fallback. Redeploy. Check `/api/auth/options` for configuration status. Actual receipt still requires a test with a mailbox you control. Leave all SMS fields blank.

## Local verification

After the [local setup](README.md#local-development), run `npm run test:hosting` with Chrome and a dedicated TEST_DATABASE_URL. It tests a production build on separate loopback origins, a simulated cold start, login, an authenticated socket, a nested route and the student picker. Run `npm run test:accounts` for simulated email and phone codes and `npm run test:browser` for the exam workflow. These do not deploy or send external messages.
