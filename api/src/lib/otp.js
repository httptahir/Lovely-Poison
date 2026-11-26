import bcrypt from "bcryptjs";
import { randomInt } from "node:crypto";
import { query } from "../db.js";

export const OTP_SECONDS = 60; // a code is valid for exactly one minute; a newer code replaces it
export const MAX_ATTEMPTS = 3; // 3 wrong tries and this code is dead — request a new one
const RESEND_SECONDS = 60;
const DAILY_LIMIT = 10;

export class OtpError extends Error {
  constructor(message, status = 400, extra = {}) { super(message); this.status = status; this.extra = extra; }
}

/**
 * Creates a fresh 6-digit code for (email, purpose).
 * - at most 1 per 60 s and 10 per day per email
 * - the previous active code is invalidated in the SAME statement that inserts the new one, so only one can ever be valid
 * - only a bcrypt hash is stored; the plain code is returned once, to be e-mailed, and never logged here
 */
export async function createOtp(email, purpose, ip) {
  const last = (await query(
    "select created_at from public.auth_otps where lower(email) = $1 and purpose = $2 order by created_at desc limit 1", [email, purpose]
  )).rows[0];
  if (last) {
    const wait = RESEND_SECONDS - Math.floor((Date.now() - new Date(last.created_at).getTime()) / 1000);
    if (wait > 0) throw new OtpError(`Please wait ${wait} seconds before requesting another code.`, 429, { retryAfter: wait });
  }
  const today = (await query(
    "select count(*)::integer as n from public.auth_otps where lower(email) = $1 and created_at > now() - interval '24 hours'", [email]
  )).rows[0];
  if (today.n >= DAILY_LIMIT) throw new OtpError("Daily code limit reached for this email. Try again tomorrow.", 429, { retryAfter: 3600 });

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const hash = await bcrypt.hash(code, 10);
  await query(
    `with invalidate as (
       update public.auth_otps set consumed_at = now()
       where lower(email) = $1 and purpose = $2 and consumed_at is null returning id
     )
     insert into public.auth_otps (email, purpose, otp_hash, expires_at, ip)
     values ($1, $2, $3, now() + make_interval(secs => $4), $5)`,
    [email, purpose, hash, OTP_SECONDS, ip]
  );
  query("delete from public.auth_otps where created_at < now() - interval '3 days'").catch(() => {});
  return { code, retryAfter: RESEND_SECONDS };
}

/** Checks a submitted code. Throws OtpError on any failure; returns the otp row id on success. */
export async function checkOtp(email, purpose, code) {
  const row = (await query(
    `select * from public.auth_otps
     where lower(email) = $1 and purpose = $2 and consumed_at is null and verified_at is null and expires_at > now()
     order by created_at desc limit 1`, [email, purpose]
  )).rows[0];
  if (!row) throw new OtpError("That code is wrong or has expired. Request a new one.");
  if (row.attempts >= MAX_ATTEMPTS) throw new OtpError("Too many wrong attempts. Request a new code.", 429);
  const ok = await bcrypt.compare(code, row.otp_hash);
  if (!ok) {
    const n = (await query("update public.auth_otps set attempts = attempts + 1 where id = $1 returning attempts", [row.id])).rows[0].attempts;
    const left = MAX_ATTEMPTS - n;
    throw new OtpError(left > 0 ? `Incorrect code. ${left} ${left === 1 ? "attempt" : "attempts"} left.` : "Too many wrong attempts. Request a new code.", left > 0 ? 400 : 429);
  }
  await query("update public.auth_otps set verified_at = now() where id = $1", [row.id]);
  return row.id;
}

/** A verified code can be spent exactly once (to create the account / reset the password). */
export async function spendOtp(id, email, purpose) {
  const { rows } = await query(
    `update public.auth_otps set consumed_at = now()
     where id = $1 and lower(email) = $2 and purpose = $3 and verified_at is not null and consumed_at is null
       and verified_at > now() - interval '15 minutes' returning id`, [id, email, purpose]
  );
  return Boolean(rows[0]);
}