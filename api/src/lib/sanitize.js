// Strip HTML tags / control characters. React escapes output too, but we also
// keep the database clean so other consumers (emails, exports) are safe.
export function cleanText(value, { multiline = false } = {}) {
  let s = String(value ?? "");
  s = s.replace(/<[^>]*>/g, "");                       // tags
  s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ""); // control chars
  if (!multiline) s = s.replace(/[\r\n\t]+/g, " ");
  return s.replace(/[  ]{3,}/g, "  ").trim();
}

// Only allow http(s) URLs.
export function cleanUrl(value) {
  const s = String(value ?? "").trim();
  if (!s) return "";
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" && u.protocol !== "http:") return "";
    return u.toString();
  } catch {
    return "";
  }
}
