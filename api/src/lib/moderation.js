import { config } from "../config.js";

// Starter list — extend with MODERATION_WORDS in .env. Matches whole words/phrases.
const DEFAULT_WORDS = [
  "kill yourself", "kys", "i will kill you", "i'll kill you", "rape",
  "bomb threat", "porn", "nude", "nudes", "sex video", "scam", "send money",
  "bitcoin giveaway", "free robux", "click here to win"
];

const words = [...new Set([...DEFAULT_WORDS, ...config.moderationWords])];
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const wordRe = words.length
  ? new RegExp(`(?<![a-z0-9])(${words.map(escapeRe).join("|")})(?![a-z0-9])`, "i")
  : null;

/** Returns an array of reasons (empty = clean). */
export function scanCard(fields) {
  const reasons = [];
  const blob = [
    fields.recipientName, fields.senderName, fields.occasion,
    fields.message, fields.secretMessage, fields.secretHint
  ].filter(Boolean).join("\n");

  const hit = wordRe?.exec(blob);
  if (hit) reasons.push(`Flagged phrase: "${hit[1].toLowerCase()}"`);

  const links = blob.match(/https?:\/\/|www\./gi) || [];
  if (links.length >= 3) reasons.push("Too many links in text (possible spam)");

  // Links to unfamiliar sites are held for review (phishing protection). Allow-list: ALLOWED_LINK_DOMAINS.
  for (const m of blob.matchAll(/(?:https?:\/\/|www\.)([a-z0-9.-]+\.[a-z]{2,})/gi)) {
    const host = m[1].toLowerCase();
    if (!config.allowedLinkDomains.some((d) => host === d || host.endsWith(`.${d}`))) { reasons.push(`Link to an unfamiliar site (${host}) — possible phishing`); break; }
  }

  if (/(.)\1{14,}/.test(blob)) reasons.push("Repeated-character spam");
  return reasons;
}