# Mr.Food v2

An AI-powered recipe and calorie-tracking web app. Generate recipes from the ingredients you have, estimate calories from a food photo, chat with a cooking assistant, log your daily intake and climb the leaderboard.

This repository is a monorepo with the two halves of the app:

| Folder | What it is |
|---|---|
| [`backend/`](backend) | FastAPI + PostgreSQL REST API (sessions, AI, limits, admin) |
| [`frontend/`](frontend) | React + Vite single-page app, mobile-first, 4 languages |

> **Mr.Food v1** (FastAPI + vanilla JS PWA) lives in [Mr-Food-v1](https://github.com/fatehahmad0509/Mr-Food-v1). v2 is a full rebuild with a React frontend and a hardened session / CSRF design.

## Features

- **Accounts** with email + OTP verification, password reset, email / username / password change flows and account deletion
- **AI recipe generation** with a per-user history
- **Calorie log** and **calorie analysis from a photo** (vision model)
- **ChefBot**, a plain-text cooking and nutrition assistant
- **Food suggestions** from a built-in food catalogue with photos
- **Gamification**: XP, levels, daily streaks and a leaderboard
- **Roles and limits**: `user` (free), `plus` and `admin`, with daily AI limits per role and promo codes
- **Admin panel**: statistics, user management (role, ban, delete), active sessions and promo codes
- **4 languages**: Turkish, English, Russian, Azerbaijani
- Light / dark theme, app tour for new users

## Architecture

```
Browser (React SPA)
   │  same-site requests to /api/*  (cookies, no CORS preflight tricks)
   ▼
Static hosting ── rewrite /api/* ──►  FastAPI backend ──► PostgreSQL
                                          │   ├──► Redis (optional cache)
                                          │   ├──► Groq   (recipes, ChefBot, photo analysis)
                                          │   └──► Brevo  (OTP emails)
```

Login uses an HTTP-only `SameSite=Lax` session cookie. That only works when the browser talks to the API **on the same site as the frontend**, so the frontend never calls the backend's own domain directly: in development the Vite dev server proxies `/api`, in production the static host rewrites `/api/*` to the backend.

## Tech stack

**Backend:** FastAPI, Uvicorn, SQLAlchemy 2, PostgreSQL, Redis (optional), SlowAPI, Groq, Brevo, Docker
**Frontend:** React 18, React Router 6, Vite 6, axios, i18next, framer-motion, Phosphor Icons

## Repository layout

```
Mr-Food-v2/
├── backend/        FastAPI app (main.py, routers/, models.py, ai.py, Dockerfile …)
├── frontend/       React app (src/, public/, vite.config.js …)
├── LICENSE
└── README.md
```

More detail: [`backend/README.md`](backend/README.md) and [`frontend/README.md`](frontend/README.md).

## Getting started

Requirements: Python 3.11, Node.js 18+, a running PostgreSQL. Redis is optional.

### 1. Backend

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
```

Create `backend/.env`:

```env
DATABASE_URL=postgresql://user:password@localhost:5432/mrfood
GROQ_API_KEY=gsk_...
SECRET_KEY=a-random-value-of-at-least-32-characters
ALLOWED_ORIGINS=http://localhost:3000
ENVIRONMENT=development
REDIS_URL=redis://localhost:6379
BREVO_API_KEY=
```

```bash
uvicorn main:app --reload --port 8000 --env-file .env
```

API on http://localhost:8000, Swagger docs on http://localhost:8000/docs. Tables are created on first start.

> `main.py` exits immediately if `DATABASE_URL`, `GROQ_API_KEY` or `SECRET_KEY` are missing, and these are checked before any module loads, so always pass `--env-file`. Use `ENVIRONMENT=development` locally, because in production mode plain HTTP is redirected to HTTPS.

### 2. Frontend

```bash
cd frontend
npm install
npm run dev
```

The app runs on http://localhost:3000 and proxies `/api` to `http://localhost:8000` (or to `VITE_BACKEND_URL` if set). The frontend origin must be listed in the backend's `ALLOWED_ORIGINS`.

## Environment variables (backend)

| Variable | Required | Default | Description |
|---|---|---|---|
| `DATABASE_URL` | ✅ | — | PostgreSQL connection URL |
| `GROQ_API_KEY` | ✅ | — | Groq API key |
| `SECRET_KEY` | ✅ | — | Secret key, at least 32 characters |
| `ALLOWED_ORIGINS` | ⚠️ | empty | Frontend origins, comma-separated. If empty, browser requests are blocked by the CORS / Origin check |
| `GROQ_CHEFBOT_API_KEY` | | `GROQ_API_KEY` | Separate Groq key for ChefBot |
| `BREVO_API_KEY` | | empty | Brevo key for sending OTP emails |
| `MAIL_FROM` / `MAIL_FROM_NAME` | | `noreply@mrfood.app` / `Mr.Food` | Sender address and name |
| `REDIS_URL` | | `redis://localhost:6379` | If unreachable, caching is disabled and the app keeps running |
| `ENVIRONMENT` | | `production` | `development` disables the HTTP→HTTPS redirect |
| `SESSION_COOKIE_NAME` | | `mrfood_session` | Session cookie name |
| `SESSION_EXPIRE_DAYS` | | `7` | Session lifetime in days |
| `MAX_BODY_BYTES` | | `5242880` | Max request body (5 MB). Keep in sync with the photo size limit in `schemas.py` |

Frontend: `VITE_BACKEND_URL` (optional, build time). Leave it unset to use same-origin `/api`.

## Deployment

**Backend** (Docker, e.g. Render):

```bash
cd backend
docker build -t mrfood-backend .
docker run -p 8000:8000 --env-file .env mrfood-backend
```

The container runs `uvicorn` with 2 workers on port 8000. On a platform that builds from this repository, set the **root directory to `backend`**.

**Frontend** (any static host): set the root directory to `frontend`, build with `npm run build` and publish `dist/`. The host needs two rewrites, in this order:

1. `/api/*` → `https://<your-backend>/api/*` (a proxy rewrite, **not** a redirect)
2. `/*` → `/index.html` (SPA routing)

Netlify (`frontend/public/_redirects`):
```
/api/*  https://<your-backend>/api/:splat  200
/*      /index.html                        200
```

Vercel (`frontend/vercel.json`):
```json
{
  "rewrites": [
    { "source": "/api/:path*", "destination": "https://<your-backend>/api/:path*" },
    { "source": "/(.*)", "destination": "/index.html" }
  ]
}
```

If the API rewrite comes after the SPA rewrite, API calls get `index.html` back and the app cannot load any data.

## Security notes

- HTTP-only, `Secure`, `SameSite=Lax` session cookie; the database stores only the SHA-256 hash of the token
- CSRF protection: `Origin` is checked against `ALLOWED_ORIGINS` on every POST / PUT / PATCH / DELETE
- Security headers on every response (HSTS, CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy)
- Request bodies are size-limited before they are read
- Per-route rate limiting (SlowAPI) and per-user daily AI limits; the day rolls over on Turkey time (UTC+3)
- AI output is treated as untrusted and normalised before it is stored or returned
- OTP verification and the email / password change flows are hardened; unverified accounts and expired sessions / OTPs are cleaned up every 12 hours

## Data and translations

- `backend/foods.json` and `frontend/public/foods.json` must stay identical: the backend serves food suggestions from it and the frontend looks up photos by id.
- The backend returns fixed English messages and the frontend maps them to translations by exact string match (`frontend/src/utils/apiMessages.js`). When you change or add a backend message, update that file and all four locale files in `frontend/src/i18n/locales/`.

## License

Licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE). You may read, learn from and use this code for noncommercial purposes; commercial use is not permitted.
