import bcrypt from "bcryptjs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { query } from "./db.js";
import { config } from "./config.js";
import { TEMPLATES } from "./seed/templates.js";

const here = path.dirname(fileURLToPath(import.meta.url));

export async function runSchema() {
  const sql = await readFile(path.resolve(here, "../../db/schema.sql"), "utf8");
  await query(sql);
}

export async function seedTemplates() {
  let added = 0;
  for (const t of TEMPLATES) {
    const r = await query(
      `insert into public.templates (key, name, category, description, style, sort_order, is_premium)
       values ($1,$2,$3,$4,$5,$6,$7) on conflict (key) do nothing`,
      [t.key, t.name, t.category, t.description, t.style, t.sort_order, t.style.layout && t.style.layout !== "classic"]
    );
    added += r.rowCount;
  }
  return added;
}

/** Does the password in api\.env match the owner's saved password? (for the start-up message) */
export async function ownerEnvMatches() {
  const { seedAdminEmail: email, seedAdminPassword: pw } = config;
  if (!email || !pw) return null;
  const r = await query("select password_hash from public.users where lower(email) = $1", [email]);
  return r.rows[0] ? bcrypt.compare(pw, r.rows[0].password_hash) : null;
}

export async function seedAdmin() {
  const { seedAdminEmail: email, seedAdminPassword: pw } = config;
  if (!email || !pw) return null;
  if (pw.length < 8) throw new Error("SEED_ADMIN_PASSWORD must be at least 8 characters.");
  const found = await query("select id, role, password_hash from public.users where lower(email) = $1", [email]);
  if (found.rows[0]) {
    const u = found.rows[0];
    let result = "exists";
    if (u.role !== "superadmin") {
      await query("update public.users set role = 'superadmin', email_verified = true where id = $1", [u.id]);
      result = "promoted";
    }
    // Restarting the server (physical access) lifts any "too many failed attempts" lock on the owner account.
    await query("delete from public.login_events where lower(email) = $1 and not success and created_at > now() - interval '1 day'", [email]);
    return result;
  }
  await query(
    "insert into public.users (email, name, password_hash, role, email_verified) values ($1, 'Super Admin', $2, 'superadmin', true)",
    [email, await bcrypt.hash(pw, 12)]
  );
  return "created";
}