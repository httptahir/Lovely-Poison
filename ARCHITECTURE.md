# Lovely Poison — system architecture

## 1. Overview
```
Browser (React + Vite SPA)  ──HTTPS──▶  Cloudflare (CDN, WAF, DDoS)  ──▶  Node/Express API (modular monolith)
                                                                         ├─ PostgreSQL (users, cards, OTPs, sessions, analytics)
                                                                         ├─ File storage (local /uploads, or Supabase Storage / S3)
                                                                         └─ SMTP (OTP + security e-mails)
```
One deployable: the API also serves the built website (`web/dist`). Port 4000.

## 2. Frontend
React 18, react-router, framer-motion, CSS-3D containers. State: `AuthProvider` (user), no sensitive data in browser storage. The access token is an HttpOnly cookie; the SPA never sees tokens. `lib/api.js` silently refreshes the session on 401.

## 3. API / backend logic (modules)
| Module | Files | Job |
|---|---|---|
| auth | `routes/auth.js`, `lib/otp.js`, `lib/mails.js`, `middleware/auth.js` | OTP sign-up / forgot, login, refresh rotation, Google |
| cards | `routes/cards.js` | CRUD, publish, public viewer, unlock, open counter, reports |
| media | `routes/misc.js`, `lib/files.js`, `lib/storage.js` | magic-byte validated uploads |
| admin | `routes/admin.js` | stats, moderation, users, templates, sign-ins, viewers, traffic, audit log |
| platform | `app.js`, `middleware/security.js`, `middleware/traffic.js` | helmet/CSP, CORS, rate limits, origin check, error handler |
Routes → validation (zod) → parameterized SQL. Business rules that grow should move to `services/` (controller-service-repository) — the folders are already separated by feature.

## 4. Database & storage
PostgreSQL (Supabase, Docker, or built-in PGlite for local development). Idempotent `db/schema.sql` runs on every start. Key tables: `users`, `auth_otps` (hashed codes), `refresh_tokens` (hashed, rotated), `login_events`, `cards`, `card_views`, `site_visits`, `moderation_flags`, `audit_log`, `templates`. Uploads: `api/uploads` (never executed, `nosniff`) or Supabase Storage with public URLs.

## 5. Auth & permissions
* Sign-up and password reset: email → 6-digit code (bcrypt-hashed, 10 min, 5 attempts, 1 per 60 s, 10 per day) → password. Passwords only appear after the code is verified (server issues a 15-minute signed proof that is single-use).
* Sessions: 15-minute access JWT + 30-day opaque refresh token (HttpOnly, SameSite=Strict, path `/api/auth`), **rotated on every use**; re-use of an old token revokes every session of that user.
* New-device login → security e-mail. IP + device stored per sign-in.
* RBAC: `user`, `moderator`, `superadmin` (`requireRole` middleware). Admin actions are written to `audit_log`.

## 6. Hosting (7 clouds that fit this stack)
Render, Railway, Fly.io, DigitalOcean App Platform, AWS (ECS/Fargate + RDS), Google Cloud Run + Cloud SQL, Azure App Service. Use the included `Dockerfile` (or `docker-compose.yml` on any VPS) + managed Postgres. Put Cloudflare in front.

## 7. CI/CD & version control
`.github/workflows/ci.yml`: install → tests → `npm audit` → build → docker build on every push/PR. Git flow: `main` protected (PR + review), feature branches, tags `v1.0.0` (semver).

## 8. Security (see SECURITY.md)
## 9. Rate limiting, caching & CDN
express-rate-limit per route (login, OTP send/verify, upload, AI, unlock, report) + global limit. In-memory TTL cache for templates/stats. Static assets cached 1 h with revalidation; Cloudflare caches `/assets/*`. For several app instances, swap the limiter/cache stores for Redis.

## 10. Error tracking & logs
Central error handler (no stack traces to clients), `unhandledRejection`/`uncaughtException` logged. Add Sentry with `SENTRY_DSN` in `app.js` when you deploy; pino can replace `console` for JSON logs with request IDs.

## 11. Testing
`npm test` (node:test + real HTTP, 8 suites: auth/OTP/refresh-reuse, cards, moderation, uploads, XSS/SQLi/CSRF). Browser E2E with Playwright (see README).

## 12. Scaling path
Stateless API → run N copies behind a load balancer; Postgres connection pool; move uploads to object storage; Redis for rate limits/cache; CDN for assets. Heavy features (AI wish, mail) can move to a queue worker.
