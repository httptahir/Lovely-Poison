import { z } from "zod";
import { query } from "../db.js";
import { deleteFile } from "../lib/storage.js";
import { ensureUploadColumns } from "../lib/uploadLog.js";

/**
 * Admin "Uploaded photos" review: every photo/video users uploaded, with the uploader, so the owner can
 * spot illegal or abusive content, delete a file and block the uploader's email (blocking = the existing ban in /admin/users/:id).
 * Mounted from admin.js with the SAME owner-only gate (admin password re-entry included) as every other admin route.
 */
export default function mountPhotoRoutes(router, { owner, audit, wrap }) {
  router.get("/photos", owner, wrap(async (req, res) => {
    await ensureUploadColumns();
    const kind = ["image", "video"].includes(req.query.kind) ? req.query.kind : "all";
    const find = String(req.query.q || "").trim().toLowerCase().slice(0, 80);
    const offset = Math.max(0, Math.min(100000, parseInt(req.query.offset, 10) || 0));
    const LIMIT = 24;
    const { rows } = await query(
      `with m as (
         select distinct on (x.url) x.url, x.user_id, x.card_id, x.created_at
         from (
           select unnest(c.media_urls) as url, c.user_id, c.id::text as card_id, c.created_at from public.cards c
           union all
           select l.url, l.user_id, null::text, l.created_at from public.upload_log l where l.url is not null and not l.removed
         ) x
         order by x.url, (x.card_id is null), x.created_at desc
       )
       select m.url, m.card_id as "cardId", m.created_at as "createdAt",
              u.id as "userId", case when u.role = 'guest' then null else u.email end as email, u.name, u.role, u.status,
              l.bytes,
              case when m.url ~* '\\.(mp4|webm|mov)(\\?|$)' then 'video' else 'image' end as kind,
              count(*) over()::integer as total
       from m
       join public.users u on u.id = m.user_id
       left join lateral (select bytes from public.upload_log where url = m.url order by id desc limit 1) l on true
       where ($1 = 'all' or $1 = (case when m.url ~* '\\.(mp4|webm|mov)(\\?|$)' then 'video' else 'image' end))
         and ($2 = '' or position($2 in lower(u.email)) > 0 or position($2 in lower(coalesce(u.name, ''))) > 0)
       order by m.created_at desc
       offset $3 limit $4`,
      [kind, find, offset, LIMIT]
    );
    const total = rows[0]?.total ?? 0;
    res.json({
      items: rows.map(({ total: _t, bytes, ...r }) => ({ ...r, bytes: bytes == null ? null : Number(bytes) })),
      total,
      hasMore: offset + rows.length < total
    });
  }));

  router.post("/photos/remove", owner, wrap(async (req, res) => {
    const parsed = z.object({ url: z.string().min(1).max(700) }).strict().safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: "Invalid request." });
    const { url } = parsed.data;
    await ensureUploadColumns();
    // Only files that really belong to an upload / card can be deleted — never an arbitrary path.
    const known = await query(
      `select 1 from public.cards where $1 = any(media_urls)
       union all select 1 from public.upload_log where url = $1 limit 1`, [url]);
    if (!known.rows[0]) return res.status(404).json({ error: "File not found." });
    await deleteFile(url);
    await query("update public.cards set media_urls = array_remove(media_urls, $1) where $1 = any(media_urls)", [url]);
    await query("update public.upload_log set removed = true where url = $1", [url]);
    await audit(req, "photo.delete", url.slice(-80));
    res.json({ ok: true });
  }));
}
