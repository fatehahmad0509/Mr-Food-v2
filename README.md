# Mr.Food Backend v2

Production-ready FastAPI backend for the Mr.Food recipe and calorie tracking PWA.

## What's new in v2

| Feature | v1 | v2 |
|---|---|---|
| Auth | JWT tokens | Server-side sessions (PostgreSQL + HttpOnly cookie) |
| Recipe history | Client-side localStorage | PostgreSQL `recipes` table |
| Calorie logs | Client-side localStorage | PostgreSQL `calorie_logs` table |
| Food suggest | `food_cards` DB table | `foods.json` file |
| Roles | `is_plus` boolean | `role` VARCHAR (`user` / `plus` / `admin`) |
| ChefBot | Inline in `main.py` | Extracted to `ai.py` |
| Security headers | None | Full HSTS, CSP, X-Frame-Options, etc. |
| MIME detection | Hardcoded `image/jpeg` | Auto-detected from base64/data-URL |
| Redis | None | Cache for leaderboard, histories, user data, OTP |
| Email | None | Brevo (OTP for account changes + password reset) |
| Admin panel | None | Full CRUD + sessions + stats |
| Docker | None | Dockerfile + docker-compose |

---

## Project structure

```
mrfood-backend/
├── main.py               # FastAPI app, middleware, startup, routers
├── models.py             # SQLAlchemy ORM models
├── database.py           # DB engine & session factory
├── redis_client.py       # Redis helpers (graceful fallback)
├── auth.py               # Session management, FastAPI dependencies
├── ai.py                 # Gemini: recipe, ChefBot, food photo
├── mail.py               # Brevo email sender
├── schemas.py            # Pydantic request/response models
├── foods.json            # 210 Turkish foods for /api/food-suggest
├── routers/
│   ├── user.py           # /api/user/*, /api/auth/*
│   ├── recipe.py         # /api/recipe/*
│   ├── calorie.py        # /api/calorie/*
│   ├── chefbot.py        # /api/chefbot/*
│   ├── food_suggest.py   # /api/food-suggest/*
│   ├── calorie_photo.py  # /api/calorie-photo/*
│   ├── leaderboard.py    # /api/leaderboard
│   ├── promo.py          # /api/promo/*
│   └── admin.py          # /api/admin/*
├── Dockerfile
├── docker-compose.yml
├── .dockerignore
├── .env.example
└── requirements.txt
```

---

## Local development

### 1. Prerequisites

- Python 3.11+
- PostgreSQL 15+
- Redis 7+

### 2. Install dependencies

```bash
python -m venv venv
source venv/bin/activate       # Windows: venv\Scripts\activate
pip install -r requirements.txt
```

### 3. Configure environment

```bash
cp .env.example .env
# Edit .env with your values
```

### 4. Run

```bash
uvicorn main:app --reload --port 8000
```

### 5. Docker Compose (all services)

```bash
cp .env.example .env
# Edit .env
docker compose up --build
```

---

## Deploy on Render.com

### Step 1 — Create a PostgreSQL service

1. Render Dashboard → **New → PostgreSQL**
2. Name: `mrfood-db` | Region: Frankfurt (closest to TR)
3. Plan: Free or Starter
4. Copy the **Internal Database URL** — you'll need it for `DATABASE_URL`

### Step 2 — Create a Redis service

1. Render Dashboard → **New → Redis**
2. Name: `mrfood-redis` | Same region
3. Plan: Free
4. Copy the **Internal Redis URL** — needed for `REDIS_URL`

### Step 3 — Create a Web Service

1. Render Dashboard → **New → Web Service**
2. Connect your GitHub repository
3. Settings:
   - **Runtime:** Docker
   - **Dockerfile Path:** `./Dockerfile`
   - **Instance Type:** Free or Starter

### Step 4 — Set environment variables

In the Web Service → **Environment** tab, add:

| Variable | Value |
|---|---|
| `DATABASE_URL` | Internal URL from Step 1 |
| `REDIS_URL` | Internal URL from Step 2 |
| `GEMINI_API_KEY` | Your Google AI Studio key |
| `BREVO_API_KEY` | Your Brevo API key |
| `MAIL_FROM` | `noreply@mrfood.app` |
| `MAIL_FROM_NAME` | `Mr.Food` |
| `SECRET_KEY` | Run `python -c "import secrets; print(secrets.token_hex(32))"` |
| `ENVIRONMENT` | `production` |
| `SESSION_COOKIE_NAME` | `mrfood_session` |
| `SESSION_EXPIRE_DAYS` | `7` |
| `ALLOWED_ORIGINS` | Your Render URL, e.g. `https://mrfood.onrender.com` |

### Step 5 — Deploy

Click **Manual Deploy → Deploy Latest Commit**. First deploy ~2-3 minutes.

---

## Creating the first admin user

After the first successful deploy, run this SQL on your PostgreSQL database:

```sql
-- Via Render dashboard: db service → Shell
UPDATE users SET role = 'admin' WHERE username = 'your_username';
```

Or use the Render Shell for the **db** service and run `psql`:

```bash
psql $DATABASE_URL
UPDATE users SET role = 'admin' WHERE username = 'your_admin_username';
\q
```

---

## API reference

### Authentication

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/register` | Register; sets session cookie |
| POST | `/api/login` | Login; sets session cookie |
| POST | `/api/logout` | Destroy session |

### User

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/user/me` | Current user profile |
| PUT | `/api/user/profile` | Update full_name / goal / daily_calorie_goal |
| DELETE | `/api/user/me` | Delete account (requires password) |
| POST | `/api/user/change-email/request` | Send OTP to change email |
| POST | `/api/user/change-email/verify` | Confirm with OTP |
| POST | `/api/user/change-username/request` | Send OTP to change username |
| POST | `/api/user/change-username/verify` | Confirm with OTP |
| POST | `/api/user/change-password/request` | Send OTP to change password (logged in) |
| POST | `/api/user/change-password/verify` | Confirm with OTP + new password |
| POST | `/api/auth/forgot-password` | Send reset OTP to email |
| POST | `/api/auth/reset-password` | Reset password with OTP |

### App features

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/recipe/generate` | Generate recipe (Gemini) |
| GET | `/api/recipe/history` | Recipe history (DB + Redis cache) |
| POST | `/api/calorie/log` | Save calorie log + update streak |
| GET | `/api/calorie/log` | Calorie log history |
| POST | `/api/chefbot` | ChefBot conversation |
| GET | `/api/chefbot/limit` | ChefBot daily limit |
| GET | `/api/food-suggest` | Random food suggestion (from JSON) |
| GET | `/api/food-suggest/limit` | Food suggest daily limit |
| POST | `/api/calorie-photo/analyze` | Analyze food photo (Gemini Vision) |
| GET | `/api/calorie-photo/limit` | Photo analysis daily limit |
| GET | `/api/leaderboard` | XP leaderboard (Redis cached 50 min) |
| POST | `/api/promo/redeem` | Redeem promo code |

### Admin (`role=admin` only)

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/admin/users` | List users (paginated) |
| GET | `/api/admin/users/{id}` | User detail |
| DELETE | `/api/admin/users/{id}` | Delete user |
| PUT | `/api/admin/users/{id}/role` | Change user role |
| GET | `/api/admin/stats` | Platform statistics |
| GET | `/api/admin/sessions` | Active sessions list |
| DELETE | `/api/admin/sessions/{id}` | Terminate session |
| POST | `/api/admin/promo` | Create promo code |
| DELETE | `/api/admin/promo/{code}` | Delete promo code |

---

## Daily limits

| Feature | Free | Plus |
|---|---|---|
| Recipe generation | 2 / day | 20 / day |
| Food suggest | 2 / day | 20 / day |
| ChefBot messages | 5 / day | 50 / day |
| Calorie photo analysis | 1 / day | 10 / day |

---

## Redis cache TTLs

| Cache | Key | TTL |
|---|---|---|
| Leaderboard | `leaderboard:top30` | 50 min |
| Recipe history | `recipe_history:{user_id}` | 10 min |
| Calorie log | `calorie_log:{user_id}` | 10 min |
| User profile | `user_me:{user_id}` | 5 min |
| OTP tokens | `otp:{user_id}:{action}` | 10 min |

If Redis is unavailable the app continues without cache (graceful fallback to DB).

---

## Security features

- **HttpOnly session cookies** — no JWT tokens exposed to JS
- **HSTS** — forces HTTPS for 1 year including subdomains
- **CSP** — strict Content-Security-Policy
- **X-Frame-Options: DENY** — prevents clickjacking
- **X-Content-Type-Options: nosniff**
- **Referrer-Policy: strict-origin-when-cross-origin**
- **Permissions-Policy** — disables geolocation, mic, camera
- **HTTPS redirect** — HTTP → HTTPS in production
- **OTP hashing** — OTP codes hashed with bcrypt in DB, never returned in response
- **User enumeration protection** — forgot-password always returns same message
- **Session termination** — password reset invalidates all sessions
- **Admin isolation** — admin users cannot use app features
