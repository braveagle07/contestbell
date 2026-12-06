# ContestBell — Google Auth, Supabase Persistence & Reminder Scheduler Setup

This guide documents the exact setup for ContestBell's Google OAuth, Supabase Postgres Row Level Security (RLS), Web Push (VAPID), and reminder scheduler — aligned with the official Supabase, Google Cloud Console, WebKit (iOS Safari), and Upstash QStash documentation.

---

## 1. Environment Variables (`.env.local` & Vercel)

ContestBell uses Supabase's modern **Publishable key** format (`sb_publishable_...`) on the client and **never exposes a Secret / Service Role key** to browser bundles.

| Variable | Visibility | Purpose |
| --- | --- | --- |
| `CLIST_USERNAME` | Server-only | Contest feed API username |
| `CLIST_API_KEY` | Server-only | Contest feed API key |
| `NEXT_PUBLIC_SUPABASE_URL` | Client + Server | Supabase project URL (`https://<project-ref>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Client + Server | Supabase publishable key (`sb_publishable_...`) |
| `SUPABASE_SECRET_KEY` | **Server-only** (never `NEXT_PUBLIC_`) | Required only for `/api/notifications/dispatch` background push worker |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Client + Server | Optional VAPID public key (`npx web-push generate-vapid-keys`) |
| `VAPID_PRIVATE_KEY` | **Server-only** (never `NEXT_PUBLIC_`) | Optional VAPID private key for signing RFC 8292 Web Push requests |
| `VAPID_SUBJECT` | Server-only | Contact URI (`mailto:you@example.com` or `https://yourdomain.com`) |
| `CRON_SECRET` | Server-only | Bearer token protecting `POST /api/notifications/dispatch` |

> **Security rule:** Never prefix `SUPABASE_SECRET_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `VAPID_PRIVATE_KEY`, or `CRON_SECRET` with `NEXT_PUBLIC_`.

---

## 2. Supabase Project & Postgres Schema (Manual Steps Required Once)

Because **"Grant API access to new tables automatically"** is turned **OFF** in your Supabase project, every migration in `supabase/migrations/` explicitly grants:

- `GRANT USAGE ON SCHEMA public TO authenticated;`
- `REVOKE ALL ON TABLE public.<table> FROM anon, public;`
- `GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.<table> TO authenticated;` (and `SELECT, INSERT, DELETE` on `notification_log`)
- Strict `(SELECT auth.uid()) = user_id` (or `= id` on `profiles`) RLS policies on all 10 tables:
  `profiles`, `favorites`, `reminders`, `prep_plans`, `prep_tasks`, `prev_contest_status`, `contest_reviews`, `notes`, `push_subscriptions`, `notification_log`.

### Apply the migrations
Run both files in **Supabase Dashboard -> SQL Editor** (or via `supabase db push`):
1. `supabase/migrations/202612060001_initial_schema.sql`
2. `supabase/migrations/202612060002_scheduler_pg_cron.sql`

### Verify RLS isolation
Run `supabase/tests/rls_isolation_test.sql` inside **Supabase Dashboard -> SQL Editor** inside a rolled-back transaction (`BEGIN; ... ROLLBACK;`) to verify in live Postgres that:
- User A can read/write their own rows.
- User A receives `0` rows / RLS violation when attempting to read or mutate User B's rows.
- Unauthenticated `anon` queries fail cleanly.

---

## 3. Google Cloud Console & Supabase Google OAuth Setup

Per official Google OAuth 2.0 & Supabase Auth documentation:

1. **Create a Supabase project** at <https://supabase.com/dashboard> and open **Authentication -> Providers -> Google**. Copy the displayed **Callback URL**:
   ```text
   https://<your-project-ref>.supabase.co/auth/v1/callback
   ```
2. **Create a Google OAuth 2.0 Client** in **Google Cloud Console -> APIs & Services -> Credentials -> Create Credentials -> OAuth client ID**:
   - Application type: **Web application**.
   - **OAuth consent screen -> Data Access (Scopes)**: select **only** `openid`, `.../auth/userinfo.email`, and `.../auth/userinfo.profile` (`id`, `email`, `name`, `avatar` only — no extra Workspace/Calendar scopes).
   - **Authorized JavaScript origins**:
     - Local dev: `http://localhost:3000`
     - Production (Vercel): `https://your-production-domain.vercel.app`
     *(Origin only — no trailing slashes or paths.)*
   - **Authorized redirect URIs**:
     ```text
     https://<your-project-ref>.supabase.co/auth/v1/callback
     ```
3. **Save Client ID & Client Secret in Supabase**:
   - Paste **Client ID** and **Client Secret** under **Supabase Dashboard -> Authentication -> Providers -> Google** and toggle **Enable**.
4. **Configure App Redirect URLs in Supabase -> Authentication -> URL Configuration**:
   - **Site URL**: `http://localhost:3000` (during local dev) or `https://your-production-domain.vercel.app` (in production).
   - **Redirect URLs** allowlist:
     - `http://localhost:3000/auth/callback`
     - `https://your-production-domain.vercel.app/auth/callback`
     - (Optional for Vercel Preview deployments): `https://*-your-scope.vercel.app/auth/callback`

ContestBell implements the Next.js 16 `@supabase/ssr` PKCE flow via:
- `lib/supabase/client.ts` (browser client)
- `lib/supabase/server.ts` (cookie-backed server client using `await cookies()`)
- `proxy.ts` (Next.js 16 proxy refreshing claims safely on requests)
- `app/auth/callback/route.ts` (exchanges OAuth `code` via `exchangeCodeForSession` and validates same-origin `next` redirects)

---

## 4. Background Web Push (Service Worker + VAPID + iOS Home Screen)

1. Generate a VAPID key pair locally:
   ```bash
   npx web-push generate-vapid-keys
   ```
2. Put `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and `VAPID_SUBJECT=mailto:you@example.com` into `.env.local` and Vercel Project Environment Variables.
3. ContestBell serves `/sw.js` (`public/sw.js`), which immediately displays user-visible notifications on every `push` event (mandatory per Apple WebKit rules — silent background pushes cause iOS to revoke push permission).
4. **iOS Safari Requirement (iOS 16.4+):** Apple does **not** allow Web Push in standard Safari browser tabs. iPhone/iPad users **must** tap **Share -> Add to Home Screen** and open ContestBell from the Home Screen icon before enabling push notifications.
5. **Estimated (`EST.`) contests never notify:** Enforced in client UI (`canNotifyContest`), client sync (`importLocalBundleToCloud`), Postgres (`CHECK (confidence = 'confirmed')` + RLS `WITH CHECK`), and scheduler SQL (`get_due_reminders`).

---

## 5. Reminder Scheduler Design (`pg_cron` Preferred, Upstash QStash Fallback)

ContestBell's reminders support four lead-time offsets (**`24h`**, **`1h`**, **`15m`**, **`at_start`**) with duplicate prevention (`UNIQUE (user_id, contest_id)` on `reminders` + `UNIQUE (user_id, contest_id, offset_key, channel)` on `notification_log`).

### Option A: Supabase `pg_cron` + `pg_net` (Preferred)
- **How it works:** `pg_cron` runs `* * * * *` (UTC every minute), invokes `pg_net.http_post` to `POST https://<your-domain>/api/notifications/dispatch` with `Authorization: Bearer <CRON_SECRET>` stored in **Supabase Vault**. The endpoint calls `get_due_reminders()` and dispatches Web Push once per `(user_id, contest_id, offset_key)`.
- **Setup in Supabase SQL Editor** (after enabling `pg_cron`, `pg_net`, and Vault extensions):
  ```sql
  SELECT vault.create_secret('https://your-production-domain.vercel.app/api/notifications/dispatch', 'contestbell_dispatch_url');
  SELECT vault.create_secret('your_random_cron_secret_here', 'contestbell_cron_secret');
  ```
  Then re-run `supabase/migrations/202612060002_scheduler_pg_cron.sql`.
- **Verified Supabase Platform Limits:**
  - `pg_cron` executes schedules in **UTC** (user notification timestamps are formatted in each user's saved IANA timezone inside `dispatch/route.ts`).
  - **Concurrency:** Supabase recommends at most **8 concurrent `pg_cron` jobs** for database stability.
  - **Run duration:** Individual `pg_cron` jobs should stay under **10 minutes**.
  - If moved to a Supabase Edge Function instead of Vercel, Free plan wall-clock timeout is **150s** (**400s** on Pro), CPU limit is **2s**, and memory is **256 MB**.

### Option B: Upstash QStash (Serverless HTTP Cron Fallback)
- **How it works:** Create a QStash Cron Schedule targeting `https://your-production-domain.vercel.app/api/notifications/dispatch` with header `Authorization: Bearer <CRON_SECRET>`.
- **Verified Upstash QStash Free Tier Limits:**
  - **1,000 messages / day** (Note: a `* * * * *` 1-minute schedule = 1,440 ticks/day, which **exceeds** QStash's 1,000 messages/day free tier! On QStash Free Tier, set cadence to `*/2 * * * *` = 720 ticks/day — comfortably within the +/- 90s lookup window of `get_due_reminders()` — or `*/5 * * * *` = 288 ticks/day, plus note each retry consumes an additional message).
  - **Up to 10 active cron schedules** on Free Tier; **1 minute** minimum resolution; **3-day** DLQ/log retention; **1 MB** max payload.

---

## 6. Deploying on Vercel

1. Import the Git repository in Vercel.
2. Under **Settings -> Environment Variables**, add:
   - `CLIST_USERNAME`, `CLIST_API_KEY`
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SECRET_KEY`, `CRON_SECRET`
   - *(Optional Push)* `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
3. Add your deployed URL (`https://<project>.vercel.app/auth/callback`) to Supabase **Authentication -> URL Configuration -> Redirect URLs**, and `https://<project>.vercel.app` to Google Cloud Console **Authorized JavaScript origins**.
