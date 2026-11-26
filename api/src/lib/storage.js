import { randomBytes } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";
import { config } from "../config.js";

const here = path.dirname(fileURLToPath(import.meta.url));
export const UPLOAD_DIR = path.resolve(here, "../../uploads");

const useSupabase = Boolean(config.supabaseUrl && config.supabaseServiceKey);
const supabase = useSupabase
  ? createClient(config.supabaseUrl, config.supabaseServiceKey, { auth: { persistSession: false } })
  : null;

export const storageMode = useSupabase ? "supabase" : "local";

/** Saves a verified file; returns a public URL (absolute for Supabase, "/uploads/x" for local). */
export async function saveFile(buffer, { ext, mime }, userId) {
  const name = `${userId}/${Date.now()}-${randomBytes(6).toString("hex")}.${ext}`;

  if (supabase) {
    const { error } = await supabase.storage
      .from(config.supabaseBucket)
      .upload(name, buffer, { contentType: mime, upsert: false, cacheControl: "31536000" });
    if (error) throw new Error(`Storage upload failed: ${error.message}`);
    return supabase.storage.from(config.supabaseBucket).getPublicUrl(name).data.publicUrl;
  }

  const full = path.join(UPLOAD_DIR, name);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, buffer);
  return `/uploads/${name}`;
}

/** Deletes a stored file by the public URL saveFile() returned. Returns true if something was removed. */
export async function deleteFile(url) {
  try {
    if (supabase) {
      const marker = `/object/public/${config.supabaseBucket}/`;
      const i = String(url).indexOf(marker);
      if (i < 0) return false;
      const { error } = await supabase.storage.from(config.supabaseBucket).remove([decodeURIComponent(String(url).slice(i + marker.length).split("?")[0])]);
      return !error;
    }
    if (!String(url).startsWith("/uploads/")) return false;
    const full = path.resolve(UPLOAD_DIR, decodeURIComponent(String(url).slice(9)));
    if (!full.startsWith(UPLOAD_DIR + path.sep)) return false;
    await unlink(full);
    return true;
  } catch { return false; }
}