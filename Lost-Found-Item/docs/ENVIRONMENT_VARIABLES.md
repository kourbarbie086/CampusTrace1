# Environment Variable Reference (No Secret Values)

> Never commit `.env` files or paste secret values into documentation, source code, or frontend variables.

---

## 1. Backend Variables (`server/.env` / Hosting Provider Env)

| Variable | Required | Dev Default | Production Setting | Purpose |
| :--- | :---: | :--- | :--- | :--- |
| `PORT` | No | `5000` | Assigned by host (e.g., `10000`) | HTTP port Express listens on |
| `NODE_ENV` | Yes | `development` | `production` | Enables secure cookie defaults, redacts stack traces & DB host details |
| `MONGO_URI` | Yes | Local or Atlas URI | MongoDB Atlas SRV URI (`/campustrace`) | Mongoose connection string |
| `JWT_SECRET` | Yes | 128-char hex secret | Unique 64+ byte random secret | Signs & verifies JWT auth tokens |
| `JWT_EXPIRES_IN` | No | `7d` | `7d` (or `1d`–`7d`) | JWT and cookie lifetime |
| `COOKIE_NAME` | No | `campustrace_token` | `campustrace_token` | Name of HTTP-only auth cookie |
| `COOKIE_SAME_SITE` | No | `lax` | `lax` (same-origin) or `none` (split-domain) | Cookie SameSite policy |
| `COOKIE_SECURE` | No | `false` on HTTP localhost | `true` (auto-enabled in prod) | Restricts cookie transmission to HTTPS |
| `CLIENT_ORIGIN` | Yes | `http://localhost:5173` | `https://your-frontend-domain.edu` | Comma-separated allowed origins for CORS & CSRF `Origin` checks (cannot contain `localhost` in prod) |
| `MAX_JSON_SIZE` | No | `8mb` | `8mb` | Request body size cap (supports 5MB base64 item image uploads) |
| `ENABLE_LEGACY_MIGRATION` | No | `true` | `false` | Controls `POST /api/items/migrate`; keep `false` in production unless running a controlled migration |
| `SERVE_FRONTEND` | No | `false` | `true` (single-service) / `false` (split) | Serves built `dist/` static files from Express |
| `INITIAL_ADMIN_ROLL` | Seed only | `admin` | e.g., `admin` | Roll/ID created by `npm run seed:admin` |
| `INITIAL_ADMIN_PASSWORD` | Seed only | Local admin password | Strong unique password (8–72 chars, letters + numbers) | Initial admin password hashed with `bcrypt` during `seed:admin` (remove after seeding if desired) |

---

## 2. Frontend Build & Dev Variables (`.env` / Hosting Build Env)

> **Warning:** Anything prefixed with `VITE_` is embedded in public browser JavaScript. Never put secrets or database URIs in `VITE_*` variables.

| Variable | Required | Dev Default | Production Setting | Purpose |
| :--- | :---: | :--- | :--- | :--- |
| `VITE_API_BASE_URL` | Split-domain only | Unset (uses `/api`) | Unset (same-origin) or `https://api.yourdomain.edu` | Base origin for `src/utils/api.js` API calls |
| `VITE_API_TARGET` | Dev proxy only | `http://localhost:5000` | Unused | Overrides Vite dev proxy target (e.g., `http://localhost:5001` on macOS) |
