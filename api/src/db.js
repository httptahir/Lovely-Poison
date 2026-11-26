import pg from "pg";
import path from "node:path";
import { config, DATA_DIR } from "./config.js";

// Supabase requires SSL; a local Postgres usually doesn't.
function buildPoolConfig() {
  const url = new URL(config.databaseUrl);
  const local = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  // Strip sslmode from the URL so our explicit `ssl` option is the single source of truth.
  url.searchParams.delete("sslmode");
  return {
    connectionString: url.toString(),
    ssl: local ? false : { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000
  };
}

/**
 * Local database for development: PGlite = a real PostgreSQL compiled to WebAssembly, stored in api/.data/db.
 * It exposes the same query() shape as pg.Pool so the rest of the app doesn't care which one it talks to.
 */
async function createLocalPool() {
  const { PGlite, types } = await import("@electric-sql/pglite");
  const dir = path.join(DATA_DIR, "db");
  const open = async () => {
    const d = new PGlite(dir, { parsers: { [types.INT8]: (v) => Number(v), [types.NUMERIC]: (v) => Number(v) } });
    await d.waitReady;
    return d;
  };
  let db;
  try {
    db = await open();
  } catch (err) {
    // Typically "RuntimeError: Aborted()" — the local database files were damaged (e.g. the server was force-killed
    // mid-write). Keep the damaged copy for inspection and start with a fresh database instead of crashing forever.
    const { renameSync, existsSync } = await import("node:fs");
    const backup = `${dir}-broken-${new Date().toISOString().replace(/[:.]/g, "-")}`;
    console.error(`\n⚠ The local database could not be opened (${String(err.message).split("\n")[0]}).`);
    if (!existsSync(dir)) throw err;
    renameSync(dir, backup);
    console.error(`  The damaged copy was moved to: ${backup}\n  Starting with a fresh empty database (accounts created before must be registered again).\n`);
    db = await open();
  }
  return {
    async query(text, params) {
      if (params && params.length) {
        const r = await db.query(text, params);
        return { rows: r.rows, rowCount: r.affectedRows ?? r.rows.length };
      }
      const results = await db.exec(text); // allows multi-statement SQL (schema.sql)
      const last = results[results.length - 1] || { rows: [] };
      return { rows: last.rows, rowCount: last.affectedRows ?? last.rows.length };
    },
    end: () => db.close(),
    on() {}
  };
}

export let pool;
export let usingLocalDb = config.localDb;
if (config.localDb) {
  pool = await createLocalPool();
} else {
  pool = new pg.Pool({ ...buildPoolConfig(), connectionTimeoutMillis: 8000 });
  pool.on("error", (err) => console.error("Postgres pool error:", err.message));
  if (process.env.NODE_ENV !== "production") {
    // Development safety net: a stale/unreachable DATABASE_URL (old .env, IPv6-only Supabase host…) must not stop the site.
    try { await pool.query("select 1"); } catch (err) {
      console.warn("\n⚠ Could not reach DATABASE_URL (" + err.message + ").");
      console.warn("⚠ Using the built-in local database instead so the site still works. Fix or delete DATABASE_URL in api/.env to silence this.\n");
      pool.end().catch(() => {});
      pool = await createLocalPool();
      usingLocalDb = true;
    }
  }
}

export const query = (text, params) => pool.query(text, params);

export async function ping() {
  const t0 = performance.now();
  await pool.query("select 1");
  return Math.round(performance.now() - t0);
}