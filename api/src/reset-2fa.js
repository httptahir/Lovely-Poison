// Lost your phone? Run:  node src/reset-2fa.js you@example.com   (on the server) — turns 2-step sign-in off for that account.
import { query, pool } from "./db.js";
const email = String(process.argv[2] || "").trim().toLowerCase();
if (!email) { console.error("Usage: node src/reset-2fa.js owner@example.com"); process.exit(1); }
const r = await query("update public.users set totp_enabled = false, totp_secret = null, totp_last_step = 0 where lower(email) = $1 returning email", [email]);
console.log(r.rows[0] ? `2-step sign-in turned off for ${r.rows[0].email}. Sign in, then set it up again.` : "No such account.");
await pool?.end?.();
process.exit(0);