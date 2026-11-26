import nodemailer from "nodemailer";
import { config } from "../config.js";

const transport = config.smtp.ready
  ? nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.port === 465,
      auth: { user: config.smtp.user, pass: config.smtp.pass }
    })
  : null;

export const mailEnabled = Boolean(transport);

/**
 * Sends a real email when SMTP is configured. In development without SMTP the message is
 * printed in this terminal and `false` is returned so the UI can say "not sent to a real inbox".
 */
export const testInbox = new Map(); // filled only when NODE_ENV=test
export async function sendMail({ to, subject, text, html }) {
  if (process.env.NODE_ENV === "test") { testInbox.set(to, { subject, text }); return true; }
  if (!transport) {
    if (config.isProd) return false; // never print mail contents in production
    console.log(`\n[mail NOT sent to a real inbox — dev mode] To: ${to}\nSubject: ${subject}\n${text}\n`);
    return false;
  }
  await transport.sendMail({ from: config.smtp.from, to, subject, text, html });
  return true;
}
