import { clientIp, deviceLabel } from "../lib/device.js";
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { query, ping } from "../db.js";
import { requireAuth } from "../middleware/auth.js";
import { aiLimit, uploadLimit } from "../middleware/security.js";
import { cache } from "../lib/cache.js";
import { sniff } from "../lib/files.js";
import { config } from "../config.js";
import { seedTemplates } from "../bootstrap.js";
import { TEMPLATES } from "../seed/templates.js";
import { saveFile } from "../lib/storage.js";
import { logUpload } from "../lib/uploadLog.js";
import { generateWish, aiProvider } from "../lib/wish.js";
import { cleanText } from "../lib/sanitize.js";

export const router = Router();
/** Per-user upload quota: stops one account from filling the disk / storage bill. */
async function overQuota(user, size) {
  const userId = user.id, guest = user.role === "guest";
  const r = (await query(
    `select coalesce(sum(bytes) filter (where created_at > now() - interval '24 hours'), 0)::bigint as day_bytes,
            count(*) filter (where created_at > now() - interval '24 hours')::integer as day_count,
            coalesce(sum(bytes), 0)::bigint as total_bytes
     from public.upload_log where user_id = $1`, [userId])).rows[0];
  const maxCount = guest ? config.guestUploadDailyCount : config.uploadDailyCount;
  const maxTotal = guest ? config.guestUploadTotalBytes : config.uploadTotalBytes;
  return Number(r.day_bytes) + size > config.uploadDailyBytes || r.day_count >= maxCount || Number(r.total_bytes) + size > maxTotal;
}
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.get("/health", wrap(async (_req, res) => {
  await ping();
  res.json({ status: "ok" });
}));

// Public landing-page counters — real numbers only.
router.get("/stats", wrap(async (_req, res) => {
  let data = cache.get("public-stats");
  if (!data) {
    const { rows } = await query(`
      select
        count(*)::integer as "totalCards",
        coalesce(sum(views_count), 0)::text as "totalOpens",
        count(*) filter (where created_at >= date_trunc('day', now()))::integer as "cardsToday"
      from public.cards where status in ('active', 'held')`);
    data = rows[0];
    cache.set("public-stats", data, 15_000);
  }
  res.json(data);
}));

router.get("/templates", wrap(async (_req, res) => {
  let data = cache.get("templates");
  if (!data) {
    const list = () => query(
      `select key, name, category, description, style, false as "isPremium"
       from public.templates where is_active order by sort_order, name`
    ).then((r) => r.rows);
    try {
      // Self-healing: a brand-new or damaged database with no templates at all gets the built-in ones put back automatically.
      const { rows: [n] } = await query("select count(*)::int as n from public.templates");
      if (!n.n) await seedTemplates();
      data = await list();
    } catch (e) {
      console.warn("Templates: database problem, serving the built-in list:", e.message);
      data = TEMPLATES.map((t) => ({ key: t.key, name: t.name, category: t.category, description: t.description, style: t.style, isPremium: false }));
    }
    cache.set("templates", data, 60_000);
  }
  res.json({ templates: data });
}));

// ───────── Uploads ─────────
const MB = 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 100 * MB, files: 1 } }).single("file");
const uploadSmall = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * MB, files: 1 } }).single("file");

// Voice notes: recorded in the browser (WebM/Ogg/MP4/MP3/WAV), small, magic-byte checked.
router.post("/uploads/voice", requireAuth, uploadLimit, (req, res, next) => {
  uploadSmall(req, res, (err) => {
    if (err?.code === "LIMIT_FILE_SIZE") return res.status(413).json({ error: "Voice note is too large." });
    if (err) return res.status(400).json({ error: "Upload failed." });
    next();
  });
}, wrap(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Record a voice note first." });
  const info = sniff(req.file.buffer);
  const okType = info && (info.kind === "audio" || (info.kind === "video" && ["webm", "mp4"].includes(info.ext)));
  if (!okType) return res.status(400).json({ error: "That isn't a valid voice recording." });
  if (req.file.size > 3 * 1024 * 1024) return res.status(413).json({ error: "Voice note must be under 3 MB (about 2 minutes)." });
  if (await overQuota(req.user, req.file.size)) return res.status(429).json({ error: "Upload limit reached for today. Try again tomorrow." });
  const url = await saveFile(req.file.buffer, info, req.user.id);
  await logUpload(req.user.id, req.file.size, url, "audio");
  res.status(201).json({ url });
}));

let uploadsInFlight = 0;
const uploadSlot = (req, res, next) => { // at most 6 big uploads at once, so many users can't exhaust the server's memory
  if (uploadsInFlight >= 6) return res.status(503).json({ error: "The server is busy receiving other uploads. Please try again in a moment." });
  uploadsInFlight++;
  let done = false; const free = () => { if (!done) { done = true; uploadsInFlight--; } };
  res.on("close", free); res.on("finish", free);
  next();
};
router.post("/uploads", requireAuth, uploadLimit, uploadSlot, (req, res, next) => {
  upload(req, res, (err) => {
    if (err?.code === "LIMIT_FILE_SIZE") return res.status(413).json({ error: "File too large (videos up to 100 MB, photos up to 25 MB)." });
    if (err) return res.status(400).json({ error: "The file didn't arrive completely (connection dropped). Please try again." });
    next();
  });
}, wrap(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Choose a file." });
  const info = sniff(req.file.buffer);
  if (!info) return res.status(400).json({ error: "Only photos (JPG, PNG, WebP, GIF) or short videos (MP4, WebM, MOV) are allowed." });
  if (info.kind === "audio") {
    return res.status(400).json({ error: "Audio can't be uploaded. For music, paste a YouTube link in the Studio." });
  }
  if (info.kind === "image" && req.file.size > 25 * MB) {
    return res.status(413).json({ error: "Photos must be 25 MB or smaller." });
  }
  if (info.kind === "video" && req.file.size > 100 * MB) {
    return res.status(413).json({ error: "Videos must be 100 MB or smaller." });
  }
  if (await overQuota(req.user, req.file.size)) return res.status(429).json({ error: "Upload limit reached for today. Try again tomorrow." });
  const url = await saveFile(req.file.buffer, info, req.user.id);
  await logUpload(req.user.id, req.file.size, url, info.kind);
  res.status(201).json({ url, kind: info.kind });
}));

// ───────── AI wish & poem writer ─────────
const wishSchema = z.object({
  recipientName: z.string().trim().min(1).max(80),
  senderName: z.string().trim().max(80).default(""),
  occasion: z.string().trim().min(1).max(80),
  style: z.enum(["romantic", "warm", "playful", "poem"]).default("warm")
}).strict();

router.get("/ai/status", (_req, res) => res.json({ provider: aiProvider() }));

router.post("/ai/generate-wish", requireAuth, aiLimit, wrap(async (req, res) => {
  if (req.user.role === "guest") return res.status(403).json({ error: "The AI writer is for members. Create a free account (your card is kept)." });
  const parsed = wishSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Add the recipient's name and an occasion first." });
  const d = parsed.data;
  const out = await generateWish({
    recipientName: cleanText(d.recipientName),
    senderName: cleanText(d.senderName),
    occasion: cleanText(d.occasion),
    style: d.style
  });
  res.json(out);
}));

// ───────── Time on site: a tiny heartbeat from the browser while the tab is visible ─────────
router.post("/track/ping", wrap(async (req, res) => {
  const parsed = z.object({
    visit: z.string().uuid(),
    path: z.string().max(200).default("/"),
    seconds: z.number().int().min(0).max(60).default(15)
  }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(204).end();
  const ua = String(req.get("user-agent") || "").slice(0, 300);
  await query(
    `insert into public.site_visits (visit_id, user_id, ip, device, last_path, seconds, pings)
     values ($1, $2, $3, $4, $5, $6, 1)
     on conflict (visit_id) do update set seconds = public.site_visits.seconds + $6, pings = public.site_visits.pings + 1,
       last_path = $5, last_seen = now(), user_id = coalesce($2, public.site_visits.user_id)`,
    [parsed.data.visit, req.user?.id ?? null, clientIp(req), deviceLabel(ua), parsed.data.path, parsed.data.seconds]
  );
  res.status(204).end();
}));