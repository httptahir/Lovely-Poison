// Run via reset-owner.bat (server must be stopped). Asks for the owner email + a new password in this window,
// so nothing in api\.env (like a "#" in the password) can get in the way.
import readline from "node:readline";
import bcrypt from "bcryptjs";
import { pool, query } from "./db.js";
import { runSchema } from "./bootstrap.js";

const rl = readline.createInterface({ input: process.stdin });
const lines = rl[Symbol.asyncIterator]();
const ask = async (q) => { process.stdout.write(q); const { value } = await lines.next(); return (value || "").trim(); };
try {
  const email = (await ask("Owner email: ")).toLowerCase();
  const pw = await ask("New owner password (12+ characters, you can see what you type): ");
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("That is not a valid email.");
  if (pw.length < 12) throw new Error("The password must have at least 12 characters.");
  await runSchema(); // makes sure the tables exist (harmless if they already do)
  await query(
    `insert into public.users (email, name, password_hash, role, email_verified) values ($1, 'Super Admin', $2, 'superadmin', true)
     on conflict ((lower(email))) do update set role = 'superadmin', status = 'active', email_verified = true, password_hash = excluded.password_hash, token_version = public.users.token_version + 1`,
    [email, await bcrypt.hash(pw, 12)]
  );
  await query("delete from public.login_events where lower(email) = $1 and not success", [email]);
  await query("update public.users set role = 'user', token_version = token_version + 1 where role = 'superadmin' and lower(email) <> $1", [email]);
  console.log(`\n✓ Done. Start the server (start.bat), open /admin and sign in with:\n   email:    ${email}\n   password: exactly what you just typed (${pw.length} characters)\n`);
} catch (e) {
  console.error("\n✗", e.message, "\n(If it says the database is locked, close the server window first.)");
  process.exitCode = 1;
} finally {
  rl.close();
  await pool.end();
}