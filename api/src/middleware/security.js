import rateLimit from "express-rate-limit";
import { config } from "../config.js";

// Automated tests hammer the API from one IP, so they get a much higher ceiling (never in real use).
const SCALE = process.env.NODE_ENV === "test" ? 100 : 1;

// Every limit can be changed in api\.env without touching code:  RL_<NAME>_LIMIT=60  RL_<NAME>_WINDOW_MIN=15   (e.g. RL_AUTH_LIMIT)
const limiter = (name, windowMin, limit, error) =>
  rateLimit({
    windowMs: (Number(process.env[`RL_${name}_WINDOW_MIN`]) || windowMin) * 60 * 1000,
    limit: (Number(process.env[`RL_${name}_LIMIT`]) || limit) * SCALE,
    standardHeaders: "draft-7",
    legacyHeaders: false,
    message: { error }
  });

export const generalLimit = limiter("GENERAL", 15, 600, "Too many requests. Try again later.");
export const authLimit    = limiter("AUTH", 15, 20,  "Too many attempts. Try again in a few minutes.");
export const resetLimit   = limiter("RESET", 60, 5,   "Too many reset requests. Try again later.");
export const guestLimit   = limiter("GUEST", 60 * 24, 8, "Too many guest sessions from this network today. Please create an account.");
export const createLimit  = limiter("CREATE", 15, 40,  "Card limit reached. Try again later.");
export const uploadLimit  = limiter("UPLOAD", 15, 40,  "Upload limit reached. Try again later.");
export const aiLimit      = limiter("AI", 15, 30,  "AI wish limit reached. Try again later.");
export const unlockLimit  = limiter("UNLOCK", 15, 20,  "Too many unlock attempts. Try again later.");
export const shareLimit   = limiter("SHARE", 60, 30, "You are sending too many cards. Try again later.");
export const reactLimit   = limiter("REACT", 10, 20, "Too many reactions — slow down.");
export const reportLimit  = limiter("REPORT", 60, 10,  "Too many reports. Try again later.");

/** CSRF defence in depth: browsers send Origin on cross-site POSTs; reject unknown origins. */
export function originCheck(req, res, next) {
  if (["GET", "HEAD", "OPTIONS"].includes(req.method)) return next();
  const origin = req.get("origin");
  if (!origin) return next(); // non-browser clients (curl, tests)
  const host = req.get("host");
  let ok = false;
  try {
    ok = new URL(origin).host === host || config.allowedOrigins.includes(origin);
  } catch { /* invalid origin header */ }
  if (!ok) return res.status(403).json({ error: "Cross-site request blocked." });
  next();
}
export const otpIpLimit   = limiter("OTP_IP", 60, 15, "Too many code requests from this network. Try again in an hour.");
export const otpVerifyLimit = limiter("OTP_VERIFY", 15, 30, "Too many attempts. Try again in a few minutes.");