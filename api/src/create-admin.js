// Usage: npm run create-admin -- you@example.com "StrongPassword123" [--only]
//   Creates the owner, or changes the password if the account already exists (all its sessions are signed out).
//   --only  also demotes every OTHER superadmin (e.g. the old dev admin) to a normal user.
import bcrypt from "bcryptjs";
import { query, pool } from "./db.js";

const args = process.argv.slice(2);
const only = args.includes("--only");
const [email, password] = args.filter((a) => a !== "--only");
if (!email || !password || password.length < 12) {
  console.error('Usage: npm run create-admin -- email@example.com "password (12+ chars)"');
  process.exit(1);
}
try {
  const mail = email.trim().toLowerCase();
  const hash = await bcrypt.hash(password, 12);
  await query(
    `insert into public.users (email, name, password_hash, role, email_verified) values ($1, 'Super Admin', $2, 'superadmin', true)
     on conflict ((lower(email))) do update set role = 'superadmin', email_verified = true, password_hash = excluded.password_hash, token_version = public.users.token_version + 1`,
    [mail, hash]
  );
  console.log(`✓ ${mail} is now a SuperAdmin.`);
  if (only) {
    const r = await query("update public.users set role = 'user', token_version = token_version + 1 where role = 'superadmin' and lower(email) <> $1 returning email", [mail]);
    console.log(r.rows.length ? `✓ Demoted: ${r.rows.map((x) => x.email).join(", ")}` : "No other superadmins.");
  }
} catch (err) {
  console.error("✗", err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}