# Rollback Procedure & Known Limitations

## 1. Rollback Procedure

### Application Rollback (Zero Data Loss)
1. **PaaS (Render / Railway / Vercel):** Select the previous healthy deployment in the dashboard and click **Rollback / Redeploy**.
2. **VPS / Git Tag:**
   ```bash
   git checkout <last-known-good-commit-or-tag>
   npm ci && npm run build
   npm --prefix server ci --omit=dev
   # Restart backend process (pm2 / systemd)
   ```
3. **Never** run destructive database commands (`dropDatabase`, `deleteMany({})`) during a rollback.

### Database Rollback (Only If Data Corruption Occurred)
1. Put backend into maintenance mode (stop Express writes) so no new writes occur during restore.
2. Restore from the latest pre-deploy snapshot (Atlas Cloud Backup restore or `mongorestore` from the `.gz` archive taken prior to deployment).
3. Verify `GET /api/health` and run the post-deploy smoke test before reopening traffic.

---

## 2. Known Limitations & Outstanding Issues

1. **macOS Local Port 5000 Conflict:** macOS AirPlay Receiver occupies port `5000`. Use `PORT=5001` + `VITE_API_TARGET=http://localhost:5001` locally (or disable AirPlay Receiver).
2. **Base64 Image Storage in MongoDB:** Item photos (up to 5MB binary / ~7MB base64) are stored directly in `Item.image` inside MongoDB documents (`16MB` BSON document cap). This works cleanly for campus pilot scale, but moving to object storage (S3 / Cloudflare R2 / Cloudinary) is recommended if traffic or retention grows substantially.
3. **Non-Real-Time Chat Delivery:** Messages persist in MongoDB and load on view/send/refresh rather than pushing over WebSockets (`Socket.IO`). Live cross-tab updates require a refresh or switching conversations.
4. **In-Memory Rate Limiter:** `express-rate-limit` uses the default in-memory store, which is ideal for a single backend instance; scaling horizontally across multiple backend containers would require a shared Redis store.
5. **Pre-Existing Unrelated Frontend Lint Issues:** `npm run lint` reports 2 unused-variable errors in unmodified legacy code (`getPageTitle` in `src/components/Navbar.jsx`, `err` in `src/pages/HelpSupportPage.jsx`) and 1 `react-hooks/exhaustive-deps` warning in `src/pages/LandingPage.jsx`.
6. **Manual Browser Verification Pending:** Chrome DevTools remote debugging was not active in the local environment, so interactive browser testing should be completed manually using `docs/SMOKE_TEST_AND_BROWSER_CHECKLIST.md` prior to public launch.
