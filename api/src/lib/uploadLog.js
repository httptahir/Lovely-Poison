import { query } from "../db.js";

let ready = null;
/** Makes sure upload_log can remember WHICH file each upload was (url + kind + removed flag). Safe to run any number of times. */
export function ensureUploadColumns() {
  if (!ready) {
    ready = (async () => {
      await query("alter table public.upload_log add column if not exists url text");
      await query("alter table public.upload_log add column if not exists kind text");
      await query("alter table public.upload_log add column if not exists removed boolean not null default false");
      await query("create index if not exists upload_log_url_idx on public.upload_log (url)");
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

/** Records an upload (used for quotas AND for the admin "Uploaded photos" review). Never lets bookkeeping fail an upload. */
export async function logUpload(userId, size, url = null, kind = null) {
  try {
    await ensureUploadColumns();
    await query("insert into public.upload_log (user_id, bytes, url, kind) values ($1, $2, $3, $4)", [userId, size, url, kind]);
  } catch (e) {
    console.warn("upload_log (with file info) failed, saving the quota record only:", e.message);
    await query("insert into public.upload_log (user_id, bytes) values ($1, $2)", [userId, size]);
  }
}
