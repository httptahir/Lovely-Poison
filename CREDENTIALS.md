# Passwords & keys — kahan kya badalna hai

Sab secrets sirf `api/.env` (apne computer par) ya hosting ki **Environment Variables** (live par) mein jaate hain.
Kabhi chat, GitHub ya screenshot mein mat daalo. `.env` zip mein nahi hoti (jaan-boojh kar).

| Kya | Variable | Kahan badalna |
|---|---|---|
| Admin (owner) email | `SEED_ADMIN_EMAIL` | `.env` / hosting |
| Admin password | `SEED_ADMIN_PASSWORD` (12+ lamba) | `.env` / hosting |
| Database | `DATABASE_URL` | `.env` / hosting (Supabase → Settings → Database → Session pooler) |
| Email bhejna (OTP) | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | `.env` / hosting |
| Login token ka raaz | `JWT_SECRET` (40+ random chars) | `.env` / hosting |
| File storage (live) | `SUPABASE_URL`, `SUPABASE_SERVICE_KEY` | `.env` / hosting |
| Payments | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | `.env` / hosting |
| Site ka address | `PUBLIC_URL`, `CLIENT_ORIGIN` | `.env` / hosting |

## 1. Admin email / password badalna
**Naya server (pehli baar):** `.env` mein `SEED_ADMIN_EMAIL` aur `SEED_ADMIN_PASSWORD` likho → server start → owner account ban jata hai.
**Pehle se chal raha server (sirf `.env` badalna kaafi NAHI hai):** account database mein ban chuka hota hai. Ye karo (api folder mein, server band karke):
```
npm run create-admin -- tumhari@email.com "naya-lamba-password-12+" --only
```
- Email naya ho ya purana, wo owner ban jata hai, password badal jata hai, aur us account ke saare login sessions logout ho jaate hain.
- `--only` purane owner/admin (jaise `admin@lovelypoison.local`) ko normal user bana deta hai.
- Phir `.env` mein wahi `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` rakho (warna dev default wapas aa sakta hai).
- Live host par: hosting ke "Shell/Console" mein ye command chalao, ya pehle env variables badal kar redeploy karo.
**Sirf password bhoola ho:** login page par "Forgot your password?" (OTP admin email par aata hai — SMTP lagana zaroori).
**2-step (authenticator) ON hai aur phone kho gaya:** `npm run reset-2fa -- tumhari@email.com`.

## 2. Database password badalna
1. Supabase → Project Settings → Database → "Reset database password".
2. Naya connection string (Session pooler) copy karo.
3. `DATABASE_URL` mein paste karo (password mein `@ # / ?` jaise special characters hon to URL-encode karo, ya sirf letters+numbers rakho).
4. Server restart. (Purana password turant kaam karna band kar deta hai.)

## 3. SMTP (email) badalna
Gmail: Google Account → Security → 2-Step Verification ON → App passwords → naya 16-letter password.
`SMTP_USER` = wahi Gmail, `SMTP_PASS` = App password, `MAIL_FROM="Lovely Poison <wahi@gmail.com>"`.
Phir `npm run test-mail -- tumhari@email.com` se check karo. Agar email password badla to `SMTP_PASS` dobara banao (App passwords bhi band ho jaate hain).

## 4. Aur kahan kahan
- `JWT_SECRET` badalne se **sab users logout** ho jaate hain (acha hai agar leak ka shak ho). 2-step (authenticator) wala secret bhi isi se encrypted hai: badla to dobara 2-step set up karna hoga (`npm run reset-2fa -- email`).
- Supabase service key leak hui: Supabase → API settings → key rotate → `SUPABASE_SERVICE_KEY` update.
- Stripe key leak hui: Stripe → Developers → API keys → Roll key → `STRIPE_SECRET_KEY`; webhook secret alag roll hota hai.
- Hosting (Render/Railway), Supabase, Stripe, GitHub, Gmail ke apne login par bhi 2-step verification lagao.
- Cloudflare account password + 2-step.
- Har badlav ke baad server restart/redeploy karo aur check karo: admin login, ek OTP email, ek card publish.
