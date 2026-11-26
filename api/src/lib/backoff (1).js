import { config } from "../config.js";
import { query } from "../db.js";

const delaySeconds = (fails, free) => (fails <= free ? 0 : Math.min(config.auth.backoffMaxSeconds, config.auth.backoffBaseSeconds * 2 ** (fails - free - 1)));

/**
 * Exponential back-off for sign-in (and admin unlock) instead of a hard lock-out:
 *  - per account + per IP: after `freeAttempts` wrong passwords the waiting time is 15 s, 30 s, 60 s, 2 min … up to 15 min
 *  - per account across ALL IPs (rotating proxies don't help): same idea with a higher free allowance
 * A correct sign-in resets everything. Returns the seconds the caller still has to wait (0 = go ahead).
 */
export async function loginWait(email, ip) {
  const { rows: [r] } = await query(
    `with f as (
       select ip, created_at from public.login_events
        where lower(email) = $1 and not success
          and created_at > now() - make_interval(mins => $3::int)
          and created_at > coalesce((select max(created_at) from public.login_events where lower(email) = $1 and success), 'epoch'))
     select count(*) filter (where ip = $2)::int as mine,
            coalesce(extract(epoch from now() - max(created_at) filter (where ip = $2)), 1e9)::float as mine_ago,
            count(*)::int as total,
            coalesce(extract(epoch from now() - max(created_at)), 1e9)::float as total_ago
       from f`,
    [String(email).toLowerCase(), ip, config.auth.failWindowMinutes]);
  const wait = Math.max(delaySeconds(r.mine, config.auth.freeAttempts) - r.mine_ago, delaySeconds(r.total, config.auth.accountFreeAttempts) - r.total_ago);
  return wait > 0 ? Math.ceil(wait) : 0;
}

export const waitMessage = (s) =>
  `Too many wrong attempts. Please try again in ${s < 60 ? `${s} second${s === 1 ? "" : "s"}` : `${Math.ceil(s / 60)} minute${Math.ceil(s / 60) === 1 ? "" : "s"}`}, or use “Forgot password”.`;
