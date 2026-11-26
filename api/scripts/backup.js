// Backup: node scripts/backup.js   (run daily with cron / Render Cron Job / Task Scheduler)
// - Postgres/Supabase (DATABASE_URL=postgres…): uses `pg_dump` (install postgresql-client).
// - Built-in database (pglite): copies api/.data.
// Uploaded files in api/uploads are copied too. Keeps the newest KEEP backups (default 14).
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import "dotenv/config";

const here = path.dirname(fileURLToPath(import.meta.url));
const api = path.resolve(here, "..");
const out = path.resolve(process.env.BACKUP_DIR || path.join(api, "backups"));
const keep = Number(process.env.KEEP || 14);
const stamp = new Date().toISOString().replace(/[:T]/g, "-").slice(0, 19);
const dir = path.join(out, stamp);
mkdirSync(dir, { recursive: true });

const url = process.env.DATABASE_URL || "";
if (/^postgres(ql)?:/i.test(url)) {
  execFileSync("pg_dump", ["--no-owner", "--format=custom", "--file", path.join(dir, "db.dump"), url], { stdio: "inherit" });
  console.log("✓ Database dumped (restore with: pg_restore --clean --no-owner -d <url> db.dump)");
} else if (existsSync(path.join(api, ".data"))) {
  cpSync(path.join(api, ".data"), path.join(dir, "pglite-data"), { recursive: true });
  console.log("✓ Built-in database copied (stop the server before restoring: put it back as api/.data)");
}
if (existsSync(path.join(api, "uploads"))) {
  cpSync(path.join(api, "uploads"), path.join(dir, "uploads"), { recursive: true });
  console.log("✓ Uploads copied");
}
const all = readdirSync(out).filter((n) => /^\d{4}-/.test(n)).sort();
for (const old of all.slice(0, Math.max(0, all.length - keep))) rmSync(path.join(out, old), { recursive: true, force: true });
console.log(`Backup saved to ${dir}`);
