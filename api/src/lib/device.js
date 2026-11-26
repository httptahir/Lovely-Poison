import { createHash } from "node:crypto";

/** "Chrome on Windows" style label from a User-Agent (no external library). */
export function deviceLabel(ua = "") {
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox"
    : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad|iOS/.test(ua) ? "iOS"
    : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "Unknown OS";
  return `${browser} on ${os}`;
}

export const deviceHash = (ua = "") => createHash("sha256").update(deviceLabel(ua)).digest("hex").slice(0, 16);
export const clientIp = (req) => String(req.ip || req.socket?.remoteAddress || "").replace(/^::ffff:/, "").slice(0, 64);
export const countryOf = (req) => String(req.get("cf-ipcountry") || req.get("x-vercel-ip-country") || "").slice(0, 8);
