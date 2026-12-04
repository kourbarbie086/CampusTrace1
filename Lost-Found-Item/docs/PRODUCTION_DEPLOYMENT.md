# CampusTrace Production Deployment Guide

## 1. Hosting Architecture Options & Comparison

| Option | Architecture | Pros | Trade-offs | Best For |
| :--- | :--- | :--- | :--- | :--- |
| **Option A (Recommended): Single-Origin PaaS** (e.g., **Render Web Service** or **Railway** + **MongoDB Atlas**) | Express serves `/api/*` and the built `dist/` React bundle (`SERVE_FRONTEND=true`) on one HTTPS domain | **Same-origin** cookies (`COOKIE_SAME_SITE=lax` works everywhere, including Safari/iOS ITP); zero cross-origin CORS issues; simplest setup and rollback | Static assets served by Node instead of an edge CDN | Campus portals & fast, reliable production launches |
| **Option B: Split Hosting** (e.g., **Vercel / Netlify** for `dist/` + **Render / Railway** for Express + **MongoDB Atlas**) | Frontend on `https://app.example.com`; Backend on `https://api.example.com`; `VITE_API_BASE_URL` points to backend | Edge CDN caching for frontend; independent scaling | Requires `COOKIE_SAME_SITE=none`, `COOKIE_SECURE=true`, strict `CLIENT_ORIGIN`, and HTTPS on both domains; browsers with strict third-party cookie blocking (e.g., Safari Private) may require a custom subdomain CNAME proxy | High-traffic static frontends |
| **Option C: Self-Hosted VPS + Nginx** (Ubuntu VM + PM2/systemd + Nginx TLS + **MongoDB Atlas**) | Nginx terminates HTTPS (`443`), serves `dist/`, and reverse-proxies `/api/*` to `127.0.0.1:5000` | Full control, same-origin cookies, low cost | Requires OS patching, TLS certificate renewal (Certbot), and process supervision | Campus IT-managed servers |

---

## 2. How Frontend, Backend, and Cookies Communicate Securely

### Option A / Option C (Same-Origin)
* Frontend calls `/api/...` (leaving `VITE_API_BASE_URL` empty).
* Backend sets:
  * `NODE_ENV=production`
  * `SERVE_FRONTEND=true` (for Option A)
  * `CLIENT_ORIGIN=https://campustrace.yourdomain.edu`
  * `COOKIE_SAME_SITE=lax`
  * `COOKIE_SECURE=true` (automatic when `NODE_ENV=production`)
* Express sets `app.set('trust proxy', 1)` so `Secure` cookies and rate limiters work properly behind platform TLS reverse proxies.

### Option B (Split Domains)
* Frontend build sets `VITE_API_BASE_URL=https://api.yourdomain.edu`.
* Backend sets:
  * `NODE_ENV=production`
  * `SERVE_FRONTEND=false`
  * `CLIENT_ORIGIN=https://campustrace.yourdomain.edu`
  * `COOKIE_SAME_SITE=none`
  * `COOKIE_SECURE=true` (mandatory for `SameSite=None`)
* Both frontend and backend **must** use HTTPS. Every mutating request (`POST`, `PATCH`, `PUT`, `DELETE`) is validated by `verifyOrigin` against `CLIENT_ORIGIN` to block CSRF.

---

## 3. Port Configuration & Local macOS Port 5000 Note

* **Production:** PaaS providers (Render, Railway, Fly.io, Heroku) automatically inject `PORT`. `server/src/config/env.js` reads `Number(process.env.PORT) || 5000` so Express binds the provider-assigned port automatically.
* **macOS Local Development Note:** macOS AirPlay Receiver (`AirTunes`) binds port `5000` (`:::5000`) by default, causing `EADDRINUSE` if Express attempts to bind `5000`.
  * **Without changing `.env`:** Start Express with `PORT=5001 npm --prefix server start` and Vite with `VITE_API_TARGET=http://localhost:5001 npm run dev`.
  * **Or permanently on your Mac:** Either set `PORT=5001` in `server/.env` + `VITE_API_TARGET=http://localhost:5001` in root `.env.local`, or disable **AirPlay Receiver** in macOS System Settings.

---

## 4. Pre-Launch Steps (Do Not Run Publicly Without Approval)

1. Provision a **MongoDB Atlas** cluster (M0+ for pilot, M10+ for production backups) with IP allowlist restricted to your backend host's egress IPs (avoid permanent `0.0.0.0/0`).
2. Create a dedicated Atlas database user with `readWrite` permissions scoped strictly to the `campustrace` database.
3. Generate a unique 64+ byte random `JWT_SECRET` (`node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"`).
4. Configure production environment variables on your hosting provider (never commit `.env`).
5. Build the frontend (`npm run build`) and install server production dependencies (`npm --prefix server ci --omit=dev`).
6. Run the initial admin provisioning script once against production DB (`npm --prefix server run seed:admin`).
7. Sync MongoDB indexes (see `DATABASE_BACKUP_AND_RESTORE.md`).
8. Verify `GET /api/health` returns `200 OK` and `database.connected: true`, then execute the smoke test checklist.
