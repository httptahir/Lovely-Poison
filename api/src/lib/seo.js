import { query } from "../db.js";
import { config } from "../config.js";
import { SLUG_RE } from "./slug.js";

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const isVideo = (u) => /\.(mp4|webm|mov)(\?|$)/i.test(u || "");
const abs = (u) => (/^https?:\/\//.test(u) ? u : `${config.publicUrl}${u}`);

/**
 * Link preview ("rich card") for WhatsApp / Messenger / Telegram / SMS etc.: the page's <head> gets Open Graph tags,
 * so the shared link shows a title, a short line and a photo. Tapping it opens the card in the phone's browser.
 * Nothing private is exposed: no message text, no secret, and a time-locked card shows a generic teaser.
 */
export async function withShareMeta(html, { slug, alias }) {
  let r = null;
  try {
    if (slug && SLUG_RE.test(slug)) r = (await query("select * from public.cards where slug = $1", [slug])).rows[0];
    else if (alias && /^[a-z0-9-]{3,24}$/i.test(alias)) r = (await query("select * from public.cards where lower(alias) = $1", [alias.toLowerCase()])).rows[0];
  } catch { /* fall back to the generic preview */ }

  const url = `${config.publicUrl}${slug ? `/c/${slug}` : `/s/${alias}`}`;
  let title = "🎁 You've received a gift card";
  let desc = "Tap to open your gift card — made with Lovely Poison. ❤️";
  let image = `${config.publicUrl}/og-image.jpg`;

  if (r && r.status === "active") {
    title = `🎁 ${r.sender_name} sent you a gift card`;
    const locked = r.open_at && new Date(r.open_at) > new Date();
    if (locked) {
      desc = `A surprise for ${r.recipient_name} is waiting. Tap to see when it opens ⏳`;
    } else {
      const photos = (r.media_urls || []).filter((u) => !isVideo(u));
      const n = (r.media_urls || []).length;
      desc = [`For ${r.recipient_name}`, n ? `${n} ${n === 1 ? "photo/video" : "photos & videos"}` : "", "Tap to open ❤️😍🥹"].filter(Boolean).join(" · ");
      if (photos[0]) image = abs(photos[0]);
    }
  }

  const tags = [
    `<meta property="og:type" content="website" />`,
    `<meta property="og:site_name" content="Lovely Poison" />`,
    `<meta property="og:title" content="${esc(title)}" />`,
    `<meta property="og:description" content="${esc(desc)}" />`,
    `<meta property="og:image" content="${esc(image)}" />`,
    `<meta property="og:url" content="${esc(url)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(title)}" />`,
    `<meta name="twitter:description" content="${esc(desc)}" />`,
    `<meta name="twitter:image" content="${esc(image)}" />`,
    `<meta name="robots" content="noindex,nofollow" />`
  ].join("\n    ");
  return html
    .replace(/<title>.*?<\/title>/s, `<title>${esc(title)}</title>`)
    .replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${esc(desc)}" />`)
    .replace("</head>", `    ${tags}\n  </head>`);
}