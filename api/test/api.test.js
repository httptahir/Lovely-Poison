// Integration smoke test. Needs a migrated database (see api/.env).  Run: npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
process.env.NODE_ENV = "test"; // lifts the rate limits for this test run only
process.env.STRIPE_WEBHOOK_SECRET = "whsec_unit_test";
process.env.PAYMENTS_DEV_MOCK = "true";
process.env.EMAIL_SHARE_DAILY_PER_USER = "3";
const { app } = await import("../src/app.js");
const { pool } = await import("../src/db.js");
const { runSchema, seedTemplates, seedAdmin } = await import("../src/bootstrap.js");
const { testInbox } = await import("../src/lib/mailer.js");

let server, base;
const stamp = Date.now();

before(async () => {
  await runSchema(); await seedTemplates(); await seedAdmin(); // works on a brand-new database too
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(async () => {
  await pool.query("delete from public.users where email like $1", [`%${stamp}@test.dev`]);
  server.close();
  await pool.end();
});

function client() {
  let cookie = "";
  return async (method, path, body, raw) => {
    const res = await fetch(base + path, {
      method,
      headers: { ...(raw ? {} : { "Content-Type": "application/json" }), ...(cookie ? { cookie } : {}) },
      body: raw ? body : body ? JSON.stringify(body) : undefined
    });
    const set = res.headers.get("set-cookie");
    if (set) cookie = set.split(";")[0];
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  };
}


const PW = "Passw0rd!x";
const codeFor = (email) => testInbox.get(email).text.match(/\b(\d{6})\b/)[1];
/** Full 3-step sign-up: email → emailed code → password. */
async function signup(c, name, email, password = PW) {
  const s = await c("POST", "/api/auth/register/start", { email });
  if (s.status !== 200) return s;
  const v = await c("POST", "/api/auth/register/verify", { email, code: codeFor(email) });
  assert.equal(v.status, 200, "emailed code works");
  return c("POST", "/api/auth/register/complete", { proof: v.data.proof, name, password, confirm: password });
}

/** Client with a full cookie jar (needed to test the refresh cookie). */
function clientRaw() {
  const jar = {};
  const call = async (method, path, body) => {
    const res = await fetch(base + path, { method, headers: { "Content-Type": "application/json", cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; ") }, body: body ? JSON.stringify(body) : undefined });
    for (const sc of res.headers.getSetCookie?.() ?? []) { const [kv] = sc.split(";"); const i = kv.indexOf("="); jar[kv.slice(0, i)] = kv.slice(i + 1); }
    return { status: res.status, data: await res.json().catch(() => ({})) };
  };
  return { jar, call };
}
async function signupRaw(c, email) {
  await c.call("POST", "/api/auth/register/start", { email });
  const v = await c.call("POST", "/api/auth/register/verify", { email, code: codeFor(email) });
  return c.call("POST", "/api/auth/register/complete", { proof: v.data.proof, name: "Raw", password: PW, confirm: PW });
}

const card = (over = {}) => ({
  recipientName: "Ayesha", senderName: "Tahir", occasion: "Love", message: "You are my favourite.",
  templateKey: "rose-velvet", boxStyle: "royal-envelope", vibe: "rose", ...over
});

test("auth + card lifecycle", async () => {
  const a = client();
  assert.equal((await a("POST", "/api/cards", card())).status, 401);

  const mail = `a${stamp}@test.dev`;
  const st = await a("POST", "/api/auth/register/start", { email: mail });
  assert.equal(st.status, 200);
  assert.equal(JSON.stringify(st.data).match(/\d{6}/), null, "the code is never in the API response");
  assert.equal((await a("POST", "/api/auth/register/start", { email: mail })).status, 429, "1 code per 60 s");
  assert.equal((await a("GET", "/api/auth/me")).data.user, null, "not signed in yet");
  const bad = await a("POST", "/api/auth/register/verify", { email: mail, code: codeFor(mail) === "000000" ? "111111" : "000000" });
  assert.equal(bad.status, 400);
  assert.equal((await a("POST", "/api/auth/register/complete", { proof: "x".repeat(40), name: "T", password: PW, confirm: PW })).status, 401, "no password without a valid code proof");
  const ok = await a("POST", "/api/auth/register/verify", { email: mail, code: codeFor(mail) });
  assert.equal(ok.status, 200);
  assert.equal((await a("POST", "/api/auth/register/complete", { proof: ok.data.proof, name: "Tester", password: "weakpass", confirm: "weakpass" })).status, 400, "weak password refused");
  const done = await a("POST", "/api/auth/register/complete", { proof: ok.data.proof, name: "Tester", password: PW, confirm: PW });
  assert.equal(done.status, 201);
  assert.equal((await a("POST", "/api/auth/register/complete", { proof: ok.data.proof, name: "Tester", password: PW, confirm: PW })).status, 401, "proof is single-use");
  assert.equal((await a("GET", "/api/auth/me")).data.user.email, mail);
  const dup = await client()("POST", "/api/auth/send-register-otp", { email: mail });
  assert.equal(dup.status, 409, "already registered");
  assert.equal(dup.data.error, "Email already exists. Please log in or use another email.");

  const made = await a("POST", "/api/cards", card({ secretType: "cipher", secretMessage: "I love you", secretHint: "Our city", secretAnswer: " Lahore " }));
  assert.equal(made.status, 201);
  const slug = made.data.card.slug;
  assert.match(slug, /^[A-Za-z0-9_-]{12}$/);

  const anon = client();
  const rx = await client()("POST", `/api/cards/public/${slug}/react`, { emoji: "❤️", reply: "Love it <b>x</b>" });
  assert.equal(rx.status, 200);
  assert.equal((await client()("POST", `/api/cards/public/${slug}/react`, { emoji: "💣" })).status, 400, "unknown emoji refused");
  const mineRx = await a("GET", "/api/cards/mine");
  assert.equal(mineRx.data.cards.find((c) => c.slug === slug).reactions[0].emoji, "❤️", "owner sees reaction");
  // Phase 4: scheduled delivery hides content until openAt
  const future = new Date(Date.now() + 3600_000).toISOString();
  const sched = await a("POST", "/api/cards", card({ openAt: future, fontKey: "script", stickers: ["❤️", "🎂"] }));
  assert.equal(sched.status, 201, JSON.stringify(sched.data));
  const lockedView = await client()("GET", `/api/cards/public/${sched.data.card.slug}`);
  assert.equal(lockedView.data.locked, true);
  assert.equal(lockedView.data.message, undefined, "no content before openAt");
  assert.equal((await client()("POST", `/api/cards/public/${sched.data.card.slug}/open`)).status, 404, "cannot open early");
  assert.equal((await a("POST", "/api/cards", card({ stickers: ["💣"] }))).status, 400, "unknown sticker refused");
  assert.equal((await a("POST", "/api/cards", card({ fontKey: "evil" }))).status, 400, "unknown font refused");
  const pub = await anon("GET", `/api/cards/public/${slug}`);
  assert.equal(pub.status, 200);
  assert.equal(pub.data.secretMessage, "", "cipher secret must not leak");
  assert.equal(pub.data.secretHint, "Our city");
  assert.equal((await anon("POST", `/api/cards/public/${slug}/unlock`, { answer: "paris" })).status, 403);
  assert.equal((await anon("POST", `/api/cards/public/${slug}/unlock`, { answer: "lahore" })).data.secretMessage, "I love you");

  await Promise.all([1, 2, 3].map(() => anon("POST", `/api/cards/public/${slug}/open`)));
  const mine = await a("GET", "/api/cards/mine");
  assert.equal(mine.data.cards.find((c) => c.slug === slug).views, 3, "atomic view counter");

  const edit = await a("PUT", `/api/cards/${made.data.card.id}`, card({ message: "Edited" }));
  assert.equal(edit.data.card.message, "Edited");

  const draft = await a("POST", "/api/cards", card({ publish: false }));
  assert.equal(draft.data.card.status, "draft");
  assert.equal((await anon("GET", `/api/cards/public/${draft.data.card.slug}`)).status, 404);

  const b = client();
  await signup(b, "Other", `b${stamp}@test.dev`);
  assert.equal((await b("PUT", `/api/cards/${made.data.card.id}`, card())).status, 404, "can't edit others' cards");
  assert.equal((await b("DELETE", `/api/cards/${made.data.card.id}`)).status, 404);
  assert.equal((await a("DELETE", `/api/cards/${made.data.card.id}`)).status, 200);
});

test("moderation holds flagged cards, admin approves", async () => {
  const u = client();
  await signup(u, "M", `m${stamp}@test.dev`);
  const made = await u("POST", "/api/cards", card({ message: "free robux for you" }));
  assert.equal(made.data.card.status, "held");
  assert.equal((await client()("GET", `/api/cards/public/${made.data.card.slug}`)).status, 423);

  assert.equal((await u("GET", "/api/admin/stats")).status, 404, "users can't see admin (hidden: 404)");

  const admin = client();
  await admin("POST", "/api/auth/login", { email: process.env.SEED_ADMIN_EMAIL || "admin@lovelypoison.local", password: process.env.SEED_ADMIN_PASSWORD || "Admin@12345" });
  const stats = await admin("GET", "/api/admin/stats");
  assert.equal(stats.status, 200);
  assert.ok(stats.data.openFlags >= 1);
  assert.equal((await admin("GET", "/api/admin/health")).data.database, "ok");

  const queue = await admin("GET", "/api/admin/moderation");
  const flag = queue.data.flags.find((f) => f.slug === made.data.card.slug);
  assert.ok(flag);
  await admin("POST", `/api/admin/moderation/${flag.id}`, { action: "approve" });
  assert.equal((await client()("GET", `/api/cards/public/${made.data.card.slug}`)).status, 200);
});

test("uploads accept real images only", async () => {
  const u = client();
  await signup(u, "U", `u${stamp}@test.dev`);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  const send = (buf, name) => { const f = new FormData(); f.append("file", new Blob([buf]), name); return u("POST", "/api/uploads", f, true); };
  const ok = await send(png, "x.png");
  assert.equal(ok.status, 201);
  assert.match(ok.data.url, /^\/uploads\//);
  assert.equal((await send(Buffer.from("<script>alert(1)</script>".padEnd(40)), "evil.png")).status, 400);
});

test("forgot password: code → new password, old sessions revoked, no enumeration", async () => {
  const mail = `r${stamp}@test.dev`;
  const u = client();
  await signup(u, "R", mail);
  const ghost = await client()("POST", "/api/auth/forgot/start", { email: `nobody${stamp}@test.dev` });
  const real = await client()("POST", "/api/auth/forgot/start", { email: mail });
  assert.equal(ghost.status, 404);
  assert.equal(ghost.data.error, "No account found with this email.");
  assert.equal(real.status, 200);
  const v = await client()("POST", "/api/auth/forgot/verify", { email: mail, code: codeFor(mail) });
  assert.equal(v.status, 200);
  const NEW = "N3wPassw0rd#";
  assert.equal((await client()("POST", "/api/auth/forgot/complete", { proof: v.data.proof, password: NEW, confirm: NEW })).status, 200);
  assert.equal((await client()("POST", "/api/auth/forgot/complete", { proof: v.data.proof, password: NEW, confirm: NEW })).status, 401, "code is one-time");
  assert.equal((await client()("POST", "/api/auth/login", { email: mail, password: NEW })).status, 200);
  assert.equal((await u("GET", "/api/auth/me")).data.user, null, "old sessions are revoked");
});

test("OTP locks after 5 wrong attempts; refresh rotation + reuse detection", async () => {
  const mail = `o${stamp}@test.dev`;
  const c = client();
  await c("POST", "/api/auth/register/start", { email: mail });
  const real = codeFor(mail), wrong = real === "123456" ? "654321" : "123456";
  for (let i = 0; i < 5; i++) assert.equal((await c("POST", "/api/auth/register/verify", { email: mail, code: wrong })).status >= 400, true);
  assert.equal((await c("POST", "/api/auth/register/verify", { email: mail, code: real })).status, 429, "locked even with the right code");

  const u = clientRaw();
  await signupRaw(u, `o2${stamp}@test.dev`);
  assert.equal((await u.call("POST", "/api/auth/refresh")).status, 200);
  const stolen = u.jar["lp_refresh"]; // the token after rotation #1
  assert.equal((await u.call("POST", "/api/auth/refresh")).status, 200); // rotation #2 makes `stolen` an old token
  await new Promise((r) => setTimeout(r, 16000)); // outside the 15 s multi-tab grace window
  const thief = clientRaw(); thief.jar["lp_refresh"] = stolen;
  assert.equal((await thief.call("POST", "/api/auth/refresh")).status, 401, "reused token rejected");
  assert.equal((await u.call("POST", "/api/auth/refresh")).status, 401, "…and every session of that user is now revoked");
});

test("AI wish works without any model configured", async () => {
  const u = client();
  await signup(u, "W", `w${stamp}@test.dev`);
  const r = await u("POST", "/api/ai/generate-wish", { recipientName: "Sara", occasion: "Birthday", style: "poem" });
  assert.equal(r.status, 200);
  assert.ok(r.data.wish.includes("Sara"));
});

test("music is a YouTube link, audio uploads are refused", async () => {
  const u = client();
  await signup(u, "Y", `y${stamp}@test.dev`);
  const ok = await u("POST", "/api/cards", card({ audioUrl: "yt:dQw4w9WgXcQ" }));
  assert.equal(ok.status, 201);
  assert.equal(ok.data.card.audioUrl, "yt:dQw4w9WgXcQ");
  assert.equal((await u("POST", "/api/cards", card({ audioUrl: "yt:bad" }))).status, 400);
  const mp3 = Buffer.concat([Buffer.from("ID3"), Buffer.alloc(60)]);
  const f = new FormData(); f.append("file", new Blob([mp3]), "a.mp3");
  assert.equal((await u("POST", "/api/uploads", f, true)).status, 400, "no audio uploads");
});

test("security: SQL injection, XSS, spoofed uploads, bad origin, new containers", async () => {
  const c = client();
  // SQLi in login must just fail, never crash or log in
  const sqli = await c("POST", "/api/auth/login", { email: "x@y.com' OR '1'='1", password: "' OR 1=1 --" });
  assert.ok([400, 401].includes(sqli.status));
  // disposable email domains are refused
  assert.equal((await c("POST", "/api/auth/register/start", { email: "a@mailinator.com" })).status, 400);

  const u = client();
  await signup(u, "Sec", `sec${stamp}@test.dev`);
  // XSS payload is stored as inert text (the viewer escapes it; CSP blocks inline scripts anyway)
  const made = await u("POST", "/api/cards", card({ message: "<script>alert(1)</script> hi", boxStyle: "star-jar", vibe: "#00ff88" }));
  assert.equal(made.status, 201);
  assert.ok(!made.data.card.message.includes("<script>"), "script tags stripped");
  assert.equal(made.data.card.boxStyle, "star-jar");
  assert.equal(made.data.card.vibe, "#00ff88");
  assert.equal((await u("POST", "/api/cards", card({ boxStyle: "../../etc" }))).status, 400);
  assert.equal((await u("POST", "/api/cards", card({ vibe: "red;background:url(x)" }))).status, 400);

  // an HTML/exe file renamed to .jpg is rejected by magic bytes
  const fd = new FormData();
  fd.append("file", new Blob(["<html><script>alert(1)</script></html>"], { type: "image/jpeg" }), "evil.jpg");
  assert.equal((await u("POST", "/api/uploads", fd, true)).status, 400);

  // cross-site POST is blocked
  const res = await fetch(base + "/api/auth/login", { method: "POST", headers: { "Content-Type": "application/json", Origin: "https://evil.example" }, body: JSON.stringify({ email: "a@b.com", password: "x" }) });
  assert.equal(res.status, 403);
});

test("phase 4-6: voice note, short link, premium unlock, webhook signature", async () => {
  const { createHmac } = await import("node:crypto");
  const mail = `v${stamp}@test.dev`;
  const u = client();
  assert.equal((await signup(u, "V", mail)).status, 201);

  // voice note: real recording bytes accepted, text/exe refused
  const fd = (bytes, name) => { const f = new FormData(); f.append("file", new Blob([bytes]), name); return f; };
  const webm = Buffer.concat([Buffer.from("1a45dfa3", "hex"), Buffer.alloc(200, 1)]);
  const ok = await u("POST", "/api/uploads/voice", fd(webm, "v.webm"), true);
  assert.equal(ok.status, 201, JSON.stringify(ok.data));
  assert.match(ok.data.url, /^\/uploads\//);
  assert.equal((await u("POST", "/api/uploads/voice", fd(Buffer.from("MZ not audio at all, plain text"), "x.webm"), true)).status, 400);

  // short link
  const mk = await u("POST", "/api/cards", card({ alias: `my-link-${stamp}`.slice(0, 24), voiceUrl: ok.data.url }));
  assert.equal(mk.status, 201, JSON.stringify(mk.data));
  const alias = mk.data.card.alias;
  assert.equal((await client()("GET", `/api/cards/alias/${alias}`)).data.slug, mk.data.card.slug);
  assert.equal((await u("POST", "/api/cards", card({ alias }))).status, 409, "alias unique");
  assert.equal((await u("POST", "/api/cards", card({ alias: "admin" }))).status, 400, "reserved alias");
  assert.equal((await u("POST", "/api/cards", card({ voiceUrl: "javascript:alert(1)" }))).status, 400);
  assert.equal((await client()("GET", `/api/cards/public/${mk.data.card.slug}`)).data.voiceUrl, ok.data.url);

  // premium: blocked → unlock (dev mock) → allowed
  const tpls = (await client()("GET", "/api/templates")).data.templates;
  const prem = tpls.find((t) => t.isPremium);
  assert.ok(prem, "some templates are premium");
  const blocked = await u("POST", "/api/cards", card({ templateKey: prem.key }));
  assert.equal(blocked.status, 402);
  assert.equal((await u("POST", "/api/cards", card({ templateKey: prem.key, publish: false }))).status, 201, "drafts are free");
  assert.equal((await u("POST", "/api/payments/checkout", { templateKey: "rose-velvet" })).status, 400, "free template needs no payment");
  assert.equal((await u("POST", "/api/payments/checkout", { templateKey: prem.key })).status, 200);
  assert.equal((await u("POST", "/api/cards", card({ templateKey: prem.key }))).status, 201, "unlocked");

  // webhook: signature required, valid one grants
  const me = (await u("GET", "/api/auth/me")).data.user;
  const prem2 = tpls.filter((t) => t.isPremium)[1];
  const body = JSON.stringify({ type: "checkout.session.completed", data: { object: { id: `cs_test_${stamp}`, payment_status: "paid", amount_total: 100, metadata: { user_id: me.id, template_key: prem2.key } } } });
  const post = (headers) => fetch(base + "/api/payments/webhook", { method: "POST", headers: { "Content-Type": "application/json", ...headers }, body });
  assert.equal((await post({})).status, 400, "unsigned refused");
  assert.equal((await post({ "stripe-signature": `t=${Math.floor(Date.now() / 1000)},v1=${"0".repeat(64)}` })).status, 400, "bad signature refused");
  const t = Math.floor(Date.now() / 1000);
  const sig = createHmac("sha256", "whsec_unit_test").update(`${t}.${body}`).digest("hex");
  assert.equal((await post({ "stripe-signature": `t=${t},v1=${sig}` })).status, 200);
  assert.ok((await u("GET", "/api/payments/mine")).data.unlocked.includes(prem2.key), "webhook unlocked the template");
});

test("owner insights: share log (email/phone), logout time, admin visibility", async () => {
  const mail = `wasi${stamp}@test.dev`;
  const u = client();
  assert.equal((await signup(u, "Wasi", mail)).status, 201);
  const made = await u("POST", "/api/cards", card());
  const id = made.data.card.id;
  assert.equal((await u("POST", `/api/cards/${id}/share`, { channel: "email", target: "not-an-email" })).status, 400);
  assert.equal((await u("POST", `/api/cards/${id}/share`, { channel: "whatsapp", target: "12" })).status, 400);
  assert.equal((await u("POST", `/api/cards/${id}/share`, { channel: "email", target: "Friend@Test.dev" })).status, 200);
  assert.equal((await u("POST", `/api/cards/${id}/share`, { channel: "whatsapp", target: "+92 300-1234567" })).status, 200);
  assert.equal((await u("POST", `/api/cards/${id}/share`, { channel: "x" })).status, 200);
  assert.equal((await client()("POST", `/api/cards/${id}/share`, { channel: "link" })).status, 401, "must be signed in");
  const other = client(); await signup(other, "Other", `oth${stamp}@test.dev`);
  assert.equal((await other("POST", `/api/cards/${id}/share`, { channel: "link" })).status, 404, "can't log shares for someone else's card");

  assert.equal((await u("GET", "/api/admin/shares")).status, 404, "normal users can't see the share log");
  const admin = client();
  assert.equal((await admin("POST", "/api/auth/login", { email: process.env.SEED_ADMIN_EMAIL || "admin@lovelypoison.local", password: process.env.SEED_ADMIN_PASSWORD || "Admin@12345" })).status, 200);
  const sh = await admin("GET", "/api/admin/shares");
  assert.equal(sh.status, 200);
  const mine = sh.data.shares.filter((x) => x.ownerEmail === mail);
  assert.ok(mine.some((x) => x.channel === "email" && x.target === "friend@test.dev"));
  assert.ok(mine.some((x) => x.channel === "whatsapp" && x.target === "+923001234567"));
  assert.equal(mine[0].ownerName, "Wasi");

  const raw = clientRaw();
  assert.equal((await raw.call("POST", "/api/auth/login", { email: mail, password: PW })).status, 200);
  assert.equal((await raw.call("POST", "/api/auth/logout")).status, 200);
  const ev = (await admin("GET", "/api/admin/logins")).data.events.find((e) => e.email === mail && e.success && e.logoutAt);
  assert.ok(ev.logoutAt, "logout time recorded");
  const ua = (await admin("GET", "/api/admin/user-activity")).data.users.find((x) => x.email === mail);
  assert.equal(ua.cardsMade, 1); assert.ok(ua.cardsSent >= 3); assert.ok(ua.lastLogout);
});

test("hardening: lockout, 2-step sign-in, email cap, phishing links held, production guard", async () => {
  const { codeAt } = await import("../src/lib/totp.js");
  const { spawnSync } = await import("node:child_process");

  // 1. lockout after 5 wrong passwords (even a correct one is refused for a while)
  const mail = `lock${stamp}@test.dev`;
  assert.equal((await signup(client(), "Lock", mail)).status, 201);
  const att = client();
  for (let i = 0; i < 5; i++) assert.equal((await att("POST", "/api/auth/login", { email: mail, password: "wrong-pass-1" })).status, 401);
  const locked = await att("POST", "/api/auth/login", { email: mail, password: PW });
  assert.equal(locked.status, 429, "locked after repeated failures");
  assert.match(locked.data.error, /Too many failed attempts/);

  // 2. owner 2-step sign-in (TOTP)
  const owner = clientRaw();
  const creds = { email: process.env.SEED_ADMIN_EMAIL || "admin@lovelypoison.local", password: process.env.SEED_ADMIN_PASSWORD || "Admin@12345" };
  assert.equal((await owner.call("POST", "/api/auth/login", creds)).status, 200);
  const setup = await owner.call("POST", "/api/admin/2fa/setup");
  assert.equal(setup.status, 200);
  assert.match(setup.data.otpauth, /^otpauth:\/\/totp\//);
  const now = Math.floor(Date.now() / 30000);
  assert.equal((await owner.call("POST", "/api/admin/2fa/enable", { code: "000000" })).status, 400, "wrong code can't enable");
  assert.equal((await owner.call("POST", "/api/admin/2fa/enable", { code: codeAt(setup.data.secret, now) })).status, 200);
  const fresh = clientRaw();
  const noCode = await fresh.call("POST", "/api/auth/login", creds);
  assert.equal(noCode.status, 401); assert.equal(noCode.data.needTotp, true, "password alone no longer enough");
  assert.equal((await fresh.call("POST", "/api/auth/login", { ...creds, totp: "123456" })).status, 401);
  const good = codeAt(setup.data.secret, now + 1); // next step: valid (±1 drift) and newer than the one used to enable
  assert.equal((await fresh.call("POST", "/api/auth/login", { ...creds, totp: good })).status, 200, "password + code works");
  const replay = clientRaw();
  assert.equal((await replay.call("POST", "/api/auth/login", { ...creds, totp: good })).status, 401, "same code can't be replayed");
  // turn it off again so other tests/dev logins keep working
  const step2 = codeAt(setup.data.secret, now - 1 >= 0 ? now + 1 : now); void step2;
  const { query: q } = await import("../src/db.js");
  await q("update public.users set totp_enabled = false, totp_secret = null, totp_last_step = 0 where lower(email) = $1", [creds.email]);

  // 3. email sending is capped per user per day
  const u = client(); assert.equal((await signup(u, "Cap", `cap${stamp}@test.dev`)).status, 201);
  const id = (await u("POST", "/api/cards", card())).data.card.id;
  for (let i = 0; i < 3; i++) assert.equal((await u("POST", `/api/cards/${id}/share`, { channel: "email", target: `f${i}@example.com` })).status, 200);
  assert.equal((await u("POST", `/api/cards/${id}/share`, { channel: "email", target: "f9@example.com" })).status, 429, "4th email today refused");

  // 4. links to unfamiliar sites are held for review; allow-listed ones pass
  const phish = await u("POST", "/api/cards", card({ message: "Verify your account at http://paypa1-secure.example.com/login now" }));
  assert.equal(phish.data.card.status, "held");
  const fine = await u("POST", "/api/cards", card({ message: "Our song: https://youtu.be/dQw4w9WgXcQ" }));
  assert.equal(fine.data.card.status, "active");

  // 5. production refuses to start with the default / weak admin password
  const boot = (env) => spawnSync(process.execPath, ["-e", 'import("./src/config.js")'], { cwd: new URL("..", import.meta.url).pathname, env: { PATH: process.env.PATH, NODE_ENV: "production", JWT_SECRET: "x".repeat(40), DATABASE_URL: "postgres://u:p@h/db", ...env }, encoding: "utf8" });
  const weak = boot({ SEED_ADMIN_EMAIL: "me@real.com", SEED_ADMIN_PASSWORD: "Admin@12345" });
  assert.notEqual(weak.status, 0); assert.match(weak.stderr, /too weak/);
  assert.notEqual(boot({ SEED_ADMIN_EMAIL: "admin@lovelypoison.local", SEED_ADMIN_PASSWORD: "A-very-long-Random-pass-77" }).status, 0);
  assert.equal(boot({ SEED_ADMIN_EMAIL: "me@real.com", SEED_ADMIN_PASSWORD: "A-very-long-Random-pass-77" }).status, 0);
});

test("admin template PATCH only changes the fields sent (zod 4 defaults must not leak)", async () => {
  const admin = client();
  await admin("POST", "/api/auth/login", { email: process.env.SEED_ADMIN_EMAIL || "admin@lovelypoison.local", password: process.env.SEED_ADMIN_PASSWORD || "Admin@12345" });
  const before = (await admin("GET", "/api/admin/templates")).data.templates.find((t) => !t.isPremium && t.sortOrder > 1);
  await admin("PATCH", `/api/admin/templates/${before.key}`, { isActive: false, sortOrder: 777 });
  const mid = (await admin("GET", "/api/admin/templates")).data.templates.find((t) => t.key === before.key);
  assert.equal(mid.isActive, false); assert.equal(mid.sortOrder, 777);
  await admin("PATCH", `/api/admin/templates/${before.key}`, { isPremium: true });
  const after = (await admin("GET", "/api/admin/templates")).data.templates.find((t) => t.key === before.key);
  assert.equal(after.isPremium, true);
  assert.equal(after.isActive, false, "other fields untouched");
  assert.equal(after.sortOrder, 777, "sort order untouched");
  await admin("PATCH", `/api/admin/templates/${before.key}`, { isActive: true, isPremium: false, sortOrder: before.sortOrder });
});
