# Smoke Test & Manual Browser Verification Checklist

> **Browser Automation Status:** Automated Chrome DevTools testing is not enabled on this machine (`DevToolsActivePort` missing). Complete this manual verification checklist in Chrome/Safari/Firefox before public launch.

---

## 1. Local Startup Commands (If Testing on macOS)
If macOS AirPlay Receiver occupies port `5000`:
```bash
# Terminal 1 (Backend)
PORT=5001 npm --prefix server start

# Terminal 2 (Frontend)
VITE_API_TARGET=http://localhost:5001 npm run dev
```
Open `http://localhost:5173`.

---

## 2. Manual Browser Verification Checklist (Task E)

### A. Authentication & Route Guards
- [ ] **Unauthenticated Redirect:** Open `/dashboard` and `/admin` in a clean incognito window -> both redirect to `/login`.
- [ ] **Invalid Credentials:** Submit wrong roll number/password on `/login` -> displays inline error alert, stays on `/login`, no cookie set in DevTools (`Application -> Cookies` shows no JWT readable by JS; `HttpOnly` flag present on valid login).
- [ ] **Admin Login & Refresh:** Log in as `admin` -> lands on `/admin`; refresh page (`Cmd+R`) -> remains authenticated on `/admin`.
- [ ] **Role Isolation:** Log in as a student and manually visit `/admin` -> immediately redirected away to `/`.
- [ ] **Logout:** Click **Sign Out** -> redirects to `/login`; refreshing or visiting `/dashboard` stays on `/login`.

### B. Admin Student Management (`/admin/actions` -> Manage Students)
- [ ] **Create Student:** Click `+ Add Student`, enter roll number, email, generated temporary password, name, department, year, hostel -> success toast appears and student appears in table with `Temp PW` badge.
- [ ] **Search & Filter:** Search by roll number, name, and email; filter by Department and Status (`Active`/`Suspended`); test pagination if >10 students exist.
- [ ] **View & Edit Student:** Click `View` to inspect details modal; click `Edit` to update name/department/hostel and verify changes persist on refresh.
- [ ] **Suspend & Activate:** Click `Deactivate` on a student -> status badge turns `Suspended`; verify that student cannot log in (and any existing session is rejected on refresh). Click `Activate` to restore.
- [ ] **Reset Password:** Click `Reset PW`, set a temporary password, and verify student is forced to change password on next login.
- [ ] **Delete Student:** Click `Delete`, confirm in modal -> student removed from table.

### C. Forced Password Change & Profile Management
- [ ] **Forced Password Change:** Log in as newly created student (`mustChangePassword: true`) -> automatically redirected to `/change-password`. Attempting to open `/dashboard` redirects back to `/change-password`.
- [ ] **Complete Password Change:** Submit mismatched confirmation or weak password -> inline validation error shown. Submit valid new password -> redirects to `/setup-profile`.
- [ ] **Profile Setup & Edit:** Complete 2-step Profile Setup -> lands on `/dashboard`. Visit `/profile`, edit phone/hostel, save, refresh page -> changes persist.
- [ ] **Voluntary Password Change (`/profile`):** Test incorrect current password (error), then valid password change (success toast), and log back in with the new password.

### D. Lost & Found, Claims, and Chat
- [ ] **Create & Edit Listings:** Report a Lost item and a Found item (including an image upload < 5MB) in `/campus` and `/hostel` (verify Day Scholars cannot post/claim in `/hostel`). Refresh and confirm MongoDB persistence. Edit and delete an owned listing via `/item/:id`.
- [ ] **Search & Filters:** Filter by `Lost`/`Found`, category, location, department, status, date, and keyword search.
- [ ] **Claim Workflow:**
  1. Student A posts a Found item.
  2. Student B submits an ownership claim on `/item/:id` with verification details -> sees `Pending Review` status and sees claim under **My Claim Requests** on `/dashboard`.
  3. Admin reviews claim under `/admin/actions` -> **Review Claims** -> clicks **Approve** -> item status changes to `claimed`.
  4. Verify a second claim on the same item cannot also be approved.
- [ ] **Chat & Resolution:** Student B and Student A open `/chat`, exchange messages, refresh the page (`Cmd+R`) to confirm persistence in MongoDB, and click **Mark Returned** -> item status updates to `returned` and chat locks as `resolved`.

### E. Responsive Layout, Console & Network Checks
- [ ] Check Chrome DevTools **Console** across all pages -> zero uncaught React errors or CORS/Origin errors.
- [ ] Check **Network** tab -> confirm `/api/*` calls return expected `2xx` responses and no `passwordHash`, `JWT_SECRET`, or `MONGO_URI` appears in any payload.
- [ ] Test at mobile width (`375px`) and desktop width (`1280px`) -> sidebar hamburger menu, tables (mobile card layout), modals, and chat view render cleanly without horizontal overflow.

---

## 3. Post-Deploy Production Smoke Test
After deploying to production HTTPS:
1. `curl -sS https://your-domain/api/health` -> returns `{"success":true,"status":"ok","service":"campustrace-api","database":{"state":"connected","connected":true},...}` (no `host`/`name` leaked).
2. `curl -sS -X POST https://your-domain/api/auth/login -H "Content-Type: application/json" -d '{}'` (without `Origin`) -> returns `403` Origin CSRF rejection.
3. Log in as seeded admin in browser over HTTPS -> verify `Set-Cookie` has `HttpOnly`, `Secure`, and expected `SameSite`.
4. Provision one test student, verify forced password change + item creation + cleanup.
