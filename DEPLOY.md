# Live karna (Deploy guide)

## 1. Zaroori cheezein
| Cheez | Kahan se | Kyun |
|---|---|---|
| Hosting (Docker support) | Render / Railway / VPS | server chalane ke liye |
| Database | Supabase → Settings → Database → **Session pooler** URI | users/cards ka data live rahe |
| File storage | Supabase Storage bucket `lovely-poison` + service key | photos/voice notes restart par na mitain |
| Email (SMTP) | Gmail App Password ya Brevo/Resend | OTP aur notifications asli email par |
| Stripe (optional) | stripe.com | $1 premium templates |

## 2. Environment variables (host ki settings mein)
`NODE_ENV=production`, `TRUST_PROXY=true`, `PUBLIC_URL=https://tumhari-site.com`, `CLIENT_ORIGIN=` (wahi),
`DATABASE_URL`, `JWT_SECRET` (lamba random), `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`,
`SMTP_HOST/PORT/USER/PASS`, `MAIL_FROM`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`,
`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `PREMIUM_PRICE_CENTS=100`.
Poori list: `api/.env.example`. `render.yaml` Render ke liye tayyar hai (Blueprint).

## 3. Stripe ($1 premium)
1. Stripe Dashboard → Developers → API keys → Secret key → `STRIPE_SECRET_KEY`.
2. Developers → Webhooks → Add endpoint: `https://tumhari-site.com/api/payments/webhook`, event `checkout.session.completed` → Signing secret → `STRIPE_WEBHOOK_SECRET`.
3. Admin → Templates mein kisi bhi template par "Make premium" / "Premium → Free" se price-tier badal sakte ho.
Note: payment ka asli test Stripe test-mode keys ke saath tum karo (card `4242 4242 4242 4242`). Webhook signature ka code test ho chuka hai, lekin Stripe ke server se asli call is sandbox mein nahi ho saki.

## 4. Backup
- Roz ek baar: `npm run backup` (api folder mein). Postgres ke liye `pg_dump` install hona chahiye.
- Render par: Cron Job banao, command `node scripts/backup.js`. Supabase khud bhi daily backup rakhta hai (paid plan).
- Restore: `pg_restore --clean --no-owner -d <DATABASE_URL> db.dump`.

## 5. Monitoring
- Uptime: `https://tumhari-site.com/api/health` ko UptimeRobot (free) mein add karo — down hone par email aayegi.
- Admin → System health tab aur Activity log.
- Server logs host ke dashboard mein (errors `console.error` se likhe jaate hain).
- CI: `.github/workflows/ci.yml` har push par tests + audit chalata hai.

## 6. Admin
`https://tumhari-site.com/admin` — sirf `SEED_ADMIN_EMAIL` wale owner ke liye. Link kisi ko mat do.

## 7. Security checklist before going live
1. `SEED_ADMIN_EMAIL` = tumhari asli email, `SEED_ADMIN_PASSWORD` = 12+ lamba random (server warna start hi nahi hoga).
2. Pehli login ke baad **Admin → Security → Set up 2-step sign-in** (Google Authenticator).
3. Cloudflare: domain add karo → SSL/TLS "Full (strict)" → "Always use HTTPS" → Bot Fight Mode ON → `TRUST_PROXY=true`.
4. Supabase/Render/Stripe/GitHub/Gmail sab par 2-step verification.
5. `.env` kabhi GitHub par mat daalo (`.gitignore` mein hai).
6. Live hone ke baad OWASP ZAP se scan karo.
Poori list: SECURITY.md.
