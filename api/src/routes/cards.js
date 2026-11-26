import { Router } from "express";
import { z } from "zod";
import { clientIp, deviceLabel } from "../lib/device.js";
import { timingSafeEqual } from "node:crypto";
import { query } from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import { createLimit, unlockLimit, reportLimit, reactLimit, shareLimit } from "../middleware/security.js";
import { cleanText, cleanUrl } from "../lib/sanitize.js";
import { newSlug, SLUG_RE } from "../lib/slug.js";
import { scanCard } from "../lib/moderation.js";
import { cache } from "../lib/cache.js";
import { hasPurchased } from "./payments.js";
import { config } from "../config.js";
import { sendCardOpenedMail, sendCardShareMail } from "../lib/mails.js";

export const router = Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const BOXES = ["royal-envelope", "ivory-envelope", "velvet-box", "neon-box", "glass-box", "treasure-chest", "stage-curtain", "heart-locket", "love-scroll", "rose-bloom", "love-book", "magic-door", "star-jar"];
const text = (max) => z.string().trim().min(1).max(max);
const optional = (max) => z.string().trim().max(max).default("");

// An audio value is a built-in synth preset ("preset:velvet"), a YouTube video ("yt:<11-char id>"),
// or (older cards) an http(s) URL / local upload path.
const audioSchema = z.string().trim().max(600).default("").refine(
  (v) => v === "" || /^preset:[a-z]{3,20}$/.test(v) || /^yt:[A-Za-z0-9_-]{11}$/.test(v) || /^https?:\/\//.test(v) || /^\/uploads\//.test(v),
  "Invalid music choice."
);
const mediaUrl = z.string().trim().max(600).refine(
  (v) => /^https?:\/\//.test(v) || /^\/uploads\//.test(v), "Invalid photo URL."
);

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RESERVED = ["admin", "api", "login", "register", "forgot", "studio", "dashboard", "templates", "c", "s", "uploads", "assets"];
const FONTS = ["classic", "script", "serif", "modern", "hand"];
const STICKERS = ["❤️", "🌹", "✨", "🎂", "🎁", "🌙", "⭐", "🦋", "🕊️", "🍫", "🥂", "💍"];
const cardSchema = z.object({
  recipientName: text(80),
  senderName: text(80),
  occasion: text(80),
  message: z.string().trim().max(1500).default(""),
  secretType: z.enum(["none", "scratch", "cipher"]).default("none"),
  secretMessage: optional(500),
  secretHint: optional(120),
  secretAnswer: optional(60),
  templateKey: z.string().regex(/^[a-z0-9-]{2,40}$/).default("rose-velvet"),
  boxStyle: z.enum(BOXES).default("royal-envelope"),
  vibe: z.string().regex(/^([a-z]{3,12}|#[0-9a-fA-F]{6})$/, "Invalid colour.").default("rose"),
  mediaUrls: z.array(mediaUrl).max(8).default([]),
  photoLayout: z.enum(["polaroid", "grid"]).default("polaroid"),
  audioUrl: audioSchema,
  voiceUrl: z.string().trim().max(300).default("").refine((v) => v === "" || /^(\/uploads\/[A-Za-z0-9._\/-]+|https:\/\/[^\s]+)$/.test(v), "Invalid voice note."),
  alias: z.string().trim().toLowerCase().max(24).refine((v) => v === "" || (/^[a-z0-9][a-z0-9-]{2,23}$/.test(v) && !RESERVED.includes(v)), "Short link: 3–24 letters, numbers or dashes.").default(""),
  openAt: z.string().datetime({ offset: true }).nullable().optional(),
  fontKey: z.enum(FONTS).default("classic"),
  stickers: z.array(z.enum(STICKERS)).max(8).default([]),
  publish: z.boolean().default(true)
}).strict();

const normalize = (s) => s.trim().toLowerCase().replace(/\s+/g, " ");
const safeEqual = (a, b) => {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

// What the OWNER sees (dashboard / edit form).
const ownerRow = (r) => ({
  id: r.id, slug: r.slug, status: r.status,
  recipientName: r.recipient_name, senderName: r.sender_name, occasion: r.occasion,
  message: r.message, secretType: r.secret_type, secretMessage: r.secret_message,
  secretHint: r.secret_hint, secretAnswer: r.secret_answer,
  templateKey: r.template_key, boxStyle: r.box_style, vibe: r.vibe,
  mediaUrls: r.media_urls, photoLayout: r.photo_layout, audioUrl: r.audio_url,
  openAt: r.open_at, fontKey: r.font_key, stickers: r.stickers, voiceUrl: r.voice_url, alias: r.alias || "",
  views: Number(r.views_count), lastOpenedAt: r.last_opened_at, reactions: r.reactions || [], shares: r.shares || [],
  createdAt: r.created_at, updatedAt: r.updated_at
});

// What the RECIPIENT sees. A cipher-locked secret is never sent until solved server-side.
const publicRow = (r) => ({
  slug: r.slug,
  recipientName: r.recipient_name, senderName: r.sender_name, occasion: r.occasion,
  message: r.message,
  secretType: r.secret_type,
  secretMessage: r.secret_type === "scratch" ? r.secret_message : "",
  secretHint: r.secret_type === "cipher" ? r.secret_hint : "",
  hasSecret: r.secret_type !== "none" && Boolean(r.secret_message),
  templateKey: r.template_key, boxStyle: r.box_style, vibe: r.vibe,
  mediaUrls: r.media_urls, photoLayout: r.photo_layout, audioUrl: r.audio_url,
  openAt: r.open_at, fontKey: r.font_key, stickers: r.stickers, voiceUrl: r.voice_url
});

function toDb(data) {
  const secretOn = data.secretType !== "none" && data.secretMessage;
  return {
    recipient_name: cleanText(data.recipientName),
    sender_name: cleanText(data.senderName),
    occasion: cleanText(data.occasion),
    message: cleanText(data.message, { multiline: true }),
    secret_type: secretOn ? data.secretType : "none",
    secret_message: secretOn ? cleanText(data.secretMessage, { multiline: true }) : "",
    secret_hint: secretOn && data.secretType === "cipher" ? cleanText(data.secretHint) : "",
    secret_answer: secretOn && data.secretType === "cipher" ? normalize(cleanText(data.secretAnswer)) : "",
    template_key: data.templateKey,
    box_style: data.boxStyle,
    vibe: data.vibe,
    media_urls: data.mediaUrls.map((u) => (u.startsWith("/uploads/") ? u : cleanUrl(u))).filter(Boolean),
    photo_layout: data.photoLayout,
    audio_url: data.audioUrl
  };
}

async function saveExtras(id, data) {
  await query("update public.cards set open_at = $1, font_key = $2, stickers = $3, voice_url = $4, alias = $5 where id = $6",
    [data.openAt || null, data.fontKey, data.stickers, data.voiceUrl, data.alias || null, id]);
}

// A short link that's already used gets a number added instead of an error.
async function freeAlias(alias, exceptId) {
  if (!alias || !(await aliasTaken(alias, exceptId))) return alias;
  for (let i = 2; i < 200; i++) {
    const tryIt = `${alias.slice(0, 24 - String(i).length - 1)}-${i}`;
    if (!(await aliasTaken(tryIt, exceptId))) return tryIt;
  }
  return "";
}
async function aliasTaken(alias, exceptId) {
  if (!alias) return false;
  const { rows } = await query("select 1 from public.cards where lower(alias) = $1 and ($2::uuid is null or id <> $2::uuid)", [alias, exceptId || null]);
  return rows.length > 0;
}

/** Premium templates need a $1 unlock (staff are exempt). Only enforced when publishing. */
async function premiumProblem(user, data) {
  return null; // everything on Lovely Poison is free — no template is locked behind a payment
  // eslint-disable-next-line no-unreachable
  if (!data.publish || user.role === "superadmin") return null;
  const t = (await query("select is_premium from public.templates where key = $1", [data.templateKey])).rows[0];
  if (!t?.is_premium) return null;
  if (user.role === "guest") return { premium: true, templateKey: data.templateKey, needAccount: true };
  return (await hasPurchased(user.id, data.templateKey)) ? null : { premium: true, templateKey: data.templateKey };
}

function validate(data) {
  if (data.publish && !data.message.trim() && data.mediaUrls.length === 0) {
    return "Write a message or add a photo before publishing.";
  }
  if (data.secretType === "cipher" && data.secretMessage && !data.secretAnswer.trim()) {
    return "Cipher lock needs an answer.";
  }
  return null;
}

async function templateExists(key) {
  const { rows } = await query("select 1 from public.templates where key = $1", [key]);
  return rows.length > 0;
}

async function flagIfNeeded(card, fields, user) {
  if (user?.role === "superadmin") return card.status; // the owner's own cards are never held
  const reasons = scanCard(fields);
  if (!reasons.length) return card.status;
  await query("update public.cards set status = 'held' where id = $1", [card.id]);
  for (const reason of reasons) {
    await query("insert into public.moderation_flags (card_id, reason, source) values ($1, $2, 'auto')", [card.id, reason]);
  }
  cache.del(`card:${card.slug}`);
  return "held";
}

// ───────── Owner endpoints ─────────
router.get("/mine", requireAuth, wrap(async (req, res) => {
  const { rows } = await query(
    `select c.*, coalesce((select json_agg(json_build_object('emoji', r.emoji, 'reply', r.reply, 'at', r.created_at) order by r.created_at desc)
        from (select * from public.card_reactions where card_id = c.id order by created_at desc limit 20) r), '[]'::json) as reactions,
            coalesce((select json_agg(json_build_object('channel', s.channel, 'target', s.target, 'at', s.created_at) order by s.created_at desc)
        from (select * from public.card_shares where card_id = c.id order by created_at desc limit 30) s), '[]'::json) as shares
     from public.cards c where c.user_id = $1 order by c.created_at desc limit 500`,
    [req.user.id]
  );
  res.set("Cache-Control", "no-store");
  res.json({ cards: rows.map(ownerRow) });
}));

router.get("/mine/:id", requireAuth, wrap(async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(404).json({ error: "Card not found." });
  const { rows } = await query("select * from public.cards where id = $1 and user_id = $2", [req.params.id, req.user.id]);
  if (!rows[0]) return res.status(404).json({ error: "Card not found." });
  res.set("Cache-Control", "no-store");
  res.json({ card: ownerRow(rows[0]) });
}));

router.post("/", requireAuth, createLimit, wrap(async (req, res) => {
  const parsed = cardSchema.safeParse(withoutReadOnly(req.body));
  if (!parsed.success) return res.status(400).json({ error: cardProblem(parsed.error) });
  const problem = validate(parsed.data);
  if (problem) return res.status(400).json({ error: problem });
  if (!(await templateExists(parsed.data.templateKey))) return res.status(400).json({ error: "Unknown template." });
  const prem = await premiumProblem(req.user, parsed.data);
  if (prem) return res.status(402).json({ error: prem.needAccount ? "Premium templates need a free account. Create one (your card is kept) and unlock it for $1." : "This is a premium template. Unlock it for $1 to publish.", ...prem });
  parsed.data.alias = await freeAlias(parsed.data.alias, req.params.id); // taken? → quietly use name-2, name-3 …

  const d = toDb(parsed.data);
  const status = parsed.data.publish ? "active" : "draft";

  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const { rows } = await query(
        `insert into public.cards
          (slug, user_id, recipient_name, sender_name, occasion, message, secret_type, secret_message,
           secret_hint, secret_answer, template_key, box_style, vibe, media_urls, photo_layout, audio_url, status)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)
         returning *`,
        [newSlug(), req.user.id, d.recipient_name, d.sender_name, d.occasion, d.message, d.secret_type,
         d.secret_message, d.secret_hint, d.secret_answer, d.template_key, d.box_style, d.vibe,
         d.media_urls, d.photo_layout, d.audio_url, status]
      );
      await saveExtras(rows[0].id, parsed.data);
      let card = (await query("select * from public.cards where id = $1", [rows[0].id])).rows[0];
      if (status === "active") {
        const finalStatus = await flagIfNeeded(card, parsed.data, req.user);
        card = { ...card, status: finalStatus };
      }
      return res.status(201).json({ card: ownerRow(card), path: `/c/${card.slug}` });
    } catch (err) {
      if (err.code === "23505") continue; // slug collision → retry
      throw err;
    }
  }
  res.status(503).json({ error: "Could not create a unique card link. Try again." });
}));

// Read-only fields the app may send back when editing a card (e.g. who it was sent to) are ignored instead of rejected.
const READ_ONLY = ["id", "slug", "status", "views", "lastOpenedAt", "createdAt", "updatedAt", "reactions", "shares"];
const withoutReadOnly = (b) => { if (!b || typeof b !== "object" || Array.isArray(b)) return b; const rest = { ...b }; for (const k of READ_ONLY) delete rest[k]; return rest; };

// Tell the person WHICH field is wrong (field names only — never values or internals).
const FIELD_LABELS = { recipientName: "recipient name", senderName: "your name", occasion: "occasion", message: "message", secretMessage: "secret message", secretHint: "secret hint", secretAnswer: "secret answer", templateKey: "design", boxStyle: "opening style", vibe: "colour", mediaUrls: "photos", photoLayout: "photo layout", audioUrl: "music", voiceUrl: "voice note", alias: "short link", fontKey: "font", stickers: "stickers", openAt: "opening time", secretType: "secret type" };
const cardProblem = (err) => {
  const labels = [...new Set(err.issues.map((i) => i.code === "unrecognized_keys" ? "unknown field" : FIELD_LABELS[i.path?.[0]] || null).filter(Boolean))];
  return labels.length ? `Please check: ${labels.join(", ")}.` : "Check the names, occasion and message lengths.";
};

router.put("/:id", requireAuth, createLimit, wrap(async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(404).json({ error: "Card not found." });
  const parsed = cardSchema.safeParse(withoutReadOnly(req.body));
  if (!parsed.success) return res.status(400).json({ error: cardProblem(parsed.error) });
  const problem = validate(parsed.data);
  if (problem) return res.status(400).json({ error: problem });
  if (!(await templateExists(parsed.data.templateKey))) return res.status(400).json({ error: "Unknown template." });
  const prem = await premiumProblem(req.user, parsed.data);
  if (prem) return res.status(402).json({ error: prem.needAccount ? "Premium templates need a free account. Create one (your card is kept) and unlock it for $1." : "This is a premium template. Unlock it for $1 to publish.", ...prem });
  parsed.data.alias = await freeAlias(parsed.data.alias, req.params.id); // taken? → quietly use name-2, name-3 …

  const existing = await query("select * from public.cards where id = $1 and user_id = $2", [req.params.id, req.user.id]);
  const old = existing.rows[0];
  if (!old) return res.status(404).json({ error: "Card not found." });
  if (old.status === "blocked") return res.status(403).json({ error: "This card was removed by moderators." });

  const d = toDb(parsed.data);
  // Editing never un-holds a card; publishing a draft activates it; "save as draft" keeps drafts as drafts.
  let status = old.status;
  if (old.status === "draft" && parsed.data.publish) status = "active";
  if (old.status === "draft" && !parsed.data.publish) status = "draft";
  // A card held by the automatic check goes live again as soon as the owner of the card edits out the problem (reports by readers still need a moderator).
  if (old.status === "held" && parsed.data.publish) {
    const reported = (await query("select 1 from public.moderation_flags where card_id = $1 and source = 'report' and status = 'open'", [old.id])).rows.length > 0;
    if (!reported && (req.user.role === "superadmin" || !scanCard(parsed.data).length)) {
      status = "active";
      await query("update public.moderation_flags set status = 'approved', reviewed_at = now() where card_id = $1 and source = 'auto' and status = 'open'", [old.id]);
    }
  }

  const { rows } = await query(
    `update public.cards set
       recipient_name=$1, sender_name=$2, occasion=$3, message=$4, secret_type=$5, secret_message=$6,
       secret_hint=$7, secret_answer=$8, template_key=$9, box_style=$10, vibe=$11, media_urls=$12,
       photo_layout=$13, audio_url=$14, status=$15, updated_at=now()
     where id=$16 returning *`,
    [d.recipient_name, d.sender_name, d.occasion, d.message, d.secret_type, d.secret_message, d.secret_hint,
     d.secret_answer, d.template_key, d.box_style, d.vibe, d.media_urls, d.photo_layout, d.audio_url,
     status, old.id]
  );
  await saveExtras(rows[0].id, parsed.data);
  let card = (await query("select * from public.cards where id = $1", [rows[0].id])).rows[0];
  cache.del(`card:${card.slug}`);
  if (card.status === "active") {
    card = { ...card, status: await flagIfNeeded(card, parsed.data, req.user) };
  }
  res.json({ card: ownerRow(card), path: `/c/${card.slug}` });
}));

router.delete("/:id", requireAuth, wrap(async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) return res.status(404).json({ error: "Card not found." });
  const { rows } = await query("delete from public.cards where id = $1 and user_id = $2 returning slug", [req.params.id, req.user.id]);
  if (!rows[0]) return res.status(404).json({ error: "Card not found." });
  cache.del(`card:${rows[0].slug}`);
  res.json({ ok: true });
}));

// ───────── Public (recipient) endpoints ─────────
// Records (and for email, performs) a "send this card to …" action so the owner can see who received what.
router.post("/:id/share", requireAuth, shareLimit, wrap(async (req, res) => {
  if (!UUID.test(req.params.id)) return res.status(404).json({ error: "Card not found." });
  const parsed = z.object({
    channel: z.enum(["email", "whatsapp", "sms", "facebook", "messenger", "x", "linkedin", "telegram", "snapchat", "pinterest", "reddit", "instagram", "tiktok", "link", "other"]),
    target: z.string().trim().max(254).optional()
  }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Invalid share." });
  const { channel } = parsed.data;
  let target = parsed.data.target || null;
  if (channel === "email") {
    const e = z.string().email().safeParse((target || "").toLowerCase());
    if (!e.success) return res.status(400).json({ error: "Enter a valid email address." });
    target = e.data;
  } else if (channel === "whatsapp" || channel === "sms") {
    const num = (target || "").replace(/[\s().-]/g, "");
    if (!/^\+?[0-9]{7,15}$/.test(num)) return res.status(400).json({ error: "Enter the number with country code, e.g. +923001234567." });
    target = num;
  } else target = null;
  const { rows } = await query("select id, slug, alias, sender_name from public.cards where id = $1 and user_id = $2 and status = 'active'", [req.params.id, req.user.id]);
  const card = rows[0];
  if (!card) return res.status(404).json({ error: "Publish the card first." });
  const link = `${config.publicUrl}${card.alias ? `/s/${card.alias}` : `/c/${card.slug}`}`;
  if (channel === "email") {
    // Anti-abuse: the site must never become a spam relay. Per-user and site-wide daily caps.
    const c = (await query(
      `select count(*) filter (where user_id = $1)::integer as mine, count(*)::integer as total
       from public.card_shares where channel = 'email' and created_at > now() - interval '24 hours'`, [req.user.id])).rows[0];
    const cap = req.user.role === "guest" ? config.emailShareDailyGuest : config.emailShareDailyPerUser;
    if (c.mine >= cap) return res.status(429).json({ error: req.user.role === "guest" ? `Guests can email ${cap} cards a day. Create a free account to send more, or share the link.` : `You can email up to ${cap} cards a day. Share the link instead.` });
    if (c.total >= config.emailShareDailyGlobal) return res.status(429).json({ error: "Email sending is paused for today. Please share the link instead." });
    try { await sendCardShareMail(target, { sender: card.sender_name, link }); }
    catch { return res.status(502).json({ error: "Could not send the email right now. Copy the link instead." }); }
  }
  await query("insert into public.card_shares (card_id, user_id, channel, target) values ($1, $2, $3, $4)", [card.id, req.user.id, channel, target]);
  res.json({ ok: true, link });
}));

router.get("/alias/:alias", wrap(async (req, res) => {
  const a = String(req.params.alias || "").toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{2,23}$/.test(a)) return res.status(404).json({ error: "Card not found." });
  const { rows } = await query("select slug from public.cards where lower(alias) = $1 and status = 'active'", [a]);
  if (!rows[0]) return res.status(404).json({ error: "Card not found." });
  res.json({ slug: rows[0].slug });
}));

router.get("/public/:slug", wrap(async (req, res) => {
  const { slug } = req.params;
  if (!SLUG_RE.test(slug)) return res.status(400).json({ error: "Invalid card link." });

  const key = `card:${slug}`;
  let payload = cache.get(key);
  if (payload === undefined) {
    const { rows } = await query("select * from public.cards where slug = $1", [slug]);
    const row = rows[0];
    if (!row || row.status === "draft" || row.status === "blocked") payload = null;
    else if (row.status === "held") payload = { held: true };
    else payload = publicRow(row);
    cache.set(key, payload, 30_000);
  }

  res.set("Cache-Control", "no-store");
  if (!payload) return res.status(404).json({ error: "This card doesn't exist or is no longer available." });
  if (payload.held) return res.status(423).json({ error: "This card is being reviewed and isn't available right now." });
  if (payload.openAt && new Date(payload.openAt) > new Date()) {
    // Scheduled delivery: reveal nothing but who it's from and when it opens.
    const { slug, recipientName, senderName, occasion, vibe, boxStyle, openAt } = payload;
    return res.json({ locked: true, slug, recipientName, senderName, occasion, vibe, boxStyle, openAt, serverNow: new Date().toISOString() });
  }
  res.json(payload);
}));

// Counted once per envelope opening (not on every page load). Atomic increment.
router.post("/public/:slug/open", wrap(async (req, res) => {
  const { slug } = req.params;
  if (!SLUG_RE.test(slug)) return res.status(400).json({ error: "Invalid card link." });
  const { rows } = await query(
    `update public.cards set views_count = views_count + 1, last_opened_at = now()
     where slug = $1 and status = 'active' and (open_at is null or open_at <= now()) returning id, views_count::text as opens`,
    [slug]
  );
  if (!rows[0]) return res.status(404).json({ error: "Card not found." });
  const ua = String(req.get("user-agent") || "").slice(0, 300);
  query("insert into public.card_views (card_id, ip, user_agent, device) values ($1, $2, $3, $4)",
    [rows[0].id, clientIp(req), ua, deviceLabel(ua)]).catch(() => {});
  // Email the owner at most once per hour per card (atomic claim, so concurrent opens send one mail).
  query(
    `update public.cards c set last_notified_at = now()
     from public.users u
     where c.id = $1 and u.id = c.user_id and (c.last_notified_at is null or c.last_notified_at < now() - interval '1 hour')
     returning u.email, c.recipient_name`, [rows[0].id]
  ).then(({ rows: n }) => n[0] && sendCardOpenedMail(n[0].email, { recipient: n[0].recipient_name, link: `${config.publicUrl}/dashboard` })).catch(() => {});
  res.json({ opens: rows[0].opens });
}));

router.post("/public/:slug/unlock", unlockLimit, wrap(async (req, res) => {
  const { slug } = req.params;
  if (!SLUG_RE.test(slug)) return res.status(400).json({ error: "Invalid card link." });
  const parsed = z.object({ answer: z.string().trim().min(1).max(60) }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Type your answer." });

  const { rows } = await query(
    "select secret_type, secret_message, secret_answer from public.cards where slug = $1 and status = 'active'",
    [slug]
  );
  const row = rows[0];
  if (!row || row.secret_type !== "cipher") return res.status(404).json({ error: "Nothing to unlock." });

  if (!safeEqual(normalize(parsed.data.answer), row.secret_answer)) {
    return res.status(403).json({ error: "Not quite — try again." });
  }
  res.json({ secretMessage: row.secret_message });
}));

const EMOJIS = ["❤️", "😍", "🥹", "😂", "🔥", "🙏"];
router.post("/public/:slug/react", reactLimit, wrap(async (req, res) => {
  const { slug } = req.params;
  if (!SLUG_RE.test(slug)) return res.status(400).json({ error: "Invalid card link." });
  const parsed = z.object({ emoji: z.enum(EMOJIS), reply: z.string().trim().max(200).optional() }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Pick a reaction." });
  const { rows } = await query("select id from public.cards where slug = $1 and status = 'active'", [slug]);
  if (!rows[0]) return res.status(404).json({ error: "Card not found." });
  await query("insert into public.card_reactions (card_id, emoji, reply, ip) values ($1, $2, $3, $4)",
    [rows[0].id, parsed.data.emoji, parsed.data.reply ? cleanText(parsed.data.reply) : null, clientIp(req)]);
  res.json({ ok: true, message: "Sent! They'll see it on their dashboard 💌" });
}));

router.post("/public/:slug/report", reportLimit, wrap(async (req, res) => {
  const { slug } = req.params;
  if (!SLUG_RE.test(slug)) return res.status(400).json({ error: "Invalid card link." });
  const parsed = z.object({ reason: z.string().trim().min(3).max(150) }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Tell us briefly what's wrong." });

  const { rows } = await query("select id from public.cards where slug = $1", [slug]);
  if (!rows[0]) return res.status(404).json({ error: "Card not found." });
  await query(
    "insert into public.moderation_flags (card_id, reason, source) values ($1, $2, 'report')",
    [rows[0].id, `Reported: ${cleanText(parsed.data.reason)}`]
  );
  res.json({ ok: true, message: "Thanks — our moderators will take a look." });
}));