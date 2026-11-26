# Owner guide (Admin panel + phone app)

## Admin kahan hai
`https://tumhari-site.com/admin` — sirf tumhare owner email/password se (`SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD`).
Kisi aur user ko 404 milta hai. Site mein koi Admin link nahi.

## Tabs aur kya dikhta hai
| Tab | Kya dikhta hai |
|---|---|
| Overview | aaj ke cards, opens, users, traffic ka khulasa |
| **Logins & visitors** | har user: email, naam, register time, **last login**, **last logout**, kitni baar login, **cards banaye / bheje**, total visits, site par time. Neeche har sign-in: **login time + logout time**, IP, device, mulk (Cloudflare ke peeche) |
| **Cards sent** | kis user (naam + email) ne kaun sa card (kis naam ke liye) **kis email / kis WhatsApp-SMS number** par bheja, kab, kis channel se |
| All cards | har card: **kis naam/email ke user ne banaya**, kab, opens; Block / Delete |
| Viewers | card kisne (IP/device) kab khola |
| Traffic & time | 14 din ka traffic chart |
| Users | search, CSV export, ban/unban, delete |
| Templates | edit, premium ($1) on/off |
| Moderation | flagged cards approve/reject |
| Activity log | admin ke har action ka record |
| System health | database/server status |

## Kya record hota hai (aur kya nahi)
- Login time: har sign-in par. Logout time: jab user "Sign out" dabata hai. Agar user sirf browser band kar de to logout time "—" rehta hai.
- "Cards sent": jab user Share window se **Email** ya **WhatsApp** par bhejta hai to email/number save hota hai. Facebook/Telegram jaise buttons par sirf channel ka naam save hota hai (kisko bheja — wo in apps mein hota hai, hamein nahi pata).
- Agar user sirf link copy karke khud kisi ko bheje to wo track nahi ho sakta.
- Yeh sab personal data hai: apni site par **Privacy Policy** lagao jo bataye ke email/number save hote hain.

## Phone mein install (app jaisa)
- **Android (Chrome):** site kholo → ⋮ menu → "Install app" / "Add to Home screen".
- **iPhone (Safari):** Share button → "Add to Home Screen".
- **Windows/Mac/Linux (Chrome/Edge):** address bar mein install icon (⊕) dabao.
Yeh PWA hai: home screen par icon, full-screen, alag app jaisa. Play Store / App Store wali native app abhi nahi bani (uske liye Google/Apple developer account chahiye; PWA ko baad mein Capacitor/TWA se wrap kar sakte hain).
Install ke liye site **https** par honi chahiye (localhost par bhi chalta hai).

## Tumhe kya set karna hai (zip ke baad)
1. `api/.env` (ya hosting ki settings): `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `DATABASE_URL`, `SMTP_HOST/PORT/USER/PASS`, `MAIL_FROM`, `JWT_SECRET`, `PUBLIC_URL` — list `api/.env.example` mein, steps `DEPLOY.md` mein.
2. `npm run test-mail` (api folder) se pehle check karo ke email jaa rahi hai.
3. Server restart → `/admin` par login.
