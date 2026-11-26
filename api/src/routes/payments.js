import { Router } from "express";
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { query } from "../db.js";
import { config } from "../config.js";
import { requireAuth } from "../middleware/auth.js";
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
import { cache } from "../lib/cache.js";

export const router = Router();
const KEY = /^[a-z0-9-]{2,40}$/;

export async function hasPurchased(userId, templateKey) {
  const { rows } = await query("select 1 from public.purchases where user_id = $1 and template_key = $2", [userId, templateKey]);
  return rows.length > 0;
}

async function grant(userId, templateKey, cents, ref) {
  await query(
    `insert into public.purchases (user_id, template_key, amount_cents, provider, provider_ref)
     values ($1, $2, $3, $4, $5) on conflict do nothing`,
    [userId, templateKey, cents, ref.startsWith("mock_") ? "mock" : "stripe", ref]
  );
}

router.get("/mine", requireAuth, wrap(async (req, res) => {
  const { rows } = await query("select template_key from public.purchases where user_id = $1", [req.user.id]);
  res.json({ unlocked: rows.map((r) => r.template_key), priceCents: config.stripe.priceCents, enabled: Boolean(config.stripe.secret || config.stripe.devMock) });
}));

router.post("/checkout", requireAuth, wrap(async (req, res) => {
  return res.status(404).json({ error: "Everything is free — nothing to buy." }); // payments are switched off
  // eslint-disable-next-line no-unreachable
  if (req.user.role === "guest") return res.status(403).json({ error: "Create a free account first, so your purchase is saved.", needAccount: true });
  const parsed = z.object({ templateKey: z.string().regex(KEY) }).strict().safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Unknown template." });
  const { templateKey } = parsed.data;
  const t = (await query("select name, is_premium from public.templates where key = $1 and is_active", [templateKey])).rows[0];
  if (!t) return res.status(404).json({ error: "Unknown template." });
  if (!t.is_premium) return res.status(400).json({ error: "This template is free." });
  if (await hasPurchased(req.user.id, templateKey)) return res.json({ url: `${config.publicUrl}/studio`, already: true });

  if (config.stripe.devMock) {
    await grant(req.user.id, templateKey, config.stripe.priceCents, `mock_${req.user.id}_${templateKey}`);
    return res.json({ url: `${config.publicUrl}/studio?paid=1`, mock: true });
  }
  if (!config.stripe.secret) return res.status(503).json({ error: "Payments aren't enabled on this site yet." });

  const form = new URLSearchParams({
    mode: "payment",
    success_url: `${config.publicUrl}/studio?paid=1`,
    cancel_url: `${config.publicUrl}/studio?paid=0`,
    client_reference_id: req.user.id,
    "metadata[user_id]": req.user.id,
    "metadata[template_key]": templateKey,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(config.stripe.priceCents),
    "line_items[0][price_data][product_data][name]": `Premium template: ${t.name}`
  });
  const r = await fetch("https://api.stripe.com/v1/checkout/sessions", {
    method: "POST",
    headers: { Authorization: `Bearer ${config.stripe.secret}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: form
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.url) {
    console.error("Stripe checkout failed:", data?.error?.message || r.status);
    return res.status(502).json({ error: "Could not start the payment. Try again." });
  }
  res.json({ url: data.url });
}));

/** Verifies Stripe's signature header: t=timestamp,v1=hmac_sha256(secret, `${t}.${rawBody}`). */
export function verifyStripeSignature(raw, header, secret, now = Date.now()) {
  if (!secret || !header) return false;
  const parts = Object.fromEntries(String(header).split(",").map((p) => p.split("=")));
  const t = Number(parts.t);
  if (!t || Math.abs(now / 1000 - t) > 300) return false;
  const expected = createHmac("sha256", secret).update(`${parts.t}.`).update(raw).digest("hex");
  const got = String(parts.v1 || "");
  return got.length === expected.length && timingSafeEqual(Buffer.from(got), Buffer.from(expected));
}

export const webhook = wrap(async (req, res) => {
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from("");
  if (!verifyStripeSignature(raw, req.get("stripe-signature"), config.stripe.webhookSecret)) {
    return res.status(400).json({ error: "Bad signature." });
  }
  let event;
  try { event = JSON.parse(raw.toString("utf8")); } catch { return res.status(400).json({ error: "Bad payload." }); }
  if (event.type === "checkout.session.completed") {
    const s = event.data?.object || {};
    const userId = s.metadata?.user_id, key = s.metadata?.template_key;
    if (s.payment_status === "paid" && /^[0-9a-f-]{36}$/i.test(userId || "") && KEY.test(key || "")) {
      await grant(userId, key, Number(s.amount_total || config.stripe.priceCents), String(s.id).slice(0, 120));
      cache.del("templates");
    }
  }
  res.json({ received: true });
});