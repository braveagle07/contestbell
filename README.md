# Contest Reminder 🏆

> Never miss a competitive programming contest again, bro.

A production-quality web app that aggregates upcoming coding contests from **Codeforces**, **CodeChef**, **LeetCode**, **AtCoder**, **HackerRank**, **HackerEarth**, **TopCoder**, **GeeksforGeeks**, and more — all in one clean dark-mode dashboard with live countdowns, reminders, and calendar integration.

## Features

- **Live countdowns** on every contest card
- **Platform filters** persisted in localStorage
- **IST / Local time** toggle
- **Google Calendar** and **.ics download** with 1-day & 15-min alarms
- **Browser push notifications** (while tab is open)
- **PWA** — installable on mobile
- **Sections**: Live Now · Today · Tomorrow · This Week · Later
- **Fallback estimates** for LeetCode Weekly & CodeChef Starters when Clist credentials are missing

---

## Local Setup

```bash
# 1. Clone the repo
git clone <your-repo-url>
cd contestreminder

# 2. Install dependencies
npm install

# 3. Configure environment variables
cp .env.example .env.local
```

Edit `.env.local`:

```env
CLIST_USERNAME=your_username
CLIST_API_KEY=your_api_key
```

### Getting a Clist API Key

1. Sign up at [clist.by](https://clist.by/)
2. Go to [https://clist.by/api/v4/doc/](https://clist.by/api/v4/doc/) — your credentials are shown at the top once logged in
3. Copy your **username** and **API key** into `.env.local`

```bash
# 4. Run the dev server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

---

## Deploy to Vercel

```bash
npm install -g vercel
vercel
```

In the Vercel dashboard → **Settings** → **Environment Variables**, add:

| Key | Value |
|-----|-------|
| `CLIST_USERNAME` | your clist username |
| `CLIST_API_KEY` | your clist api key |

The app works without these variables — it will show estimated times for LeetCode Weekly and CodeChef Starters and display a setup banner.

---

## Data Sources

| Source | Auth | Cadence |
|--------|------|---------|
| [Codeforces API](https://codeforces.com/api/contest.list) | None | Cached 10 min |
| [Clist API v4](https://clist.by/api/v4/contest/) | Username + API Key | Cached 10 min |
| Fallback estimates | None | Calculated |

---

## Credits

Contest data powered by [CLIST](https://clist.by).
