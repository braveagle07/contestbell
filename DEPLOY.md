# Deploying ContestBell on Vercel

Concise checklist for deploying ContestBell with Supabase Auth + Google Sign-In.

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

| Variable | Visibility | Notes |
| --- | --- | --- |
| `SUPABASE_SECRET_KEY` | **Server-only** | Required for push cron dispatch and removing `auth.users` during account deletion (never expose with `NEXT_PUBLIC_`) |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | **Browser-safe** (`NEXT_PUBLIC_`) | Enables background Web Push enrollment in `/reminders` |
| `VAPID_PRIVATE_KEY` | **Server-only** | Signs outgoing Web Push requests |
| `VAPID_SUBJECT` | **Server-only** | Contact `mailto:` or `https://` URI for Web Push |
| `CRON_SECRET` | **Server-only** | Bearer secret protecting `POST /api/notifications/dispatch` |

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

1. Confirm **Authorized domains** includes your production domain and Privacy Policy (`https://<your-site>/privacy`) + Terms of Service (`https://<your-site>/terms`) are reachable.
2. Keep scopes restricted to `openid`, `.../auth/userinfo.email`, and `.../auth/userinfo.profile`.
3. Switch the OAuth Consent Screen from **Testing** to **In production**.
4. Apply all files in `supabase/migrations/` in order in **Supabase Dashboard -> SQL Editor**.
