import jwt from "jsonwebtoken";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { config } from "../config.js";
import { query } from "../db.js";
import { clientIp } from "../lib/device.js";

export const COOKIE = "lp_token";          // short-lived access token (15 min)
export const REFRESH_COOKIE = "lp_refresh"; // long-lived opaque refresh token (30 days), rotated on every use
const ACCESS_MS = 15 * 60 * 1000;
const REFRESH_MS = 30 * 24 * 60 * 60 * 1000;
const sha256 = (s) => createHash("sha256").update(s).digest("hex");

const cookieBase = { httpOnly: true, secure: config.cookieSecure };

function setAccess(res, user) {
  const token = jwt.sign({ sub: user.id, tv: user.token_version }, config.jwtSecret, { algorithm: "HS256", expiresIn: "15m" });
  res.cookie(COOKIE, token, { ...cookieBase, sameSite: "lax", maxAge: ACCESS_MS, path: "/" });
}

async function newRefresh(res, user, req, familyId = randomUUID()) {
  const raw = randomBytes(48).toString("base64url");
  await query(
    `insert into public.refresh_tokens (user_id, family_id, token_hash, expires_at, ip, user_agent)
     values ($1, $2, $3, now() + interval '30 days', $4, $5)`,
    [user.id, familyId, sha256(raw), clientIp(req), String(req.get("user-agent") || "").slice(0, 300)]
  );
  // Strict + scoped to the auth endpoints: the browser never sends it anywhere else.
  res.cookie(REFRESH_COOKIE, raw, { ...cookieBase, sameSite: "strict", maxAge: REFRESH_MS, path: "/api/auth" });
}

/** Signs the user in: short access cookie + rotating refresh cookie. */
export async function issueSession(res, user, req) {
  setAccess(res, user);
  await newRefresh(res, user, req);
}

// ───────── Admin pass: a separate short-lived cookie that the owner must re-earn with the password (and 2-step code) ─────────
export const ADMIN_COOKIE = "lp_admin";
const ADMIN_MS = 30 * 60 * 1000;
export function issueAdminPass(res, user) {
  const token = jwt.sign({ sub: user.id, tv: user.token_version, purpose: "admin" }, config.jwtSecret, { algorithm: "HS256", expiresIn: "30m" });
  res.cookie(ADMIN_COOKIE, token, { ...cookieBase, sameSite: "strict", maxAge: ADMIN_MS, path: "/api/admin" });
}
export function hasAdminPass(req) {
  try {
    const p = jwt.verify(req.cookies?.[ADMIN_COOKIE] || "", config.jwtSecret, { algorithms: ["HS256"] });
    return p.purpose === "admin" && p.sub === req.user?.id && p.tv === req.user?.token_version;
  } catch { return false; }
}
export const clearAdminPass = (res) => res.clearCookie(ADMIN_COOKIE, { ...cookieBase, sameSite: "strict", path: "/api/admin" });

export function clearSession(res) {
  clearAdminPass(res);
  res.clearCookie(COOKIE, { ...cookieBase, sameSite: "lax", path: "/" });
  res.clearCookie(REFRESH_COOKIE, { ...cookieBase, sameSite: "strict", path: "/api/auth" });
}

/** Kills every session on every device (access tokens via token_version, refresh tokens via revoked_at). */
export async function revokeAllSessions(userId) {
  await query("update public.users set token_version = token_version + 1 where id = $1", [userId]);
  await query("update public.refresh_tokens set revoked_at = now() where user_id = $1 and revoked_at is null", [userId]);
}

/**
 * Refresh-token rotation. A valid token is exchanged for a new pair. A token that was already used
 * (stolen/replayed) revokes the user's sessions everywhere.
 * Returns the user, or null (and a reason) when the caller must sign in again.
 */
export async function rotateRefresh(req, res) {
  const raw = req.cookies?.[REFRESH_COOKIE];
  if (!raw) return { user: null };
  const { rows } = await query("select * from public.refresh_tokens where token_hash = $1", [sha256(raw)]);
  const t = rows[0];
  if (!t || new Date(t.expires_at) < new Date()) { clearSession(res); return { user: null }; }

  if (t.revoked_at || t.replaced_at) {
    const recentlyRotated = t.replaced_at && !t.revoked_at && Date.now() - new Date(t.replaced_at).getTime() < 15_000;
    if (recentlyRotated) return { user: null, benign: true }; // another tab refreshed a moment ago — not an attack
    await revokeAllSessions(t.user_id); // reuse of an old token ⇒ assume theft
    clearSession(res);
    return { user: null, reuse: true };
  }
  const u = (await query("select * from public.users where id = $1", [t.user_id])).rows[0];
  if (!u || u.status !== "active") { clearSession(res); return { user: null }; }

  // Atomic claim: only one request can flip replaced_at from null.
  const claim = await query("update public.refresh_tokens set replaced_at = now() where id = $1 and replaced_at is null and revoked_at is null returning id", [t.id]);
  if (!claim.rows[0]) return { user: null, benign: true };
  setAccess(res, u);
  await newRefresh(res, u, req, t.family_id);
  return { user: u };
}

export const publicUser = (u) => ({
  id: u.id, email: u.email, name: u.name, role: u.role, createdAt: u.created_at
});

const lastSeenWrites = new Map();

/** Attaches req.user when a valid session cookie / Bearer token exists. Never rejects. */
export async function loadUser(req, _res, next) {
  try {
    const header = req.get("authorization");
    const token = req.cookies?.[COOKIE] || (header?.startsWith("Bearer ") ? header.slice(7) : null);
    if (!token) return next();

    const payload = jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] });
    const { rows } = await query("select * from public.users where id = $1", [payload.sub]);
    const user = rows[0];
    if (user && user.status === "active" && user.token_version === payload.tv) {
      req.user = user;
      // Track "active sessions" for the admin dashboard, at most once a minute per user.
      const last = lastSeenWrites.get(user.id) || 0;
      if (Date.now() - last > 60_000) {
        lastSeenWrites.set(user.id, Date.now());
        query("update public.users set last_seen_at = now() where id = $1", [user.id]).catch(() => {});
      }
    }
  } catch { /* invalid / expired token → treated as logged out */ }
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ error: "Please sign in." });
  next();
}

export const requireRole = (...roles) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: "Please sign in." });
  if (!roles.includes(req.user.role)) return res.status(403).json({ error: "You don't have access to this." });
  next();
};