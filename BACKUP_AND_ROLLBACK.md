# Data Health: Backup, Rollback & Disaster Recovery Runbook

## 1. Git Version Control & Instant Rollback

The entire codebase is tracked under Git with pinned dependencies in `package.json`.

### How to Rollback to Stable Release:
```bash
# View recent commits and find the stable commit SHA
git log --oneline -n 5

# Option A: Non-destructive checkout / test
git checkout HEAD~1

# Option B: Complete rollback to the tagged stable state
git reset --hard HEAD
```

---

## 2. Daily Database Backup (Firestore)

Firestore automated backups export all collection groups (`users`, `spreadsheetSessions`, `cleaningRecipes`, `auditEvents`, `deletionRequests`) daily to Google Cloud Storage.

### Daily Cloud Storage Scheduled Export:
```bash
gcloud firestore export gs://datahealth-firestore-backups/$(date +%Y-%m-%d) \
  --collection-ids='users,spreadsheetSessions,cleaningRecipes,auditEvents,deletionRequests'
```

---

## 3. Regular Restore Drill & Verification

To verify backups are valid and restorable:
1. Spin up a temporary staging database instance or Firestore local emulator.
2. Import the backup archive:
```bash
gcloud firestore import gs://datahealth-firestore-backups/2026-12-30/
```
3. Run automated data integrity checks on user counts, session rows, and checksums.

---

## 4. Security & DDoS Protection

- **Rate Limiting**: Enforced via `express-rate-limit` on all server endpoints (`/api/*`).
- **Owner Isolation**: Enforced at the database layer in `firestore.rules` where documents are strictly read/writable only by their authenticated creator (`resource.data.ownerId == request.auth.uid`).
- **403 Forbidden Guard**: Any mismatched or manipulated `userId` query parameter in the browser triggers an immediate 403 Forbidden lockdown.
- **Zero API Keys in Frontend**: All secret API keys remain strictly in server environment variables (`process.env`).
