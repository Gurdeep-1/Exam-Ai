# ExamAI · ₹0 staging guide

Use this configuration for a personal, non-commercial pilot with synthetic student data. The free services have usage limits. A local load test cannot predict capacity on a shared cloud instance.

## Keep spending at zero

- Use [Vercel Hobby](https://vercel.com/docs/plans/hobby), [Render Free](https://render.com/docs/free) and [Neon Free](https://neon.com/pricing). Use free workspaces without a payment method and stop if a provider requests a paid upgrade or card. Check usage before a test. Render can bill excess bandwidth or build usage if a payment method is attached.
- Keep SMS and paid add-ons disabled. Use the included provider domains. No custom domain or external uptime monitor is needed.
- Render Free can sleep after 15 idle minutes and may take about a minute to restart. Background grading and queued messages pause while the process is asleep. Its free PostgreSQL database expires after 30 days. The included blueprint provisions only the API and uses an external PostgreSQL URL.

## Connect the three services

1. Use a private repository containing the complete source at its root. Review pending and untracked files before pushing. Include the SQL migrations, scripts, dotfiles, render.yaml and vercel.json. Keep private environment files and database exports outside Git. Select this same branch on both hosts.
2. Create a **Neon Free** PostgreSQL project near Singapore where available. Copy the direct PostgreSQL connection URL including TLS options. Store this as a secret only in Render. Use a fresh staging database. If reusing any database, take a backup and verify restoration in a separate database first. Local accounts and results do not transfer automatically.
3. In Render choose **New → Blueprint** and select the repository. Review the [blueprint](render.yaml) before applying. It specifies one Free Python web service in Singapore, one worker, manual deployments and a database health check. Supply the private values below in Render. If the Vercel address is unknown, use `https://examai.invalid` as a temporary CLIENT_URL and replace it in step 5.
4. When the API starts, open its HTTPS address with `/api/health` appended. Check for `"database":"connected"`. In Vercel import the same repository at its root using the Vite preset. Set **VITE_BACKEND_URL** to the exact public Render HTTPS origin with no trailing slash, path or `/api`. The Vercel build checks this value. Deploy the frontend.
5. Copy the stable Vercel production origin into **CLIENT_URL** in Render and redeploy the API. Use the HTTPS origin without a path. This configures invitations, browser requests and WebSockets. Preview URLs are separate origins. If the API address changes, update VITE_BACKEND_URL and rebuild the frontend.

### Render inputs

| Variable | Value |
|---|---|
| DATABASE_URL | Direct PostgreSQL URL from step 2 |
| CLIENT_URL | Stable Vercel frontend HTTPS origin |
| JWT_SECRET and JWT_REFRESH_SECRET | Generate two distinct values privately by running `openssl rand -hex 32` twice. Preserve them securely. JWT_SECRET also protects authenticator keys. |
| BOOTSTRAP_ADMIN_NAME | First administrator's full name |
| BOOTSTRAP_ADMIN_EMAIL | First administrator's email |
| BOOTSTRAP_ADMIN_PASSWORD | Unique password stored in a password manager, up to 72 UTF-8 bytes |

The server applies numbered migrations on startup. An empty database gets its first superadmin. Changing bootstrap values later does not change stored account credentials. The backend runs one worker because live proctor rooms are in memory.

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
