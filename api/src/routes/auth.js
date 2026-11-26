import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { query } from "../db.js";
import { config } from "../config.js";
import { loginWait, waitMessage } from "../lib/backoff.js";
import { issueAdminPass, issueSession, clearSession, publicUser, requireAuth, rotateRefresh, revokeAllSessions } from "../middleware/auth.js";
import { authLimit, guestLimit, otpIpLimit, otpVerifyLimit } from "../middleware/security.js";
import { cleanText } from "../lib/sanitize.js";
import { checkEmailDomain } from "../lib/emailCheck.js";
import { createOtp, checkOtp, spendOtp, OtpError } from "../lib/otp.js";
import { sendOtpMail, sendPasswordChangedMail, sendNewLoginMail } from "../lib/mails.js";
import { verifyTotp, unseal } from "../lib/totp.js";
import { clientIp, countryOf, deviceHash, deviceLabel } from "../lib/device.js";

export const router = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const email = z.string().trim().toLowerCase().email("Enter a valid email address.").max(254);
const strongPassword = z.string()
  .min(8, "Password must be at least 8 characters.").max(72, "Password is too long.")
  .regex(/[a-z]/, "Password needs a lowercase letter.").regex(/[A-Z]/, "Password needs an uppercase letter.")
  .regex(/\d/, "Password needs a number.").regex(/[^A-Za-z0-9]/, "Password needs a special character (like ! @ # $).");
const code6 = z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code.");

const startSchema = z.object({ email }).strict();
const verifySchema = z.object({ email, code: code6 }).strict();
const registerDone = z.object({ proof: z.string().min(20).max(1000), name: z.string().trim().min(1, "Enter your name.").max(80), password: strongPassword, confirm: z.string().max(72) }).strict();
const resetDone = z.object({ proof: z.string().min(20).max(1000), password: strongPassword, confirm: z.string().max(72) }).strict();
const loginSchema = z.object({ email, password: z.string().min(1).max(72), totp: z.string().regex(/^\d{6}$/).optional() }).strict();
const profileSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  currentPassword: z.string().max(72).optional(),
  newPassword: strongPassword.optional()
}).strict();

const firstError = (parsed) => parsed.error.issues[0]?.message || "Invalid input.";
// Pre-computed hash so login takes the same time whether or not the email exists.
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", 12);
const proofToken = (purpose, mail, otp) => jwt.sign({ purpose, email: mail, otp }, config.jwtSecret, { algorithm: "HS256", expiresIn: "15m" });
function readProof(token, purpose) {
  try {
    const p = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
    return p.purpose === purpose ? p : null;
  } catch { return null; }
}
const otpFail = (res, e) => {
  if (e instanceof OtpError) return res.status(e.status).json({ error: e.message, ...e.extra });
  throw e;
};

/** Records a successful sign-in; sends a security e-mail when the device is new for this account. */
/** Stamps the logout time on the user's most recent open sign-in (shown to the owner in the admin panel). */
async function markLogout(userId) {
  await query(
    `update public.login_events set logout_at = now()
     where id = (select id from public.login_events where user_id = $1 and success and logout_at is null order by id desc limit 1)`, [userId]);
}

async function recordLogin(req, user) {
  const ua = String(req.get("user-agent") || "").slice(0, 300);
  const ip = clientIp(req), dh = deviceHash(ua), device = deviceLabel(ua), country = countryOf(req);
  const known = (await query("select 1 from public.login_events where user_id = $1 and device_hash = $2 and success limit 1", [user.id, dh])).rows[0];
  const had = (await query("select 1 from public.login_events where user_id = $1 and success limit 1", [user.id])).rows[0];
  const isNew = Boolean(had) && !known;
  await query(
    "insert into public.login_events (user_id, email, ip, user_agent, device, device_hash, country, new_device) values ($1,$2,$3,$4,$5,$6,$7,$8)",
    [user.id, user.email, ip, ua, device, dh, country, isNew]
  );
  await query("update public.users set last_login = now(), last_seen_at = now(), last_ip = $2 where id = $1", [user.id, ip]);
  if (isNew) {
    sendNewLoginMail(user.email, { device, ip, country, when: new Date().toUTCString() }).catch((e) => console.error("login alert mail failed:", e.message));
  }
}

/** What the browser needs to draw the screens. (No secrets, no admin hints.) */
router.get("/options", (_req, res) => {
  res.json({ google: config.google.enabled, canRegister: config.canVerifyEmail, emailMode: config.smtp.ready ? "smtp" : config.devMail ? "dev" : "off" });
});

// ───────────── Sign-up: 1) email → 2) code → 3) password ─────────────
router.post(["/register/start", "/send-register-otp"], otpIpLimit, wrap(async (req, res) => {
  const parsed = startSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: firstError(parsed) });
  if (!config.canVerifyEmail) return res.status(503).json({ error: "Email sign-up isn't available right now. Please try again later." });
  const mail = parsed.data.email;
  const bad = await checkEmailDomain(mail);
  if (bad) return res.status(400).json({ error: bad });
  const exists = (await query("select 1 from public.users where lower(email) = $1", [mail])).rows[0];
  if (exists) return res.status(409).json({ error: "Email already exists. Please log in or use another email." });
  try {
    const { code, retryAfter } = await createOtp(mail, "register", clientIp(req));
    const sent = await sendOtpMail(mail, code, "register");
    res.json({ ok: true, retryAfter, mailSent: sent });
  } catch (e) { otpFail(res, e); }
}));

router.post(["/register/verify"], otpVerifyLimit, wrap(async (req, res) => {
  const parsed = verifySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: firstError(parsed) });
  try {
    const id = await checkOtp(parsed.data.email, "register", parsed.data.code);
    res.json({ ok: true, proof: proofToken("register", parsed.data.email, id) });
  } catch (e) { otpFail(res, e); }
}));

// One verify endpoint for both flows: { email, code, purpose: "REGISTRATION" | "PASSWORD_RESET" }
router.post("/verify-otp", otpVerifyLimit, wrap(async (req, res) => {
  const parsed = z.object({ email, code: code6, purpose: z.enum(["REGISTRATION", "PASSWORD_RESET", "register", "reset"]).default("REGISTRATION") }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: firstError(parsed) });
  const purpose = /^(reset|PASSWORD_RESET)$/.test(parsed.data.purpose) ? "reset" : "register";
  try {
    const id = await checkOtp(parsed.data.email, purpose, parsed.data.code);
    res.json({ ok: true, proof: proofToken(purpose, parsed.data.email, id) });
  } catch (e) { otpFail(res, e); }
}));

router.post(["/register/complete", "/complete-registration"], authLimit, wrap(async (req, res) => {
  const parsed = registerDone.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: firstError(parsed) });
  if (parsed.data.password !== parsed.data.confirm) return res.status(400).json({ error: "Passwords don't match." });
  const proof = readProof(parsed.data.proof, "register");
  if (!proof) return res.status(401).json({ error: "Your verification expired. Please start again.", restart: true });
  if (!(await spendOtp(proof.otp, proof.email, "register"))) return res.status(401).json({ error: "This verification was already used. Please start again.", restart: true });
  const exists = (await query("select 1 from public.users where lower(email) = $1", [proof.email])).rows[0];
  if (exists) return res.status(409).json({ error: "Email already exists. Please log in or use another email." });

  const hash = await bcrypt.hash(parsed.data.password, 12);
  let user;
  if (req.user?.role === "guest") {
    // A guest signing up keeps every card they already made: the same row becomes a real account.
    user = (await query(
      `update public.users set email = $1, name = $2, password_hash = $3, role = 'user', email_verified = true, token_version = token_version + 1
       where id = $4 and role = 'guest' returning *`,
      [proof.email, cleanText(parsed.data.name), hash, req.user.id]
    )).rows[0];
  }
  user ||= (await query(
    "insert into public.users (email, name, password_hash, email_verified, signup_ip) values ($1, $2, $3, true, $4) returning *",
    [proof.email, cleanText(parsed.data.name), hash, clientIp(req)]
  )).rows[0];
  await issueSession(res, user, req);
  await recordLogin(req, user);
  res.status(201).json({ user: publicUser(user) });
}));

// ───────────── Forgot password: 1) email → 2) code → 3) new password ─────────────
const GENERIC_FORGOT = { ok: true, message: "If an account exists with this email, a 6-digit code has been sent.", retryAfter: 60 };
router.post(["/forgot/start", "/forgot-password-otp"], otpIpLimit, wrap(async (req, res) => {
  const parsed = startSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: firstError(parsed) });
  const user = (await query("select email from public.users where lower(email) = $1 and status = 'active'", [parsed.data.email])).rows[0];
  if (!user) return res.status(404).json({ error: "No account found with this email." });
  if (!config.canVerifyEmail) return res.status(503).json({ error: "Email isn't available right now. Please try again later." });
  try {
    const { code, retryAfter } = await createOtp(parsed.data.email, "reset", clientIp(req));
    const sent = await sendOtpMail(parsed.data.email, code, "reset");
    res.json({ ok: true, retryAfter, mailSent: sent, message: "A 6-digit code has been sent to your email." });
  } catch (e) { otpFail(res, e); }
}));

router.post("/forgot/verify", otpVerifyLimit, wrap(async (req, res) => {
  const parsed = verifySchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: firstError(parsed) });
  try {
    const id = await checkOtp(parsed.data.email, "reset", parsed.data.code);
    res.json({ ok: true, proof: proofToken("reset", parsed.data.email, id) });
  } catch (e) { otpFail(res, e); }
}));

router.post(["/forgot/complete", "/reset-password"], authLimit, wrap(async (req, res) => {
  const parsed = resetDone.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: firstError(parsed) });
  if (parsed.data.password !== parsed.data.confirm) return res.status(400).json({ error: "Passwords don't match." });
  const proof = readProof(parsed.data.proof, "reset");
  if (!proof) return res.status(401).json({ error: "Your verification expired. Please start again.", restart: true });
  if (!(await spendOtp(proof.otp, proof.email, "reset"))) return res.status(401).json({ error: "This code was already used. Please start again.", restart: true });

  const hash = await bcrypt.hash(parsed.data.password, 12);
  const user = (await query(
    "update public.users set password_hash = $1 where lower(email) = $2 and status = 'active' returning *", [hash, proof.email]
  )).rows[0];
  if (!user) return res.status(400).json({ error: "Couldn't update this account." });
  await revokeAllSessions(user.id); // every device, every refresh token
  clearSession(res);
  sendPasswordChangedMail(user.email).catch((e) => console.error("password mail failed:", e.message));
  res.json({ ok: true, message: "Password updated. Please sign in." });
}));

// ───────────── Sign-in / sessions ─────────────
// Guest mode: make and send a card without registering. A guest is a real (password-less) account row, so every
// "this card belongs to you" check still applies — one guest can never see another guest's or a member's data.
router.post("/guest", guestLimit, wrap(async (req, res) => {
  if (req.user) return res.json({ user: publicUser(req.user) });
  const id = randomUUID();
  const user = (await query(
    `insert into public.users (id, email, name, password_hash, role, signup_ip)
     values ($1, $2, 'Guest', '!', 'guest', $3) returning *`,
    [id, `guest-${id}@guest.invalid`, clientIp(req)]
  )).rows[0];
  await issueSession(res, user, req);
  res.status(201).json({ user: publicUser(user) });
}));

router.post("/login", authLimit, wrap(async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter your email and password." });

  // Exponential back-off per account + IP (and per account across all IPs) — see lib/backoff.js. A correct password resets it.
  const wait = await loginWait(parsed.data.email, clientIp(req));
  if (wait > 0) return res.set("Retry-After", String(wait)).status(429).json({ error: waitMessage(wait), retryAfter: wait });

  const user = (await query("select * from public.users where lower(email) = $1", [parsed.data.email])).rows[0];
  const ok = user?.role !== "guest" && (await bcrypt.compare(parsed.data.password, user?.password_hash || DUMMY_HASH));
  const failLogin = () => query("insert into public.login_events (user_id, email, ip, user_agent, device, success) values ($1,$2,$3,$4,$5,false)",
    [user?.id ?? null, parsed.data.email, clientIp(req), String(req.get("user-agent") || "").slice(0, 300), deviceLabel(req.get("user-agent") || "")]).catch(() => {});
  if (user && ok && user.totp_enabled) {
    if (!parsed.data.totp) return res.status(401).json({ error: "Enter the 6-digit code from your authenticator app.", needTotp: true });
    let step = null;
    try { step = verifyTotp(unseal(user.totp_secret), parsed.data.totp); } catch { /* corrupt secret → treated as wrong */ }
    // The step must be newer than the last one used, so a code that was shoulder-surfed or intercepted can't be replayed.
    if (!step || step <= Number(user.totp_last_step)) { await failLogin(); return res.status(401).json({ error: "Wrong or expired code.", needTotp: true }); }
    await query("update public.users set totp_last_step = $1 where id = $2", [step, user.id]);
  }
  if (!user || !ok) {
    query("insert into public.login_events (user_id, email, ip, user_agent, device, success) values ($1,$2,$3,$4,$5,false)",
      [user?.id ?? null, parsed.data.email, clientIp(req), String(req.get("user-agent") || "").slice(0, 300), deviceLabel(req.get("user-agent") || "")]).catch(() => {});
    return res.status(401).json({ error: "Wrong email or password." });
  }
  if (user.status !== "active") return res.status(403).json({ error: "This account has been suspended." });
  if (!user.email_verified) return res.status(403).json({ error: "This account isn't verified. Use “Forgot password” to verify your email and set a new password." });

  await issueSession(res, user, req);
  if (user.role === "superadmin") issueAdminPass(res, user); // password (+2-step code) was just proven; valid 30 min
  await recordLogin(req, user);
  res.json({ user: publicUser(user) });
}));

/** Silent session renewal: exchanges the refresh cookie for a new access + refresh pair (rotation). */
router.post("/refresh", authLimit, wrap(async (req, res) => {
  const r = await rotateRefresh(req, res);
  if (!r.user) return res.status(401).json({ error: "Please sign in again.", benign: Boolean(r.benign) });
  res.json({ user: publicUser(r.user) });
}));

// ───────────── Google sign-in (OpenID Connect, authorization-code flow + PKCE) ─────────────
const b64url = (buf) => Buffer.from(buf).toString("base64url");
const GCOOKIE = "lp_google";
const gRedirectUri = `${config.publicUrl}/api/auth/google/callback`;
const safeNext = (n) => (typeof n === "string" && /^\/[A-Za-z0-9/_\-?=&.%]*$/.test(n) && !n.startsWith("//") ? n : "/dashboard");

router.get("/google", authLimit, (req, res) => {
  if (!config.google.enabled) return res.redirect(`${config.publicUrl}/login?error=${encodeURIComponent("Google sign-in isn't configured on this server.")}`);
  const state = b64url(randomBytes(18));
  const nonce = b64url(randomBytes(18));
  const verifier = b64url(randomBytes(48));
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  // State, nonce and PKCE verifier live in a signed, short-lived cookie bound to THIS browser.
  const signed = jwt.sign({ state, nonce, verifier, next: safeNext(req.query.next) }, config.jwtSecret, { expiresIn: "10m" });
  res.cookie(GCOOKIE, signed, { httpOnly: true, sameSite: "lax", secure: config.cookieSecure, maxAge: 600_000, path: "/api/auth/google" });
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: config.google.clientId, redirect_uri: gRedirectUri, response_type: "code",
    scope: "openid email profile", state, nonce, code_challenge: challenge, code_challenge_method: "S256",
    prompt: "select_account"
  }).toString();
  res.redirect(url.toString());
});

router.get("/google/callback", authLimit, wrap(async (req, res) => {
  const fail = (msg) => res.redirect(`${config.publicUrl}/login?error=${encodeURIComponent(msg)}`);
  res.clearCookie(GCOOKIE, { path: "/api/auth/google" });
  if (!config.google.enabled) return fail("Google sign-in isn't configured.");
  if (req.query.error) return fail("Google sign-in was cancelled.");

  let saved;
  try { saved = jwt.verify(req.cookies?.[GCOOKIE] || "", config.jwtSecret, { algorithms: ["HS256"] }); }
  catch { return fail("Your Google sign-in expired. Please try again."); }
  if (!req.query.code || typeof req.query.state !== "string" || req.query.state !== saved.state) {
    return fail("Google sign-in couldn't be verified. Please try again.");
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    signal: AbortSignal.timeout(15_000),
    body: new URLSearchParams({
      code: String(req.query.code), client_id: config.google.clientId, client_secret: config.google.clientSecret,
      redirect_uri: gRedirectUri, grant_type: "authorization_code", code_verifier: saved.verifier
    })
  }).catch(() => null);
  const tokens = tokenRes?.ok ? await tokenRes.json().catch(() => null) : null;
  if (!tokens?.id_token) return fail("Google didn't accept the sign-in. Please try again.");

  // The id_token came straight from Google over TLS, so we validate its claims (OIDC §3.1.3.7).
  let claims;
  try { claims = JSON.parse(Buffer.from(tokens.id_token.split(".")[1], "base64url").toString("utf8")); }
  catch { return fail("Google sent an unreadable response."); }
  const issuerOk = claims.iss === "https://accounts.google.com" || claims.iss === "accounts.google.com";
  if (!issuerOk || claims.aud !== config.google.clientId || claims.exp * 1000 < Date.now() ||
      claims.nonce !== saved.nonce || claims.email_verified !== true || !claims.sub || !claims.email) {
    return fail("Google sign-in failed its security checks.");
  }

  const mail = String(claims.email).toLowerCase();
  const name = cleanText(String(claims.name || mail.split("@")[0])).slice(0, 80) || "Friend";
  const randomPw = () => bcrypt.hashSync(randomBytes(24).toString("hex"), 10);

  let user = (await query("select * from public.users where google_sub = $1", [claims.sub])).rows[0];
  if (!user) {
    const byEmail = (await query("select * from public.users where lower(email) = $1", [mail])).rows[0];
    if (byEmail) {
      // Google just proved this person owns the address. If an unverified password account was
      // squatting on it, its password is destroyed and all old sessions are dropped.
      user = (await query(
        `update public.users set google_sub = $1, email_verified = true,
           password_hash = case when email_verified then password_hash else $2 end,
           token_version = case when email_verified then token_version else token_version + 1 end
         where id = $3 returning *`,
        [claims.sub, randomPw(), byEmail.id]
      )).rows[0];
    } else {
      user = (await query(
        "insert into public.users (email, name, password_hash, google_sub, email_verified) values ($1, $2, $3, $4, true) returning *",
        [mail, name, randomPw(), claims.sub]
      )).rows[0];
    }
  }
  if (user.status !== "active") return fail("This account has been suspended.");
    await issueSession(res, user, req);
  await recordLogin(req, user);
  res.redirect(`${config.publicUrl}${saved.next}`);
}));

router.post("/logout", wrap(async (req, res) => {
  const raw = req.cookies?.lp_refresh;
  if (raw) {
    const h = createHash("sha256").update(raw).digest("hex");
    const t = (await query("select user_id from public.refresh_tokens where token_hash = $1", [h])).rows[0];
    if (t) await markLogout(t.user_id);
    await query("update public.refresh_tokens set revoked_at = now() where token_hash = $1", [h]);
  }
  clearSession(res);
  res.json({ ok: true });
}));

// Signs the user out on every device.
router.post("/logout-all", requireAuth, wrap(async (req, res) => {
  await markLogout(req.user.id);
  await revokeAllSessions(req.user.id);
  clearSession(res);
  res.json({ ok: true });
}));

router.get("/me", (req, res) => {
  res.set("Cache-Control", "no-store");
  res.json({ user: req.user ? publicUser(req.user) : null });
});

router.patch("/me", requireAuth, wrap(async (req, res) => {
  if (req.user.role === "guest") return res.status(403).json({ error: "Create a free account first." });
  const parsed = profileSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: firstError(parsed) });
  const { name, currentPassword, newPassword } = parsed.data;

  if (name) await query("update public.users set name = $1 where id = $2", [cleanText(name), req.user.id]);

  if (newPassword) {
    const ok = currentPassword && (await bcrypt.compare(currentPassword, req.user.password_hash));
    if (!ok) return res.status(400).json({ error: "Current password is incorrect." });
    const hash = await bcrypt.hash(newPassword, 12);
    await query("update public.users set password_hash = $1 where id = $2", [hash, req.user.id]);
    await revokeAllSessions(req.user.id);
    const { rows } = await query("select * from public.users where id = $1", [req.user.id]);
    await issueSession(res, rows[0], req); // keep this device signed in, drop all others
    sendPasswordChangedMail(rows[0].email).catch(() => {});
    return res.json({ user: publicUser(rows[0]) });
  }

  const { rows } = await query("select * from public.users where id = $1", [req.user.id]);
  res.json({ user: publicUser(rows[0]) });
}));