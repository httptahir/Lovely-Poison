import "dotenv/config";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";

const env = process.env;
const isProd = env.NODE_ENV === "production";

function required(name) {
  if (!env[name] || !env[name].trim()) {
    throw new Error(`${name} is missing. Add it to api/.env (see .env.example).`);
  }
  return env[name].trim();
}

// Development convenience: no .env needed. A random JWT secret is created once and kept in api/.data/.

export const DATA_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../.data");

function devSecret() {
  const file = path.join(DATA_DIR, "jwt-secret");
  if (existsSync(file)) return readFileSync(file, "utf8").trim();
  mkdirSync(DATA_DIR, { recursive: true });
  const secret = randomBytes(48).toString("hex");
  writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

let jwtSecret = (env.JWT_SECRET || "").trim();
if (!jwtSecret && !isProd) jwtSecret = devSecret();
if (jwtSecret.length < 32) {
  throw new Error("JWT_SECRET must be set (32+ characters) in production. Generate: node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\"");
}

// Production refuses to start with obviously unsafe settings.
if (isProd) {
  const pw = env.SEED_ADMIN_PASSWORD || "";
  const weak = ["Admin@12345", "password", "admin123", "12345678"];
  if (pw && (pw.length < 12 || weak.some((w) => pw.toLowerCase().includes(w.toLowerCase())))) {
    throw new Error("SEED_ADMIN_PASSWORD is too weak for production (12+ characters, not a common password).");
  }
  if (/^(admin@lovelypoison\.local)$/i.test(env.SEED_ADMIN_EMAIL || "")) throw new Error("Set SEED_ADMIN_EMAIL to your real owner email in production.");
  if (!/^https:\/\//i.test(env.PUBLIC_URL || "")) console.warn("âš  PUBLIC_URL should start with https:// in production (cookies and installs need HTTPS).");
  if (env.TRUST_PROXY !== "true") console.warn("âš  TRUST_PROXY is not 'true'. Behind Render/Cloudflare/Nginx set TRUST_PROXY=true or every visitor looks like the same IP.");
}

// No (or placeholder) DATABASE_URL in development â†’ built-in local database (PGlite), zero setup.
const rawDb = (env.DATABASE_URL || "").trim();
const placeholder = /YOUR_PASSWORD|YOURPROJECT|PASTE_YOUR/i.test(rawDb);
if (isProd && (!rawDb || placeholder)) throw new Error("DATABASE_URL is required in production.");
const databaseUrl = !rawDb || placeholder || rawDb === "pglite" ? "pglite" : rawDb;

export const config = {
  isProd,
  port: Number(env.PORT || 4000),
  databaseUrl,
  localDb: databaseUrl === "pglite",
  databasePlaceholder: placeholder,
  jwtSecret,
  allowedOrigins: [...new Set([
    (env.CLIENT_ORIGIN || "http://localhost:5173").replace(/\/$/, ""),
    ...(isProd ? [] : ["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:4000", "http://127.0.0.1:4000"])
  ])],
  clientOrigin: (env.CLIENT_ORIGIN || "http://localhost:5173").replace(/\/$/, ""),
  trustProxy: env.TRUST_PROXY === "true" ? 1 : false,
  cookieSecure: isProd && env.COOKIE_SECURE !== "false",
  // No built-in default owner/password anywhere in the code (only the automated tests get a throw-away one).
  seedAdminEmail: (env.SEED_ADMIN_EMAIL || (env.NODE_ENV === "test" ? "admin@lovelypoison.local" : "")).trim().toLowerCase(),
  seedAdminPassword: env.SEED_ADMIN_PASSWORD || (env.NODE_ENV === "test" ? "Admin@12345" : ""),
  // Sign-in protection: exponential back-off instead of a hard lock. Every number can be changed in api\.env.
  auth: {
    freeAttempts: Number(env.AUTH_FREE_ATTEMPTS || 5),                 // wrong passwords from one IP for one account before waiting starts
    accountFreeAttempts: Number(env.AUTH_ACCOUNT_FREE_ATTEMPTS || 20), // same, counted across all IPs
    backoffBaseSeconds: Number(env.AUTH_BACKOFF_BASE_SECONDS || 15),   // first wait; doubles with every further failure
    backoffMaxSeconds: Number(env.AUTH_BACKOFF_MAX_SECONDS || 900),    // never wait longer than this
    failWindowMinutes: Number(env.AUTH_FAIL_WINDOW_MINUTES || 60)      // failures older than this are forgotten
  },
  supabaseUrl: (env.SUPABASE_URL || "").trim().replace(/\/$/, ""),
  supabaseServiceKey: (env.SUPABASE_SERVICE_KEY || "").trim(),
  supabaseBucket: (env.SUPABASE_BUCKET || "lovely-poison").trim(),
  // The URL people open in the browser (used in emails and the Google redirect URI).
  publicUrl: (env.PUBLIC_URL || env.CLIENT_ORIGIN || `http://localhost:${env.PORT || 4000}`).trim().replace(/\/$/, ""),
  smtp: {
    host: (env.SMTP_HOST || "").trim(),
    port: Number(env.SMTP_PORT || 587),
    user: (env.SMTP_USER || "").trim(),
    pass: env.SMTP_PASS || "",
    from: env.MAIL_FROM || "Lovely Poison <no-reply@localhost>"
  },
  google: {
    clientId: (env.GOOGLE_CLIENT_ID || "").trim(),
    clientSecret: (env.GOOGLE_CLIENT_SECRET || "").trim()
  },
  stripe: {
    secret: (env.STRIPE_SECRET_KEY || "").trim(),
    webhookSecret: (env.STRIPE_WEBHOOK_SECRET || "").trim(),
    priceCents: Math.max(50, Number(env.PREMIUM_PRICE_CENTS || 100)),
    devMock: !isProd && env.PAYMENTS_DEV_MOCK === "true"
  },
  emailShareDailyPerUser: Number(env.EMAIL_SHARE_DAILY_PER_USER || 20),
  emailShareDailyGuest: Number(env.EMAIL_SHARE_DAILY_GUEST || 3),
  guestUploadDailyCount: Number(env.GUEST_UPLOAD_DAILY_COUNT || 15),
  guestUploadTotalBytes: Number(env.GUEST_UPLOAD_TOTAL_MB || 300) * 1024 * 1024,
  emailShareDailyGlobal: Number(env.EMAIL_SHARE_DAILY_GLOBAL || 500),
  uploadDailyBytes: Number(env.UPLOAD_DAILY_MB || 1000) * 1024 * 1024,
  uploadDailyCount: Number(env.UPLOAD_DAILY_COUNT || 60),
  uploadTotalBytes: Number(env.UPLOAD_TOTAL_MB || 2000) * 1024 * 1024,
  allowedLinkDomains: (env.ALLOWED_LINK_DOMAINS || "youtube.com,youtu.be,instagram.com,wa.me,whatsapp.com,facebook.com,fb.com,fb.me,messenger.com,tiktok.com,snapchat.com,twitter.com,x.com,linkedin.com,pinterest.com,reddit.com,telegram.org,t.me,spotify.com,soundcloud.com,music.apple.com,apple.com,google.com,goo.gl,drive.google.com,docs.google.com,maps.app.goo.gl,wikipedia.org,github.com,imdb.com,netflix.com,amazon.com,daraz.pk,pinterest.com,vimeo.com,dailymotion.com,pexels.com,unsplash.com,giphy.com,tenor.com,canva.com,gmail.com,outlook.com").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean),
  geminiApiKey: (env.GEMINI_API_KEY || "").trim(),
  geminiModel: (env.GEMINI_MODEL || "gemini-2.5-flash").trim(),
  ollamaUrl: (env.OLLAMA_URL || "http://127.0.0.1:11434").replace(/\/$/, ""),
  ollamaModel: (env.OLLAMA_MODEL || "").trim(),
  moderationWords: (env.MODERATION_WORDS || "")
    .split(",").map((w) => w.trim().toLowerCase()).filter(Boolean)
};

// SMTP counts as configured ONLY when host, user and password are all present.
// A half-filled .env is ignored (development falls back to console mail).
config.smtp.ready = Boolean(config.smtp.host && config.smtp.user && config.smtp.pass);
config.smtp.partial = !config.smtp.ready && Boolean(config.smtp.host || config.smtp.user || config.smtp.pass);
config.google.enabled = Boolean(config.google.clientId && config.google.clientSecret);
/** Development mail mode: verification links are printed in the API terminal instead of emailed. */
config.devMail = !config.isProd && !config.smtp.ready;
/** Can this server verify new email sign-ups at all? */
config.canVerifyEmail = config.smtp.ready || config.devMail;