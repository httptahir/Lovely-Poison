import { Router } from "express";
import bcrypt from "bcryptjs";
import { newSecret, otpauthUrl, seal, unseal, verifyTotp } from "../lib/totp.js";
import { z } from "zod";
import { query, ping } from "../db.js";
import { loginWait, waitMessage } from "../lib/backoff.js";
import { TEMPLATES } from "../seed/templates.js";
import { clearAdminPass, hasAdminPass, issueAdminPass, requireRole } from "../middleware/auth.js";
import { clientIp, deviceLabel } from "../lib/device.js";
import { errorRate } from "../middleware/traffic.js";
import { cache } from "../lib/cache.js";
import { storageMode } from "../lib/storage.js";
import { mailEnabled } from "../lib/mailer.js";
import { cleanText } from "../lib/sanitize.js";
import mountPhotoRoutes from "./adminPhotos.js";

export const router = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
// OWNER ONLY: the admin API doesn't even admit it exists to anyone who isn't the super-admin (404, not 403).
const ownerBase = (req, res, next) => (req.user?.role === "superadmin" && req.user?.status === "active" ? next() : res.status(404).json({ error: "API route not found." }));
// …and even the owner must have re-entered the password in the last 30 minutes (the "admin pass" cookie).
const owner = (req, res, next) => ownerBase(req, res, () => (hasAdminPass(req) ? next() : res.status(403).json({ error: "Admin is locked. Enter your password to continue.", locked: true })));
const staff = owner;
const superOnly = owner;
const UUID = /^[0-9a-f-]{36}$/i;
router.param("id", (_req, res, next, v) => (UUID.test(v) ? next() : res.status(404).json({ error: "Not found." })));

/** Every admin action is written to the audit trail (best effort — never breaks the action itself). */
async function audit(req, action, target = "", detail = "") {
  try {
    await query("insert into public.audit_log (actor_id, actor_email, action, target, detail) values ($1,$2,$3,$4,$5)",
      [req.user.id, req.user.email, action, String(target).slice(0, 120), String(detail).slice(0, 300)]);
  } catch (e) { console.warn("audit failed:", e.message); }
}

// ───────── Analytics ─────────
router.get("/stats", staff, wrap(async (_req, res) => {
  const [totals, hourly, series] = await Promise.all([
    query(`
      select
        (select count(*) from public.users where role <> 'guest')::integer as "totalUsers",
        (select count(*) from public.users where role <> 'guest' and created_at >= date_trunc('day', now()))::integer as "newUsersToday",
        (select count(*) from public.users where last_seen_at > now() - interval '15 minutes')::integer as "activeSessions",
        (select count(*) from public.cards where status <> 'draft')::integer as "totalCards",
        (select count(*) from public.cards where status <> 'draft' and created_at >= date_trunc('day', now()))::integer as "cardsToday",
        (select coalesce(sum(views_count), 0) from public.cards)::text as "totalViews",
        (select count(*) from public.moderation_flags where status = 'open')::integer as "openFlags",
        (select count(*) from public.cards where status = 'held')::integer as "heldCards"
    `),
    query(`
      select extract(hour from hour at time zone 'UTC')::integer as h, sum(hits)::text as hits
      from public.traffic_hourly where hour > now() - interval '7 days'
      group by 1 order by 1`),
    query(`
      select hour, hits::text as hits from public.traffic_hourly
      where hour > now() - interval '24 hours' order by hour`)
  ]);

  const daily = await query(`
    select to_char(d, 'MM-DD') as day,
      (select count(*) from public.users where role <> 'guest' and created_at::date = d)::integer as users,
      (select count(*) from public.cards where status <> 'draft' and created_at::date = d)::integer as cards
    from generate_series(current_date - 13, current_date, interval '1 day') as d order by d`);

  const byHour = Array.from({ length: 24 }, (_, h) => ({ hour: h, hits: 0 }));
  for (const r of hourly.rows) byHour[r.h].hits = Number(r.hits);
  const peak = byHour.reduce((a, b) => (b.hits > a.hits ? b : a), byHour[0]);

  res.json({
    ...totals.rows[0],
    peakHourUtc: peak.hits > 0 ? peak.hour : null,
    trafficByHourUtc: byHour,
    daily: daily.rows,
    last24h: series.rows.map((r) => ({ hour: r.hour, hits: Number(r.hits) }))
  });
}));

router.get("/health", staff, wrap(async (_req, res) => {
  let latency = null, dbOk = true;
  try { latency = await ping(); } catch { dbOk = false; }
  const mem = process.memoryUsage();
  res.json({
    api: "ok",
    database: dbOk ? "ok" : "down",
    databaseLatencyMs: latency,
    uptimeSeconds: Math.round(process.uptime()),
    memoryMb: Math.round(mem.rss / 1024 / 1024),
    errorRatePercent: errorRate(),
    cache: cache.stats(),
    storage: storageMode,
    email: mailEnabled ? "smtp" : "console",
    node: process.version
  });
}));

// ───────── Moderation queue ─────────
router.get("/moderation", staff, wrap(async (req, res) => {
  const status = ["open", "approved", "rejected"].includes(req.query.status) ? req.query.status : "open";
  const { rows } = await query(
    `select f.id, f.reason, f.source, f.status, f.created_at as "createdAt",
            c.id as "cardId", c.slug, c.status as "cardStatus", c.recipient_name as "recipientName",
            c.sender_name as "senderName", c.occasion, c.message, c.secret_message as "secretMessage",
            c.media_urls as "mediaUrls", u.email as "ownerEmail"
     from public.moderation_flags f
     join public.cards c on c.id = f.card_id
     join public.users u on u.id = c.user_id
     where f.status = $1
     order by f.created_at desc limit 200`,
    [status]
  );
  res.json({ flags: rows });
}));

router.post("/moderation/:id", staff, wrap(async (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(404).json({ error: "Flag not found." });
  const parsed = z.object({ action: z.enum(["approve", "reject"]) }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Choose approve or reject." });

  const { rows } = await query("select * from public.moderation_flags where id = $1", [req.params.id]);
  const flag = rows[0];
  if (!flag) return res.status(404).json({ error: "Flag not found." });

  const approve = parsed.data.action === "approve";
  await query(
    "update public.moderation_flags set status = $1, reviewed_by = $2, reviewed_at = now() where id = $3",
    [approve ? "approved" : "rejected", req.user.id, flag.id]
  );

  if (approve) {
    // Release the card only when no other open flags remain on it.
    await query(
      `update public.cards set status = 'active'
       where id = $1 and status = 'held'
         and not exists (select 1 from public.moderation_flags where card_id = $1 and status = 'open')`,
      [flag.card_id]
    );
  } else {
    await query("update public.cards set status = 'blocked' where id = $1", [flag.card_id]);
    await query(
      "update public.moderation_flags set status = 'rejected', reviewed_by = $2, reviewed_at = now() where card_id = $1 and status = 'open'",
      [flag.card_id, req.user.id]
    );
  }
  await audit(req, approve ? "moderation.approve" : "moderation.reject", flag.card_id);
  const slug = (await query("select slug from public.cards where id = $1", [flag.card_id])).rows[0]?.slug;
  if (slug) cache.del(`card:${slug}`);
  res.json({ ok: true });
}));

// ───────── Template manager ─────────
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const templateSchema = z.object({
  key: z.string().regex(/^[a-z0-9-]{2,40}$/),
  name: z.string().trim().min(1).max(60),
  category: z.string().trim().min(1).max(30),
  description: z.string().trim().max(160).default(""),
  style: z.object({
    bg1: hex, bg2: hex, accent: hex, text: hex,
    font: z.enum(["script", "serif", "sans"]),
    pattern: z.enum(["none", "hearts", "stars", "dots", "rays", "petals", "confetti"]),
    glyph: z.string().trim().max(4).default("♥"),
    layout: z.enum(["classic", "glass", "neon", "paper", "frame", "postcard", "ticket", "polaroid", "cosmos", "petals", "editorial"]).default("classic")
  }).strict(),
  isActive: z.boolean().default(true),
  isPremium: z.boolean().default(false),
  sortOrder: z.number().int().min(0).max(9999).default(100)
}).strict();

const tplRow = (r) => ({
  id: r.id, key: r.key, name: r.name, category: r.category, description: r.description,
  style: r.style, isActive: r.is_active, isPremium: r.is_premium, sortOrder: r.sort_order,
  builtIn: TEMPLATES.some((t) => t.key === r.key)
});

router.get("/templates", staff, wrap(async (_req, res) => {
  const { rows } = await query("select * from public.templates order by sort_order, name");
  res.json({ templates: rows.map(tplRow) });
}));

router.post("/templates", superOnly, wrap(async (req, res) => {
  const parsed = templateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Check the template fields (colors must be #RRGGBB)." });
  const t = parsed.data;
  try {
    const { rows } = await query(
      `insert into public.templates (key, name, category, description, style, is_active, sort_order, is_premium)
       values ($1,$2,$3,$4,$5,$6,$7,$8) returning *`,
      [t.key, cleanText(t.name), cleanText(t.category), cleanText(t.description), t.style, t.isActive, t.sortOrder, t.isPremium]
    );
    cache.del("templates");
    await audit(req, "template.create", t.key);
    res.status(201).json({ template: tplRow(rows[0]) });
  } catch (err) {
    if (err.code === "23505") return res.status(409).json({ error: "A template with this key already exists." });
    throw err;
  }
}));

router.patch("/templates/:key", superOnly, wrap(async (req, res) => {
  const parsed = templateSchema.partial().omit({ key: true }).safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Check the template fields." });
  // Zod 4 applies .default() inside .partial(); only keep what the owner actually sent so a PATCH never resets other fields.
  const t = Object.fromEntries(Object.entries(parsed.data).filter(([k]) => Object.hasOwn(req.body, k)));
  const { rows } = await query(
    `update public.templates set
       name = coalesce($2, name), category = coalesce($3, category), description = coalesce($4, description),
       style = coalesce($5, style), is_active = coalesce($6, is_active), sort_order = coalesce($7, sort_order), is_premium = coalesce($8, is_premium),
       updated_at = now()
     where key = $1 returning *`,
    [req.params.key, t.name && cleanText(t.name), t.category && cleanText(t.category),
     t.description !== undefined ? cleanText(t.description) : null, t.style ?? null, t.isActive ?? null, t.sortOrder ?? null, t.isPremium ?? null]
  );
  if (!rows[0]) return res.status(404).json({ error: "Template not found." });
  cache.del("templates");
  await audit(req, "template.update", req.params.key, Object.keys(t).join(","));
  res.json({ template: tplRow(rows[0]) });
}));

router.delete("/templates/:key", superOnly, wrap(async (req, res) => {
  if (TEMPLATES.some((t) => t.key === req.params.key)) return res.status(400).json({ error: "This is a built-in template. Use Disable to hide it." });
  const { rows } = await query("delete from public.templates where key = $1 returning key", [req.params.key]);
  if (!rows[0]) return res.status(404).json({ error: "Template not found." });
  cache.del("templates");
  await audit(req, "template.delete", req.params.key);
  res.json({ ok: true });
}));

// ───────── Uploaded photos review (owner only) ─────────
mountPhotoRoutes(router, { owner, audit, wrap });

// ───────── Users (SuperAdmin) ─────────
router.get("/users", superOnly, wrap(async (_req, res) => {
  const { rows } = await query(
    `select u.id, u.email, u.name, u.role, u.status, u.last_login as "lastLogin", u.created_at as "createdAt",
            u.last_ip as "lastIp", u.signup_ip as "signupIp",
            (select coalesce(sum(v.seconds), 0) from public.site_visits v where v.user_id = u.id)::integer as "secondsOnSite",
            (select count(*) from public.cards c where c.user_id = u.id)::integer as "cards"
     from public.users u where u.role <> 'guest' order by u.created_at desc limit 300`
  );
  res.json({ users: rows });
}));

router.patch("/users/:id", superOnly, wrap(async (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(404).json({ error: "User not found." });
  if (req.params.id === req.user.id) return res.status(400).json({ error: "You can't change your own role or status." });
  const parsed = z.object({
    role: z.enum(["user", "moderator", "superadmin"]).optional(),
    status: z.enum(["active", "banned"]).optional()
  }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid change." });

  const { rows } = await query(
    `update public.users set
       role = coalesce($2, role), status = coalesce($3, status),
       token_version = case when $3 = 'banned' then token_version + 1 else token_version end
     where id = $1 returning id, email, name, role, status`,
    [req.params.id, parsed.data.role ?? null, parsed.data.status ?? null]
  );
  if (!rows[0]) return res.status(404).json({ error: "User not found." });
  await audit(req, "user.update", rows[0].email, JSON.stringify(parsed.data));
  res.json({ user: rows[0] });
}));

router.delete("/users/:id", superOnly, wrap(async (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(404).json({ error: "User not found." });
  if (req.params.id === req.user.id) return res.status(400).json({ error: "You can't delete your own account." });
  const { rows } = await query("delete from public.users where id = $1 returning email", [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: "User not found." });
  await audit(req, "user.delete", rows[0].email);
  res.json({ ok: true });
}));

// ───────── Phase 2: all cards, audit trail ─────────
router.get("/cards", staff, wrap(async (req, res) => {
  const q = String(req.query.q || "").trim().slice(0, 60);
  const { rows } = await query(
    `select c.id, c.slug, c.status, c.recipient_name as "recipientName", c.sender_name as "senderName",
            c.views_count as views, c.created_at as "createdAt", u.email as "ownerEmail", u.name as "ownerName", c.occasion
     from public.cards c join public.users u on u.id = c.user_id
     where ($1 = '' or c.slug ilike '%' || $1 || '%' or u.email ilike '%' || $1 || '%' or c.recipient_name ilike '%' || $1 || '%')
     order by c.created_at desc limit 200`, [q]);
  res.json({ cards: rows });
}));

router.patch("/cards/:id", staff, wrap(async (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(404).json({ error: "Card not found." });
  const parsed = z.object({ status: z.enum(["active", "blocked"]) }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Choose active or blocked." });
  const { rows } = await query("update public.cards set status = $2 where id = $1 returning slug, status", [req.params.id, parsed.data.status]);
  if (!rows[0]) return res.status(404).json({ error: "Card not found." });
  cache.del(`card:${rows[0].slug}`);
  await audit(req, `card.${parsed.data.status}`, rows[0].slug);
  res.json({ ok: true, status: rows[0].status });
}));

router.delete("/cards/:id", superOnly, wrap(async (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(404).json({ error: "Card not found." });
  const { rows } = await query("delete from public.cards where id = $1 returning slug", [req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: "Card not found." });
  cache.del(`card:${rows[0].slug}`);
  await audit(req, "card.delete", rows[0].slug);
  res.json({ ok: true });
}));

router.get("/audit", superOnly, wrap(async (_req, res) => {
  const { rows } = await query(
    `select id, actor_email as "actor", action, target, detail, created_at as "at" from public.audit_log order by id desc limit 200`);
  res.json({ entries: rows });
}));

// ───────── Auth v2 / analytics: sign-ins, viewers, time on site ─────────
router.get("/logins", superOnly, wrap(async (_req, res) => {
  const { rows } = await query(
    `select id, email, ip, device, country, new_device as "newDevice", success, created_at as "at", logout_at as "logoutAt"
     from public.login_events order by id desc limit 300`);
  res.json({ events: rows });
}));

// Per-account summary: who signed up, last login, how many logins, how many site visits and time spent.
router.get("/user-activity", owner, wrap(async (_req, res) => {
  const totals = (await query(
    `select (select count(*) from public.site_visits)::integer as "totalVisits",
            (select count(distinct ip) from public.site_visits)::integer as "uniqueVisitors",
            (select count(*) from public.site_visits where started_at > now() - interval '24 hours')::integer as "visits24h",
            (select count(*) from public.site_visits where last_seen > now() - interval '2 minutes')::integer as "onlineNow",
            (select count(*) from public.users where role <> 'guest')::integer as "registered",
            (select coalesce(sum(hits), 0) from public.traffic_hourly)::integer as "apiRequests"`)).rows[0];
  const { rows } = await query(
    `select u.id, u.email, u.name, u.created_at as "registeredAt", u.signup_ip as "signupIp",
            (select count(*) from public.login_events e where e.user_id = u.id and e.success)::integer as logins,
            (select max(created_at) from public.login_events e where e.user_id = u.id and e.success) as "lastLogin",
            (select max(logout_at) from public.login_events e where e.user_id = u.id) as "lastLogout",
            (select count(*) from public.cards c where c.user_id = u.id)::integer as "cardsMade",
            (select count(*) from public.card_shares s where s.user_id = u.id)::integer as "cardsSent",
            (select ip from public.login_events e where e.user_id = u.id and e.success order by id desc limit 1) as "lastIp",
            (select count(*) from public.site_visits v where v.user_id = u.id)::integer as visits,
            (select coalesce(sum(seconds), 0) from public.site_visits v where v.user_id = u.id)::integer as seconds
     from public.users u where u.role <> 'guest' order by u.created_at desc limit 500`);
  res.json({ ...totals, users: rows });
}));

// Who sent which card to which email / phone number.
// ───────── Admin lock / unlock ─────────
router.get("/gate", ownerBase, wrap(async (req, res) => {
  res.json({ unlocked: hasAdminPass(req), totp: Boolean(req.user.totp_enabled), email: req.user.email });
}));
router.post("/unlock", ownerBase, wrap(async (req, res) => {
  const parsed = z.object({ password: z.string().min(1).max(72), totp: z.string().regex(/^\d{6}$/).optional() }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter your password." });
  const ip = clientIp(req);
  const wait = await loginWait(req.user.email, ip);
  if (wait > 0) return res.set("Retry-After", String(wait)).status(429).json({ error: waitMessage(wait), retryAfter: wait });
  const fail = (msg, extra = {}) => {
    query("insert into public.login_events (user_id, email, ip, user_agent, device, success) values ($1,$2,$3,$4,$5,false)",
      [req.user.id, req.user.email, ip, String(req.get("user-agent") || "").slice(0, 300), deviceLabel(req.get("user-agent") || "")]).catch(() => {});
    return res.status(401).json({ error: msg, ...extra });
  };
  const u = (await query("select * from public.users where id = $1", [req.user.id])).rows[0];
  if (!(await bcrypt.compare(parsed.data.password, u.password_hash))) return fail("Wrong password.");
  if (u.totp_enabled) {
    if (!parsed.data.totp) return res.status(401).json({ error: "Enter the 6-digit code from your authenticator app.", needTotp: true });
    let step = null;
    try { step = verifyTotp(unseal(u.totp_secret), parsed.data.totp); } catch { /* wrong */ }
    if (!step || step <= Number(u.totp_last_step)) return fail("Wrong or expired code.", { needTotp: true });
    await query("update public.users set totp_last_step = $1 where id = $2", [step, u.id]);
  }
  issueAdminPass(res, u);
  await audit(req, "admin_unlocked");
  res.json({ ok: true });
}));
router.post("/lock", ownerBase, (_req, res) => { clearAdminPass(res); res.json({ ok: true }); });

// ───────── Owner 2-step sign-in (authenticator app) ─────────
router.get("/2fa", owner, wrap(async (req, res) => {
  const u = (await query("select totp_enabled from public.users where id = $1", [req.user.id])).rows[0];
  res.json({ enabled: Boolean(u?.totp_enabled) });
}));
router.post("/2fa/setup", owner, wrap(async (req, res) => {
  const u = (await query("select email, totp_enabled from public.users where id = $1", [req.user.id])).rows[0];
  if (u.totp_enabled) return res.status(409).json({ error: "2-step sign-in is already on." });
  const secret = newSecret();
  await query("update public.users set totp_secret = $1, totp_last_step = 0 where id = $2", [seal(secret), req.user.id]);
  res.json({ secret, otpauth: otpauthUrl(secret, u.email) });
}));
router.post("/2fa/enable", owner, wrap(async (req, res) => {
  const parsed = z.object({ code: z.string().regex(/^\d{6}$/) }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter the 6-digit code." });
  const u = (await query("select totp_secret from public.users where id = $1", [req.user.id])).rows[0];
  if (!u?.totp_secret) return res.status(400).json({ error: "Start the setup first." });
  const step = verifyTotp(unseal(u.totp_secret), parsed.data.code);
  if (!step) return res.status(400).json({ error: "That code is wrong or expired. Try the next one." });
  await query("update public.users set totp_enabled = true, totp_last_step = $1 where id = $2", [step, req.user.id]);
  await audit(req, "2fa_enabled");
  res.json({ ok: true });
}));
router.post("/2fa/disable", owner, wrap(async (req, res) => {
  const parsed = z.object({ code: z.string().regex(/^\d{6}$/), password: z.string().max(72) }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Enter your password and the 6-digit code." });
  const u = (await query("select password_hash, totp_secret, totp_last_step from public.users where id = $1", [req.user.id])).rows[0];
  const pwOk = await bcrypt.compare(parsed.data.password, u.password_hash);
  const step = u.totp_secret ? verifyTotp(unseal(u.totp_secret), parsed.data.code) : null;
  if (!pwOk || !step || step <= Number(u.totp_last_step)) return res.status(400).json({ error: "Wrong password or code." });
  await query("update public.users set totp_enabled = false, totp_secret = null, totp_last_step = 0 where id = $1", [req.user.id]);
  await audit(req, "2fa_disabled");
  res.json({ ok: true });
}));

router.get("/shares", owner, wrap(async (_req, res) => {
  const { rows } = await query(
    `select s.id, s.channel, s.target, s.created_at as "at", c.slug, c.recipient_name as "recipient", c.sender_name as "sender",
            c.occasion, u.email as "ownerEmail", u.name as "ownerName"
     from public.card_shares s join public.cards c on c.id = s.card_id join public.users u on u.id = s.user_id
     order by s.id desc limit 500`);
  const totals = (await query(
    `select count(*)::integer as total, count(*) filter (where channel = 'email')::integer as emails,
            count(*) filter (where channel in ('whatsapp','sms'))::integer as phones from public.card_shares`)).rows[0];
  res.json({ shares: rows, ...totals });
}));

router.get("/viewers", staff, wrap(async (_req, res) => {
  const { rows } = await query(
    `select v.id, v.ip, v.device, v.viewed_at as "at", c.slug, c.recipient_name as "recipient", c.sender_name as "sender", u.email as "owner"
     from public.card_views v join public.cards c on c.id = v.card_id join public.users u on u.id = c.user_id
     order by v.id desc limit 300`);
  const totals = (await query(
    `select count(*)::integer as total,
            count(*) filter (where viewed_at > now() - interval '24 hours')::integer as "last24h",
            count(distinct ip)::integer as "uniqueViewers"
     from public.card_views`)).rows[0];
  res.json({ views: rows, ...totals });
}));

router.get("/traffic", staff, wrap(async (_req, res) => {
  const t = (await query(
    `select count(*)::integer as visits,
            count(*) filter (where last_seen > now() - interval '2 minutes')::integer as "onlineNow",
            coalesce(round(avg(seconds)), 0)::integer as "avgSeconds",
            coalesce(sum(seconds), 0)::integer as "totalSeconds",
            count(distinct ip)::integer as "uniqueVisitors"
     from public.site_visits where started_at > now() - interval '7 days'`)).rows[0];
  const pages = (await query(
    `select last_path as path, count(*)::integer as visits, coalesce(round(avg(seconds)), 0)::integer as "avgSeconds"
     from public.site_visits where started_at > now() - interval '7 days' group by 1 order by 2 desc limit 8`)).rows;
  const people = (await query(
    `select u.email, u.name, coalesce(sum(v.seconds), 0)::integer as seconds, count(*)::integer as visits, max(v.last_seen) as "lastSeen"
     from public.site_visits v join public.users u on u.id = v.user_id
     where v.started_at > now() - interval '7 days' group by u.email, u.name order by 3 desc limit 10`)).rows;
  res.json({ ...t, pages, people });
}));