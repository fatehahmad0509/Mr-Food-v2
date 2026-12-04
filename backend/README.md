# Mr.Food Backend

The API server of the Mr.Food app, built with FastAPI. It provides endpoints for user accounts, AI recipe generation, calorie tracking, calorie analysis from photos, the ChefBot chat, food suggestions, the leaderboard, promo codes and the admin panel.

## Tech stack

- **FastAPI** + **Uvicorn**
- **PostgreSQL** (SQLAlchemy 2, psycopg2)
- **Redis** (cache — optional)
- **Groq** (AI models)
- **Brevo** (email / OTP delivery)
- **SlowAPI** (rate limiting)

## Project structure

```
main.py            App entry point: middleware, routers, schema setup, cleanup task
database.py        SQLAlchemy connection
models.py          Database models
schemas.py         Pydantic schemas
auth.py            Session (cookie) handling
ai.py              Groq calls
mail.py            Email delivery via Brevo
redis_client.py    Redis cache helpers
usage_limits.py    Daily usage limits
body_limit.py      Request body size limit
routers/           API endpoints
foods.json         Food data
food_images/       Food images
```

## Environment variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `DATABASE_URL` | ✅ | — | PostgreSQL connection URL |
| `GROQ_API_KEY` | ✅ | — | Groq API key |
| `SECRET_KEY` | ✅ | — | Secret key (at least 32 characters) |
| `ALLOWED_ORIGINS` | ⚠️ | empty | Frontend origins, comma-separated (e.g. `http://localhost:3000,https://mrfood.app`). If empty, requests from the browser are blocked by the CORS / Origin check |
| `GROQ_CHEFBOT_API_KEY` | | `GROQ_API_KEY` | Separate Groq key for ChefBot |
| `BREVO_API_KEY` | | empty | Brevo key for sending emails (OTP) |
| `MAIL_FROM` | | `noreply@mrfood.app` | Sender email address |
| `MAIL_FROM_NAME` | | `Mr.Food` | Sender name |
| `REDIS_URL` | | `redis://localhost:6379` | Redis URL. If it cannot connect, caching is disabled and the app keeps running |
| `ENVIRONMENT` | | `production` | In `production`, HTTP requests are redirected to HTTPS. Use `development` locally |
| `SESSION_COOKIE_NAME` | | `mrfood_session` | Name of the session cookie |
| `SESSION_EXPIRE_DAYS` | | `7` | Session lifetime (days) |
| `MAX_BODY_BYTES` | | `5242880` (5 MB) | Maximum request body size |

Example `.env`:

```env
DATABASE_URL=postgresql://user:password@localhost:5432/mrfood
GROQ_API_KEY=gsk_...
SECRET_KEY=a-random-value-of-at-least-32-characters
ALLOWED_ORIGINS=http://localhost:3000
ENVIRONMENT=development
REDIS_URL=redis://localhost:6379
BREVO_API_KEY=
```

> **Note:** `main.py` checks the required variables before any module is loaded. Pass the `.env` file with `--env-file` as shown below; otherwise the app exits with a "missing environment variables" error.

## Running locally

Requirements: Python 3.11 and a running PostgreSQL. Redis is optional.

```bash
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt

uvicorn main:app --reload --port 8000 --env-file .env
```

- API: http://localhost:8000
- Swagger docs: http://localhost:8000/docs

Tables are created automatically on first start (`init_database()`). Schema changes to existing tables are not applied automatically; apply them manually (SQL) or with Alembic.

## Running with Docker

```bash
docker build -t mrfood-backend .
docker run -p 8000:8000 --env-file .env mrfood-backend
```

The container starts `uvicorn` with 2 workers on port 8000.

## Updating dependencies

`requirements.txt` pins every package, including transitive ones, so each deploy installs exactly the same versions. It is generated from `requirements.in`, which lists only the direct dependencies. Do not edit `requirements.txt` by hand.

Why: the hosting platform builds without a cache, and unpinned transitive packages are re-resolved on every deploy. A new release of one of them (`opentelemetry-api` 1.46.0) once made every request return HTTP 500.

To add or upgrade a package, edit `requirements.in` and regenerate the lock file on Linux with Python 3.11, the same target as the Dockerfile:

```bash
docker run --rm -v "$PWD":/app -w /app python:3.11-slim sh -c   "pip install -q pip-tools && pip-compile --strip-extras -o requirements.txt requirements.in"
```

Then test the app before pushing, because a push to `main` deploys automatically.

## API endpoints

All endpoints start with the `/api` prefix. See `/docs` for details and schemas.

| Area | Endpoints |
|---|---|
| Sign-up / login | `POST /register`, `POST /register/verify`, `POST /register/resend-otp`, `POST /login`, `POST /logout` |
| Password reset | `POST /auth/forgot-password`, `POST /auth/reset-password` |
| User | `GET /user/me`, `PUT /user/profile`, `PUT /user/change-username`, `POST /user/change-email/request` · `/verify`, `POST /user/change-password/request` · `/verify`, `POST /user/delete-account/request`, `DELETE /user/me` |
| Recipes | `POST /recipe/generate`, `GET /recipe/history`, `GET /recipe/limit` |
| Calories | `POST /calorie/log`, `GET /calorie/log` |
| Calories from photo | `POST /calorie-photo/analyze`, `GET /calorie-photo/limit` |
| ChefBot | `POST /chefbot`, `GET /chefbot/limit` |
| Food suggestions | `GET /food-suggest`, `GET /food-suggest/limit` |
| Leaderboard | `GET /leaderboard` |
| Promo | `POST /promo/redeem` |
| Admin | `GET /admin/users`, `GET` · `DELETE /admin/users/{id}`, `PUT /admin/users/{id}/role` · `/ban` · `/unban`, `GET /admin/stats`, `GET /admin/sessions`, `DELETE /admin/sessions/{id}`, `POST /admin/promo`, `DELETE /admin/promo/{code}` |

## Security and background jobs

- Authentication uses an HTTP-only session cookie; the database stores the SHA-256 hash of the token.
- For POST/PUT/PATCH/DELETE requests the `Origin` header is checked against `ALLOWED_ORIGINS` (CSRF protection).
- Security headers (HSTS, CSP, X-Frame-Options, etc.) are added to every response.
- AI endpoints have daily per-user limits (the day rolls over on Turkey time).
- A background task runs every 12 hours and deletes old limit records, expired sessions and OTPs, and accounts not verified within 24 hours.
