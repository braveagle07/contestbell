# Deploying ContestBell on Vercel

Concise guide for deploying ContestBell with Google Sign-In and free-tier background Web Push notifications.

---

## 1. Vercel Environment Variables (Names Only)

Set these in **Vercel -> Project Settings -> Environment Variables**:

### Required for Core App & Google Sign-In

| Variable | Visibility | Notes |
| --- | --- | --- |
| `CLIST_USERNAME` | **Server-only** | Contest feed API username (never prefix with `NEXT_PUBLIC_`) |
| `CLIST_API_KEY` | **Server-only** | Contest feed API key (never prefix with `NEXT_PUBLIC_`) |
| `NEXT_PUBLIC_SUPABASE_URL` | **Browser-safe** (`NEXT_PUBLIC_`) | Supabase project URL (`https://<project-ref>.supabase.co`) |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | **Browser-safe** (`NEXT_PUBLIC_`) | Supabase publishable key (`sb_publishable_...`) |
| `NEXT_PUBLIC_SITE_URL` | **Browser-safe** (`NEXT_PUBLIC_`) | Canonical production URL (`https://<your-site>`). Falls back to `VERCEL_PROJECT_PRODUCTION_URL`, then localhost. |

### Optional (Background Web Push & Full Auth Identity Deletion)

Run `npm run vapid:generate` locally to print a fresh key pair and `CRON_SECRET` to your terminal:

| Variable | Visibility | Notes |
| --- | --- | --- |
| `SUPABASE_SECRET_KEY` | **Server-only** | Required for push cron dispatch and removing `auth.users` during account deletion (never expose with `NEXT_PUBLIC_`) |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | **Browser-safe** (`NEXT_PUBLIC_`) | Enables background Web Push enrollment in `/reminders` |
| `VAPID_PRIVATE_KEY` | **Server-only** | Signs outgoing Web Push requests |
| `VAPID_SUBJECT` | **Server-only** | Contact `mailto:thedevasanth@gmail.com` (or `https://` site URI) |
| `CRON_SECRET` | **Server-only** | Bearer secret protecting `/api/notifications/dispatch` |

---

## 2. Redirect URLs & Origins Allowlist

Replace `<your-site>` with your deployed hostname (for example `contestbell.vercel.app`) and `<your-project-ref>` with your Supabase project reference ID.

### Supabase Dashboard -> Authentication -> URL Configuration

- **Site URL:** `https://<your-site>`
- **Redirect URLs:**
  - `http://localhost:3000/auth/callback`
  - `https://<your-site>/auth/callback`
  - *(Optional for Vercel preview deployments)* `https://*-<your-vercel-scope>.vercel.app/auth/callback`

### Google Cloud Console -> APIs & Services -> Credentials -> OAuth 2.0 Client (Web)

- **Authorized JavaScript origins** *(no trailing slash)*:
  - `http://localhost:3000`
  - `https://<your-site>`
- **Authorized redirect URIs:**
  - `https://<your-project-ref>.supabase.co/auth/v1/callback`

### Google OAuth Publishing Checklist (All Users)

1. Confirm **Authorized domains** includes your production domain and `/privacy` + `/terms` are reachable.
2. Keep scopes restricted to `openid`, `.../auth/userinfo.email`, and `.../auth/userinfo.profile`.
3. Switch the OAuth Consent Screen from **Testing** to **In production**.
4. Apply all files in `supabase/migrations/` in order in **Supabase Dashboard -> SQL Editor**.

---

## 3. Free-Tier Background Push Scheduler (`cron-job.org` — Preferred)

ContestBell's `/api/notifications/dispatch` endpoint checks confirmed reminders whose lead time falls inside a `±5 minute` window and deduplicates via `notification_log`, so running it every 5 minutes on a free cron works reliably with zero double-sends.

### Click-by-Click Setup on `cron-job.org` (Free)

1. Create a free account at <https://cron-job.org> and click **Create cronjob**.
2. Set **Title**: `ContestBell Push Dispatcher`.
3. Set **URL**:
   ```text
   https://<your-site>/api/notifications/dispatch
   ```
4. Under **Execution schedule**, select **Every 5 minutes** (`*/5 * * * *`), timezone **UTC**.
5. Expand **Advanced** -> **Request Method**: select **`POST`** (or `GET`; both are supported).
6. Under **Headers**, click **Add** and enter:
   - **Key:** `Authorization`
   - **Value:** `Bearer <your_CRON_SECRET_value>`
7. Click **Test run** (expect `HTTP 200` and JSON `{"ok":true,"checked":...,"sent":...}`) and then **Create** to activate.

### Alternative: Supabase `pg_cron`

If you enable `pg_cron`, `pg_net`, and Vault in Supabase, you can alternatively schedule `202612060002_scheduler_pg_cron.sql` using Vault secrets `contestbell_dispatch_url` and `contestbell_cron_secret` (not required when using `cron-job.org`).
