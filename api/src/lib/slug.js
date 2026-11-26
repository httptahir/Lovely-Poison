import { randomBytes } from "node:crypto";

// 9 cryptographically-secure random bytes → exactly 12 URL-safe characters.
export const newSlug = () => randomBytes(9).toString("base64url");
export const SLUG_RE = /^[A-Za-z0-9_-]{12}$/;
