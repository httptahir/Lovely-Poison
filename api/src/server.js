import { config } from "./config.js";
import { pool, query, usingLocalDb } from "./db.js";
import { app } from "./app.js";
import { ownerEnvMatches, runSchema, seedAdmin, seedTemplates } from "./bootstrap.js";
import { flushTraffic, startTrafficFlusher } from "./middleware/traffic.js";

try {
  await runSchema(); // idempotent: creates/updates tables automatically, so no separate migrate step is needed
} catch (err) {
  console.error("\nCould not prepare the database:", err.message);
  if (!usingLocalDb) console.error("→ Check DATABASE_URL in api/.env. On Supabase use the *Session pooler* connection string (the direct host is IPv6-only).\n");
  process.exit(1);
}
try {
  await query("select 1 from public.cards limit 0");
  await query("select email_verified, google_sub, status from public.users limit 0");
  await query("select 1 from public.auth_otps limit 0");
} catch (err) {
  console.error("\nDatabase is unreachable, or its tables are from an OLDER version of Lovely Poison.");
  console.error("→ Check DATABASE_URL in api/.env, then run:  npm run migrate\n");
  console.error(err.message);
  process.exit(1);
}

await seedTemplates().catch((e) => console.warn("Template seed skipped:", e.message));
const adminState = await seedAdmin().catch((e) => { console.warn("Admin seed skipped:", e.message); return null; });
if (config.seedAdminEmail) {
  console.log(`Owner login → email: ${config.seedAdminEmail} | password length read from api\\.env: ${(config.seedAdminPassword || "").length} (${adminState || "not set"})`);
  const match = await ownerEnvMatches().catch(() => null);
  if (match === false) console.log("i Admin sign-in uses the password you set with reset-owner.bat (api\\.env is only used the very first time). Forgot it? Close this window, run reset-owner.bat and type a new one.");
  if (match === true) console.log("✓ api\\.env password matches the owner login.");
  try {
    const { readFileSync } = await import("node:fs");
    const raw = readFileSync(new URL("../.env", import.meta.url), "utf8");
    const line = raw.split(/\r?\n/).find((l) => /^\s*SEED_ADMIN_PASSWORD\s*=/.test(l)) || "";
    const val = line.replace(/^\s*SEED_ADMIN_PASSWORD\s*=\s*/, "");
    if (val.includes("#") && !/^["'`]/.test(val)) console.warn("⚠ Your SEED_ADMIN_PASSWORD contains # — put it inside double quotes: SEED_ADMIN_PASSWORD=\"your#password\"  (otherwise everything after # is cut off)");
  } catch { /* no .env file: values come from the environment */ }
}

startTrafficFlusher();

// Housekeeping: empty guest accounts (no cards) that were never used again are removed after 30 days.
const sweepGuests = () => query(
  `delete from public.users u where u.role = 'guest' and coalesce(u.last_seen_at, u.created_at) < now() - interval '30 days'
     and not exists (select 1 from public.cards c where c.user_id = u.id)`).catch(() => {});
setTimeout(sweepGuests, 60_000).unref();
setInterval(sweepGuests, 24 * 60 * 60 * 1000).unref();

// A bug in one request must never take the whole site down.
process.on("unhandledRejection", (e) => console.error("Unhandled rejection:", e));
process.on("uncaughtException", (e) => console.error("Uncaught exception:", e));

const server = app.listen(config.port, () => {
  console.log(usingLocalDb ? "  Database: built-in local database (api/.data) — no setup needed" : "  Database: PostgreSQL");
  console.log(`lovely.poison API running on http://localhost:${config.port}  (open the website at ${config.publicUrl})`);
  console.log(`  Email   : ${config.smtp.ready ? `SMTP ready (${config.smtp.host})` : config.devMail ? "DEV MODE — verification links/codes are printed here, not emailed" : "OFF — production needs SMTP, sign-ups are disabled"}`);
  if (config.smtp.partial) console.warn("  ⚠ SMTP is only partly filled in (needs SMTP_HOST, SMTP_USER and SMTP_PASS) — ignoring it.");
  console.log(`  Google  : ${config.google.enabled ? `enabled — redirect URI ${config.publicUrl}/api/auth/google/callback` : "off (set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to enable)"}`);
  console.log(`  AI      : ${config.geminiApiKey ? `Gemini (${config.geminiModel})` : config.ollamaModel ? `Ollama (${config.ollamaModel})` : "built-in writer (no AI model connected)"}`);
});

// Big videos on slow mobile data can take many minutes: never cut an upload off at Node's default 5-minute limit.
server.requestTimeout = 30 * 60 * 1000;
server.headersTimeout = 60 * 1000;

server.on("error", (err) => {
  if (err.code === "EADDRINUSE") console.error(`\n✗ Port ${config.port} is already in use — an old copy of the server is still running.\n  Close the other terminal window (or run start.bat again; it stops old copies first).\n`);
  else console.error("Server error:", err.message);
  process.exit(1);
});

async function shutdown() {
  server.close();
  await flushTraffic();
  await pool.end().catch(() => {});
  process.exit(0);
}
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);