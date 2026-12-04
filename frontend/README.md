# Mr.Food Frontend

The web interface of the Mr.Food app, built with React + Vite. It is designed mobile-first and works with the [Mr.Food Backend](https://github.com/fatehahmad0509/Mr-Food-Backend) API.

## Features

- Sign-up and login with email + OTP verification
- AI recipe generation and recipe history
- Calorie log and calorie analysis from photos
- ChefBot: a cooking assistant chat
- Food suggestions
- Leaderboard (XP / streak)
- Profile settings, light/dark theme
- 4 languages: Turkish, English, Russian, Azerbaijani. English is the default for first-time visitors (the browser language is not used); the choice is saved in `localStorage` (`mrfood_lang`)
- Admin panel: users with the `admin` role see it instead of the regular app (statistics, user management, active sessions, promo codes)

## Tech stack

- **React 18**, **React Router 6**
- **Vite 6**
- **axios** (API client)
- **i18next / react-i18next** (localization)
- **framer-motion** (animations)
- **Phosphor Icons** and the **Inter** font (via CDN)

## Project structure

```
index.html
vite.config.js
public/
  foods.json         Food data
  food_images/       Food images
  logo.png
src/
  main.jsx           Entry point
  App.jsx            Routes
  api/client.js      axios client (backend URL is set here)
  components/        Shared components (layouts, card, toast, splash…)
  context/           AuthContext, ThemeContext
  i18n/              Language setup and translation files (tr, en, ru, az)
  pages/             Pages
  utils/             Helper functions
```

## Pages

| Path | Page |
|---|---|
| `/login` | Login |
| `/register` | Sign-up / onboarding |
| `/` | Home |
| `/create` | Create recipe |
| `/history` | Recipe history |
| `/calorie` | Calorie log |
| `/calorie-photo` | Calories from photo |
| `/chefbot` | ChefBot |
| `/suggest` | Food suggestions |
| `/leaderboard` | Leaderboard |
| `/profile` | Profile |

Every page except `/login` and `/register` requires login. When the API returns 401, the user is logged out automatically.

Users with the `admin` role get the admin panel (`AdminLayout`) at `/` instead of the pages above. It has four tabs: statistics, users (role, ban/unban, delete), sessions (terminate) and promo codes (create).

## Setup and running

Requirement: Node.js 18+

```bash
npm install
npm run dev
```

The dev server runs at http://localhost:3000.

| Command | Description |
|---|---|
| `npm run dev` | Development server (port 3000) |
| `npm run build` | Production build (into `dist/`) |
| `npm run preview` | Preview the production build locally |

## Backend URL

The backend URL is set with the `VITE_BACKEND_URL` environment variable. If it is not set, requests go to `/api` on the same origin: in development the Vite dev server proxies them to `http://localhost:8000`, in production your hosting must rewrite `/api/*` to the backend.

To work with a local backend, create a `.env` file in the project root:

```env
VITE_BACKEND_URL=http://localhost:8000
```

Also add the frontend origin (e.g. `http://localhost:3000`) to `ALLOWED_ORIGINS` on the backend. Requests are sent with cookies (`withCredentials`), so you will get a CORS error if the origin is not listed.

> Variables starting with `VITE_` are embedded into the code at build time. Restart the dev server or rebuild after changing them.

## Deployment

The `dist/` folder produced by `npm run build` can be uploaded to any static hosting service (Vercel, Netlify, Render Static Site, etc.). The app uses client-side routing, so all paths must be rewritten to `index.html` (SPA rewrite).

Unless you build with `VITE_BACKEND_URL`, the app calls the API at `/api` on its own domain, so the hosting also needs a rewrite (proxy, not redirect) from `/api/*` to the backend. Put it **before** the SPA rewrite. Otherwise the SPA rewrite answers API calls with `index.html` and the app cannot load any data.

The session cookie is `SameSite=Lax`, so the browser must reach the API on the same site as the frontend. This rewrite does that. Calling the backend's own domain from the frontend breaks login.

Examples (replace `https://<your-backend>` with the backend URL):

Netlify: `public/_redirects`
```
/api/*  https://<your-backend>/api/:splat  200
/*      /index.html                        200
```

Vercel: `vercel.json`
```json
{
  "rewrites": [
    { "source": "/api/:path*", "destination": "https://<your-backend>/api/:path*" },
    { "source": "/(.*)", "destination": "/index.html" }
  ]
}
```

Render Static Site: under *Redirects/Rewrites*, add `/api/*` → `https://<your-backend>/api/*` (Rewrite) first, then `/*` → `/index.html` (Rewrite).
