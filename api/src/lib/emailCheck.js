import { promises as dns } from "node:dns";

const DISPOSABLE = new Set(["mailinator.com","guerrillamail.com","guerrillamail.net","10minutemail.com","10minutemail.net","tempmail.com","temp-mail.org","temp-mail.io","yopmail.com","yopmail.net","trashmail.com","throwawaymail.com","getnada.com","nada.email","maildrop.cc","dispostable.com","sharklasers.com","grr.la","fakeinbox.com","mailnesia.com","mintemail.com","mohmal.com","emailondeck.com","tempinbox.com","spamgourmet.com","mytemp.email","tempail.com","burnermail.io","discard.email","moakt.com","tmpmail.org","tmail.ws","dropmail.me","inboxkitten.com","mail.tm","fexbox.org","linshiyouxiang.net"]);
const KNOWN_GOOD = new Set(["gmail.com","googlemail.com","outlook.com","hotmail.com","live.com","msn.com","yahoo.com","ymail.com","icloud.com","me.com","proton.me","protonmail.com","aol.com","zoho.com","gmx.com"]);
let dnsWorks = null; // cached sanity probe: if even google.com does not resolve, DNS itself is broken here
async function checkDnsWorks() {
  if (dnsWorks !== null) return dnsWorks;
  try { await dns.resolve4("google.com"); dnsWorks = true; } catch { dnsWorks = false; setTimeout(() => { dnsWorks = null; }, 60_000).unref(); }
  return dnsWorks;
}
const BAD_TLD_DOMAINS = new Set(["example.com", "example.org", "example.net", "test.com", "domain.com", "email.com", "mail.com.invalid"]);

/**
 * Is this a real, deliverable email domain?  Returns null if fine, or a message for the user.
 * Only a DEFINITIVE "domain doesn't exist / has no mail server" rejects; temporary DNS trouble lets it through
 * (the 6-digit code still proves ownership, because only the real inbox can receive it).
 */
export async function checkEmailDomain(email) {
  const domain = String(email).split("@")[1]?.toLowerCase();
  if (!domain || !domain.includes(".")) return "That email address isn't valid.";
  if (DISPOSABLE.has(domain)) return "Temporary / disposable email addresses aren't allowed. Please use your real email.";
  if (BAD_TLD_DOMAINS.has(domain) || /\.(invalid|test|localhost|example)$/.test(domain)) return "That email address isn't valid — please use a real email you can open.";
  if (process.env.NODE_ENV === "test" || KNOWN_GOOD.has(domain)) return null;
  if (!(await checkDnsWorks())) return null;
  const dead = (e) => ["ENOTFOUND", "ENODATA", "NXDOMAIN"].includes(e?.code);
  try {
    const mx = await dns.resolveMx(domain);
    if (mx.length && !(mx.length === 1 && mx[0].exchange === "")) return null;
    return "That email domain can't receive mail. Please check for typos.";
  } catch (e) {
    if (!dead(e)) return null;
    try {
      await dns.resolve4(domain);
      return null; // no MX but has an A record: mail servers fall back to it
    } catch (e2) {
      return dead(e2) ? "That email doesn't look real — its domain doesn't exist. Please check for typos." : null;
    }
  }
}
