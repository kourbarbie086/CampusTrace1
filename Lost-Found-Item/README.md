# CampusTrace — Campus Lost & Found Platform

CampusTrace is a full-stack web application designed for college campuses and residential hostels to help students report lost belongings, list found items, verify ownership through an admin-reviewed claim workflow, and coordinate safe handovers via in-app messaging.

---

## Key Features

### Role-Based & Admin-Controlled Authentication
* **No Public Self-Registration:** Only authenticated administrators can provision student accounts, preventing unauthorized access from outside the campus.
* **HTTP-Only Cookie JWT Sessions:** Signed JSON Web Tokens stored in `HttpOnly` cookies (never in `localStorage`), with `tokenVersion` session revocation.
* **Forced Password Change:** Newly provisioned and admin-reset student accounts must replace their temporary password before accessing any dashboard or listing APIs.
* **Account Lifecycle Controls:** Admins can create, search, filter, paginate, view, edit, activate/deactivate (suspend), reset passwords, and delete student accounts.

### Lost & Found Management
* **Dedicated Campus & Hostel Hubs:** Separate views and location lists for academic/common campus areas and hostel blocks, with Day Scholar restrictions on hostel listings.
* **Rich Listings & Image Uploads:** Report lost or found items with categories, dates, locations, and optional photos (JPEG/PNG/WEBP/GIF up to 5MB).
* **Search, Filtering & Pagination:** Filter by item type, category, location, department, hostel, status, date range, and keyword search.
* **30-Day Visibility Window:** Students view active listings from the past 30 days, while administrators maintain full historical oversight.

### Verified Claim Workflow & Handover Messaging
* **Ownership Verification Claims:** Students submit identifying details when claiming found items and track `pending`, `approved`, or `rejected` status on their dashboard.
* **Conflict Prevention:** Approving one claim automatically closes competing pending claims on the same item and opens a handover chat thread.
* **Participant-Isolated Messaging:** Peer-to-peer chat between finder and claimant with read-only admin moderation monitoring and `Mark Returned` case resolution.

---

## Technology Stack

* **Frontend:** React 19, Vite, React Router DOM, React Hot Toast, Custom CSS Design System
* **Backend:** Node.js, Express.js, Helmet, CORS, Express Rate Limit, Cookie Parser
* **Database & ODM:** MongoDB (Atlas or local MongoDB), Mongoose
* **Security & Auth:** `bcrypt` password hashing, `jsonwebtoken` (HTTP-only cookies), strict Origin CSRF validation, NoSQL operator sanitization, RBAC middleware

---

## Project Structure

```text
Lost-Found-Item/
├── docs/                               # Production deployment, env, backup & QA guides
├── server/                             # Express + Mongoose backend API
│   ├── scripts/seedAdmin.js            # Idempotent initial admin provisioning script
│   ├── src/
│   │   ├── config/                     # Environment & MongoDB connection config
│   │   ├── controllers/                # Auth, admin, profile, items, claims, chats logic
│   │   ├── middleware/                 # Auth, RBAC, CSRF/Origin, rate limit, error handling
│   │   ├── models/                     # User, Item, Claim, Chat, Message, AuditLog schemas
│   │   ├── routes/                     # REST API route definitions
│   │   ├── utils/                      # JWT cookie & bcrypt password helpers
│   │   ├── app.js                      # Express application setup
│   │   └── server.js                   # Server bootstrap & graceful shutdown
│   ├── tests/                          # Automated backend test suites (Phases 1–7)
│   ├── .env.example                    # Backend environment template
│   └── package.json
├── src/                                # React 19 frontend
│   ├── assets/Logo.jpg                 # CampusTrace logo
│   ├── components/                     # Navbar, Sidebar, Footer, ItemCard, ItemModal, StatsCard
│   ├── context/AuthContext.jsx         # Session hydration & auth state provider
│   ├── data/mockDatabase.js            # Static category, department, hostel & location lists
│   ├── pages/                          # Login, ChangePassword, ProfileSetup, Dashboard, Campus, Hostel, ItemDetail, Chat, Profile, HelpSupport, Admin pages
│   ├── utils/                          # API client, password policy, formatters, migration helper
│   ├── App.jsx                         # Router & role-based route guards
│   ├── index.css                       # Global theme variables & utility styles
│   └── main.jsx                        # React DOM entry point
├── .env.example                        # Optional frontend Vite env template
├── eslint.config.js                    # ESLint 9 configuration
├── index.html                          # HTML shell
├── package.json                        # Frontend scripts & dependencies
└── vite.config.js                      # Vite build & API proxy config
```

---

## Installation & Setup

### Prerequisites
* **Node.js** v20+ (tested on Node v24)
* **MongoDB** (MongoDB Atlas cluster or local MongoDB Server / Compass)

### 1. Install Dependencies
```bash
# Frontend dependencies
npm install

# Backend dependencies
npm --prefix server install
```

### 2. Configure Environment Variables
Copy the backend template and fill in your values (never commit `server/.env`):
```bash
cp server/.env.example server/.env
```
Update `server/.env` with:
* `MONGO_URI`: Your MongoDB Atlas or local MongoDB URI (ending with `/campustrace`)
* `JWT_SECRET`: A random secret string (at least 32 characters)
* `INITIAL_ADMIN_ROLL` & `INITIAL_ADMIN_PASSWORD`: Credentials for the initial admin account (password must be 8+ characters with letters and numbers)

*(See [docs/ENVIRONMENT_VARIABLES.md](./docs/ENVIRONMENT_VARIABLES.md) for the complete reference.)*

### 3. Provision the Initial Admin Account
```bash
npm --prefix server run seed:admin
```
This script is idempotent and will never overwrite an existing admin password.

---

## Running the Application Locally

Start the backend and frontend in two terminals:

```bash
# Terminal 1: Start Express API (default port 5000)
npm --prefix server start

# Terminal 2: Start Vite frontend (http://localhost:5173)
npm run dev
```

> **macOS Note:** If port `5000` is occupied by macOS AirPlay Receiver (`EADDRINUSE`), run on port `5001` without changing `.env`:
> ```bash
> PORT=5001 npm --prefix server start
> VITE_API_TARGET=http://localhost:5001 npm run dev
> ```

Open **http://localhost:5173** in your browser and sign in with your provisioned Admin account to create student accounts under **Take Actions → Manage Students**.

---

## Testing, Linting & Production Build

```bash
# Run all backend automated test suites (Phases 1–7)
npm --prefix server test

# Run ESLint across frontend & backend
npm run lint

# Build production frontend bundle (dist/)
npm run build
```

---

## Additional Documentation
* [Production Deployment Guide](./docs/PRODUCTION_DEPLOYMENT.md)
* [Environment Variable Reference](./docs/ENVIRONMENT_VARIABLES.md)
* [Database Backup & Restore Guide](./docs/DATABASE_BACKUP_AND_RESTORE.md)
* [Smoke Test & Browser Verification Checklist](./docs/SMOKE_TEST_AND_BROWSER_CHECKLIST.md)
* [Rollback Procedure & Known Limitations](./docs/ROLLBACK_AND_LIMITATIONS.md)
