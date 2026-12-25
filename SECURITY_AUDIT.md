# SheetClear Security Audit, Launch Checklist & Breach Response Plan

## 1. Architecture & Threat Summary
- **Runtime**: React 19 + TypeScript + Vite + Express (`server.ts`) + Firebase Auth & Firestore (`firestore.rules`).
- **Untrusted Inputs**: Uploaded `.xlsx`/`.xls`/`.csv` files, sheet names, column headers, cell values, formula builder expressions, plan checkout requests, and Gemini consent-gated prompts.
- **Secrets**: `GEMINI_API_KEY` stays strictly server-side in `process.env`. Client never imports `@google/genai`.

## 2. Implemented Safeguards
| Area | File | Safeguard |
| --- | --- | --- |
| Original File Integrity | `src/utils/fileParser.ts` | Read-only SHA-256 checksum on upload, raw string preservation keeping leading zeros intact. |
| Upload Validation | `server.ts`, `src/utils/fileParser.ts` | Extension + magic-byte check (blocks PE/ELF executables, encrypted OOXML, corrupt archives), 20 MB cap, 25 sheets, 50,000 rows, 150 columns. |
| Formula Injection Defense | `src/utils/formulaSafety.ts`, `src/utils/exporters.ts` | Neutralizes leading `=`, `+`, `-`, `@`, `\t`, `\r` in text exports while preserving genuine negative numbers. |
| Safe Expression Parser | `src/utils/formulaSafety.ts` | Pure recursive-descent arithmetic evaluator for calculated columns & Goal Seek — zero `eval()` or `new Function()`. |
| XSS & Long Text Defense | React components | All cell values, filenames, headers, and messages render as escaped React text nodes; long strings truncate with `title`. |
| HTTP Hardening | `server.ts` | Helmet security headers, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, HSTS in production, strict same-origin check on mutations, rate limiting (`90/min` API, `15/min` AI). |
| Double-Charge Guard | `server.ts`, `src/App.tsx` | Unique `idempotencyKey` checked server-side on plan checkout to block duplicate charges from double clicks or retries. |
| Auth & RBAC Isolation | `firestore.rules`, `src/lib/firebase.ts` | Default-deny catch-all, owner-isolated reads/writes on profiles/sessions/recipes/logs/deletion requests, immutable ownership & server timestamps, `email_verified == true` for admin checks. |
| AI Data Consent | `server.ts`, `CheckStep.tsx`, `AnalyseStep.tsx` | Every Gemini call requires explicit checkbox consent and Zod-validated `consentConfirmed: true`, sending aggregated metrics only (`store: false`). |
| Log Hygiene | `server.ts`, `src/lib/firebase.ts` | Logs record event types and checksum prefixes only — never cell values, passwords, or API keys. |

## 3. Breach Response Plan
1. **Contain**: Disable affected accounts/keys in Firebase Console and rotate `GEMINI_API_KEY` via **Settings > Secrets**.
2. **Assess**: Review Firestore `auditEvents` and server event logs (no cell contents are logged).
3. **Restore**: Redeploy clean `firestore.rules` and verified build from version control; verify checksum integrity of any stored exports.
4. **Notify**: Inform affected users within statutory timelines (e.g., 72 hours under GDPR) with what happened, what actions were taken, and next steps.

## 4. Launch Checklist
- [ ] Replace placeholder business registration number and contact emails in `src/utils/plans.ts`.
- [ ] Configure real payment provider (e.g., Stripe Checkout with webhook signature verification & idempotency keys) before accepting live payments.
- [ ] Enable Email/Password provider in Firebase Console Authentication if email sign-up is desired alongside Google Sign-In.
- [ ] Review and test `firestore.rules` in the Firebase Rules Simulator before broad public sharing.
- [ ] Run `npm audit` and secret scanning in CI on every release.
- [ ] Enable scheduled 24-hour TTL cleanup policy on any future persistent file storage bucket.

## 5. Monthly Maintenance Checklist
- Run `npm audit` and upgrade pinned dependencies.
- Review `auditEvents` and `deletionRequests` in the Admin view.
- Verify backup restore test if migrating to external PostgreSQL / Cloud Storage.
- Re-check CSP, HSTS, and rate limit thresholds against live traffic.

## 6. Honest Remaining Risks
- **Preview billing mode**: Paid tier selection records the tier in Firestore with idempotency protection but does **not** process real credit cards yet.
- **In-memory rate limiting & idempotency**: Single-instance `express-rate-limit` and `idempotencyStore` reset on server restart; move to Redis in multi-instance production.
- **Client-side parsing memory**: Very large `.xlsx` files near 20 MB consume browser memory; consider an isolated Python/FastAPI + Redis worker pool for enterprise batch workloads.
- **PDF styling**: Exported PDF uses embedded `jsPDF` vector text and live ECharts canvas PNGs (zero external network calls). For pixel-identical custom print templates, pair with headless Chromium in an isolated sandbox.
- **Malware scanning**: Magic-byte validation blocks executables and encrypted files, but does not replace dedicated AV scanning (e.g., ClamAV) on a production upload worker.
