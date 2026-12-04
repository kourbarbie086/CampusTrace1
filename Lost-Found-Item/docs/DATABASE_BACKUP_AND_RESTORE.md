# Database Production Readiness, Backup & Restore Guide

## 1. MongoDB Configuration & Failure Handling
* **Connection (`server/src/config/db.js`):**
  * Uses `mongoose.set('strictQuery', true)`, `serverSelectionTimeoutMS: 10000`, and `maxPoolSize: 10`.
  * Attaches `error` and `disconnected` connection listeners (logs error messages only, never connection strings).
  * Fails fast on startup (`server/src/server.js`) if `MONGO_URI` or `JWT_SECRET` is missing/invalid, and closes the HTTP server + disconnects Mongoose cleanly on `SIGINT` / `SIGTERM`.

## 2. Required Indexes
Before serving production traffic, ensure Mongoose indexes are synced against the production database:

```bash
node --input-type=module -e "
import { connectDB, disconnectDB } from './server/src/config/db.js';
import User from './server/src/models/User.js';
import Item from './server/src/models/Item.js';
import Claim from './server/src/models/Claim.js';
import Chat from './server/src/models/Chat.js';
import Message from './server/src/models/Message.js';
await connectDB();
await Promise.all([
  User.syncIndexes(),
  Item.syncIndexes(),
  Claim.syncIndexes(),
  Chat.syncIndexes(),
  Message.syncIndexes(),
]);
await disconnectDB();
"
```

Key enforced indexes:
* `users`: `rollNumber` (unique), `email` (unique, sparse), `role`, `status`
* `items`: `type`, `module`, `category`, `status`, `reportedBy`, `reporterDepartment`, `reportedAt`, `legacyId` (sparse)
* `claims`: `itemId`, `claimantRollNumber`, `status`
* `chats`: `itemId`, `reporterId`, `claimerId`, `lastMessageAt`
* `messages`: `chatId`

## 3. Initial Admin Provisioning
Run once after connecting to the production database:

```bash
npm --prefix server run seed:admin
```

* Idempotent: if an admin already exists, it skips without overwriting the existing password.
* Never hardcodes credentials; reads `INITIAL_ADMIN_ROLL` and `INITIAL_ADMIN_PASSWORD` from environment variables.

## 4. Migration Safety in Production
* Set `ENABLE_LEGACY_MIGRATION=false` in production (this is the default when `NODE_ENV=production`).
* When disabled, `POST /api/items/migrate` returns `403`, preventing abuse or bulk legacy imports on production.
* If importing legacy data during a controlled maintenance window, temporarily set `ENABLE_LEGACY_MIGRATION=true`, perform the import as an admin, then immediately set it back to `false`.

## 5. Backup Procedure

### MongoDB Atlas (Recommended)
* **M10+ Tiers:** Enable Continuous Cloud Backup / Scheduled Snapshots in Atlas (**Cluster → Backup**).
* **M0 / M2 / M5 or Local MongoDB (`mongodump`):** Run scheduled logical backups using MongoDB Database Tools:

```bash
mongodump --uri="$MONGO_URI" --archive="campustrace-backup-$(date +%Y%m%d-%H%M%S).gz" --gzip
```

Store `.gz` archives in encrypted private storage (never inside the Git repository).

## 6. Restore Procedure
Restore into a staging database first to verify integrity before restoring production:

```bash
# Restore to a staging/recovery database name or target cluster
mongorestore --uri="$MONGO_URI" --archive="campustrace-backup-YYYYMMDD-HHMMSS.gz" --gzip
```

* Avoid `--drop` unless performing an intentional full-state recovery from a verified snapshot after stopping writes to the API server.
* After restoring, verify document counts (`users`, `items`, `claims`, `chats`, `messages`) and run `GET /api/health`.
