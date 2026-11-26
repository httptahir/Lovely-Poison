import express from "express";
import compression from "compression";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import path from "node:path";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { config } from "./config.js";
import { loadUser } from "./middleware/auth.js";
import { generalLimit, originCheck } from "./middleware/security.js";
import { trafficCounter } from "./middleware/traffic.js";
import { UPLOAD_DIR } from "./lib/storage.js";
import { withShareMeta } from "./lib/seo.js";
import { router as auth } from "./routes/auth.js";
import { router as cards } from "./routes/cards.js";
import { router as admin } from "./routes/admin.js";
import { router as misc } from "./routes/misc.js";
import { router as payments, webhook as stripeWebhook } from "./routes/payments.js";

export const app = express();
app.disable("x-powered-by");
app.set("trust proxy", config.trustProxy);

app.use(helmet({
  referrerPolicy: { policy: "strict-origin-when-cross-origin" },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      upgradeInsecureRequests: config.isProd ? [] : null, // would break http://localhost and LAN testing
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:", "blob:", "https:"],
      mediaSrc: ["'self'", "blob:", "https:"],
      connectSrc: ["'self'"],
      frameSrc: ["https://www.youtube-nocookie.com", "https://www.youtube.com"],
      workerSrc: ["'self'", "blob:"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"]
    }
  }
}));
app.use(compression({ threshold: 1024 })); // gzip JS/CSS/JSON: ~3× smaller downloads on mobile data

// Uploaded files: static, locked down, embeddable by a separately-hosted frontend.
app.use("/uploads", (_req, res, next) => {
  res.set("Cross-Origin-Resource-Policy", "cross-origin");
  res.set("Content-Security-Policy", "default-src 'none'; sandbox");
  res.set("X-Content-Type-Options", "nosniff");
  res.set("Cache-Control", "public, max-age=31536000, immutable");
  next();
}, express.static(UPLOAD_DIR, { index: false, dotfiles: "deny" }));

app.use(cors({ origin: config.allowedOrigins, credentials: true }));
app.post("/api/payments/webhook", express.raw({ type: "*/*", limit: "64kb" }), stripeWebhook);
app.use(express.json({ limit: "32kb" }));
app.use(cookieParser());

app.use("/api", trafficCounter, generalLimit, originCheck, loadUser);
app.use(["/api/auth", "/api/admin", "/api/payments"], (_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
app.use("/api/auth", auth);
app.use("/api/cards", cards);
app.use("/api/admin", admin);
app.use("/api/payments", payments);
app.use("/api", misc);
app.use("/api", (_req, res) => res.status(404).json({ error: "API route not found." }));

// Production: serve the built website from the same server (one deployable).
const here = path.dirname(fileURLToPath(import.meta.url));
const webDist = path.resolve(here, "../../web/dist");
if (existsSync(webDist)) {
  app.use("/assets", express.static(path.join(webDist, "assets"), { index: false, maxAge: "1y", immutable: true }));
  app.use(express.static(webDist, { index: false, maxAge: "1h", setHeaders: (res, f) => { if (f.endsWith("sw.js")) res.setHeader("Cache-Control", "no-cache"); } }));
  // Shared card links get a rich preview (title + photo) when pasted in WhatsApp, Messenger, Telegram, SMS…
  const indexHtml = () => readFileSync(path.join(webDist, "index.html"), "utf8");
  app.get(["/c/:slug", "/s/:alias"], async (req, res, next) => {
    try {
      const html = await withShareMeta(indexHtml(), { slug: req.params.slug, alias: req.params.alias });
      res.set("Cache-Control", "no-cache").type("html").send(html);
    } catch { next(); }
  });
  app.get("*", (_req, res) => {
    res.set("Cache-Control", "no-cache");
    res.sendFile(path.join(webDist, "index.html"));
  });
}

app.use((err, _req, res, _next) => {
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON." });
  if (err.type === "entity.too.large") return res.status(413).json({ error: "Request is too large." });
  console.error(err);
  res.status(500).json({ error: "Server error." });
});