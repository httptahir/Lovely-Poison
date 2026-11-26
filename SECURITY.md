# Security checklist (what is implemented)

| Threat | Protection in this project |
|---|---|
| SQL Injection | Every query is parameterized (`$1, $2…`); all inputs validated with zod (strict schemas). Tested with injection payloads. |
| XSS | Input sanitized on save (`lib/sanitize.js`), React escapes output, rich text rendered by a safe whitelist parser, strict CSP (`script-src 'self'`, no inline scripts), `X-Content-Type-Options`. |
| CSRF | Session cookie is `HttpOnly` + `SameSite=Lax`; every non-GET request must come from an allowed Origin (`originCheck`). Tested. |
| DoS / DDoS | `express-rate-limit` per route (login, signup, reset, unlock, upload, AI, general), request body size limits, upload size limits. Put Cloudflare (free plan, WAF + bot protection) in front when you go live. |
| Broken auth / sessions | bcrypt (cost 12), 8+ char passwords, email verification with single-use 6-digit code/link (10 min), token versioning (sessions die on password change), uniform login timing, throttled resend. |
| RCE / file upload | Files are checked by magic bytes (not name/MIME), only JPG/PNG/WebP/GIF/MP4/WebM/MOV, size limits, random file names, stored in `uploads/` (not executed; served with `nosniff`). Audio/SVG/HTML refused. |
| Misconfiguration | Secrets only via env vars (`api/.env`, never committed); in production the server refuses to start without `JWT_SECRET` / `DATABASE_URL`; errors are generic in production; helmet headers incl. HSTS and Referrer-Policy. |
| MitM | Use HTTPS only in production (set `COOKIE_SECURE=true`, `TRUST_PROXY=1` behind your host); HSTS enabled; cookies `Secure` in production. |
| Crashes | Global error handler, `unhandledRejection`/`uncaughtException` logged instead of killing the process; DB schema auto-checked on start. |

Before going live: set strong `JWT_SECRET`, real `SEED_ADMIN_*`, `NODE_ENV=production`, HTTPS, Cloudflare, regular DB backups.

---

## Hardening pass (v7) — what changed and why

| Threat | Defence added |
|---|---|
| Owner password stolen / guessed | **2-step sign-in (TOTP)** for the owner: Admin → Security. Secret stored AES-256-GCM encrypted; a code can't be reused (replay-proof). Lost phone: `npm run reset-2fa -- you@email` on the server. |
| Password guessing / credential stuffing | **Per-account lockout**: 5 failures from one IP or 30 from anywhere in 15 min → 429 for 15 min (works even if the attacker rotates IPs). Plus per-IP rate limits, bcrypt (cost 12). |
| Launching with default / weak admin password | **Production refuses to start** if `SEED_ADMIN_PASSWORD` is weak/default or the owner email is the dev placeholder. Warns when `PUBLIC_URL` isn't https or `TRUST_PROXY` isn't set. |
| Site used as a spam relay | Emailing a card is capped per user (20/day) and site-wide (500/day). |
| Disk / storage abuse | Per-user upload quota (100 MB/day, 60 files/day, 500 MB total). |
| Phishing links inside cards | Links to sites outside `ALLOWED_LINK_DOMAINS` send the card to moderation instead of publishing. |
| Cached sensitive responses | `Cache-Control: no-store` on /api/auth, /api/admin, /api/payments. |
| Vulnerable dependencies | `nodemailer` 6 → 10.5, `zod` 3 → 4.6.7 (api `npm audit`: 0 vulnerabilities). Web: 2 *moderate* advisories in react-router remain (needs a major upgrade; no known exploit path here). |

### Known trade-offs (by your request)
- "Email already exists" / "No account found" reveal whether an email is registered (account enumeration). Rate limits and the 60-second OTP rule make mass scanning slow, not impossible.

### Things only YOU can do (code can't)
1. Put the site behind **Cloudflare** (free): DDoS, bot filtering, WAF. Then set `TRUST_PROXY=true`.
2. Keep `.env`, `JWT_SECRET`, `SUPABASE_SERVICE_KEY`, `STRIPE_SECRET_KEY` out of Git and screenshots; rotate if leaked.
3. 2-step verification on your hosting, Supabase, Stripe, GitHub and email accounts.
4. Database not open to the internet; use Supabase's pooler with a strong password.
5. Update dependencies monthly (`npm audit`, `npm update`) — CI already runs `npm audit`.
6. After going live, scan your own site with **OWASP ZAP** and fix what it reports.
7. Add a Privacy Policy (the owner panel stores emails/phone numbers people send cards to).
8. Never log in to "Render/Stripe/Supabase" from an email link — type the address yourself.
