import { runSchema, seedTemplates, seedAdmin } from "./bootstrap.js";
import { pool } from "./db.js";

try {
  await runSchema();
  console.log("✓ Database schema is up to date.");
  console.log(`✓ Templates seeded (${await seedTemplates()} new).`);
  const admin = await seedAdmin();
  if (admin) console.log(`✓ SuperAdmin ${admin}.`);
} catch (err) {
  console.error("✗ Migration failed:", err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
