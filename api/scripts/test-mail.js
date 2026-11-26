// Usage (from the api folder):  node scripts/test-mail.js you@gmail.com
// Sends one real test email using the SMTP settings in api/.env and prints the exact error if it fails.
import "dotenv/config";
import nodemailer from "nodemailer";
const to = process.argv[2];
const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = process.env;
const SMTP_FROM = process.env.MAIL_FROM || process.env.SMTP_FROM;
if (!to) { console.log("Usage: node scripts/test-mail.js you@gmail.com"); process.exit(1); }
if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) { console.log("SMTP_HOST / SMTP_USER / SMTP_PASS are not set in api/.env yet."); process.exit(1); }
const t = nodemailer.createTransport({ host: SMTP_HOST, port: Number(SMTP_PORT || 465), secure: Number(SMTP_PORT || 465) === 465, auth: { user: SMTP_USER, pass: SMTP_PASS } });
try {
  await t.verify();
  const r = await t.sendMail({ from: SMTP_FROM || SMTP_USER, to, subject: "Lovely Poison test email", text: "Email sending works. Your sign-up codes will arrive like this." });
  console.log("OK — email sent:", r.messageId);
} catch (e) {
  console.log("FAILED:", e.message);
  console.log("Gmail needs an App Password (not your normal password): Google Account → Security → 2-Step Verification → App passwords.");
  process.exit(1);
}
