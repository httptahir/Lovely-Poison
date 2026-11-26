import { useCallback, useEffect, useState } from "react";
import Layout from "../components/Layout.jsx";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import QRCode from "qrcode";

const n = (v) => Number(v ?? 0).toLocaleString();

function useLoad(path, deps = [], every = 0) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const load = useCallback(() => api(path).then((d) => { setData(d); setError(""); }).catch((e) => setError(e.message)), [path]);
  useEffect(() => {
    load();
    if (!every) return;
    const t = setInterval(load, every);
    return () => clearInterval(t);
  }, [load, every, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  return { data, error, reload: load, setData };
}

const dur = (sec = 0) => (sec >= 3600 ? `${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m` : sec >= 60 ? `${Math.floor(sec / 60)}m ${sec % 60}s` : `${sec}s`);

function Logins() {
  const { data, error } = useLoad("/admin/logins", [], 20000);
  const { data: ua } = useLoad("/admin/user-activity", [], 20000);
  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">Loading…</p>;
  return (
    <>
    {ua && (
      <>
        <div className="tiles six">
          {[["Total website visits", ua.totalVisits], ["Unique visitors", ua.uniqueVisitors], ["Online now", ua.onlineNow], ["Visits (24 h)", ua.visits24h], ["Registered users", ua.registered], ["API requests", ua.apiRequests]].map(([l, v]) => <div className="tile" key={l}><strong>{n(v)}</strong><span>{l}</span></div>)}
        </div>
        <h3 className="tbl-title">Users — registration, last login and total visits</h3>
        <div className="table-wrap panel"><table>
          <thead><tr><th>Email</th><th>Name</th><th>Registered</th><th>Last login</th><th>Last logout</th><th>Logins</th><th>Cards made / sent</th><th>Total visits</th><th>Time on site</th></tr></thead>
          <tbody>
            {ua.users.map((u) => (
              <tr key={u.id}><td>{u.email}</td><td>{u.name}</td><td className="small">{new Date(u.registeredAt).toLocaleString()}</td>
                <td className="small">{u.lastLogin ? new Date(u.lastLogin).toLocaleString() : "—"}{u.lastIp ? <><br /><code>{u.lastIp}</code></> : null}</td>
                <td className="small">{u.lastLogout ? new Date(u.lastLogout).toLocaleString() : "—"}</td>
                <td>{n(u.logins)}</td><td>{n(u.cardsMade)} / {n(u.cardsSent)}</td><td>{n(u.visits)}</td><td>{dur(u.seconds)}</td></tr>
            ))}
            {!ua.users.length && <tr><td colSpan={9} className="muted">No users yet.</td></tr>}
          </tbody>
        </table></div>
        <h3 className="tbl-title">Every sign-in attempt</h3>
      </>
    )}
    <div className="table-wrap panel"><table>
      <thead><tr><th>Login time</th><th>Logout time</th><th>Email</th><th>IP address</th><th>Device</th><th>Result</th></tr></thead>
      <tbody>
        {data.events.map((e) => (
          <tr key={e.id}>
            <td className="small">{new Date(e.at).toLocaleString()}</td><td className="small">{e.logoutAt ? new Date(e.logoutAt).toLocaleString() : "—"}</td><td>{e.email}</td><td><code>{e.ip || "—"}</code>{e.country ? ` · ${e.country}` : ""}</td><td className="small">{e.device || "—"}</td>
            <td>{e.success ? <span className="badge">signed in</span> : <span className="badge bad">failed</span>}{e.newDevice && <span className="badge"> new device</span>}</td>
          </tr>
        ))}
        {!data.events.length && <tr><td colSpan={6} className="muted">No sign-ins yet.</td></tr>}
      </tbody>
    </table></div>
    </>
  );
}

function Shares() {
  const { data, error } = useLoad("/admin/shares", [], 20000);
  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">Loading…</p>;
  return (
    <>
      <div className="tiles">
        {[["Cards sent (all)", data.total], ["To an email", data.emails], ["To a phone number", data.phones]].map(([l, v]) => <div className="tile" key={l}><strong>{n(v)}</strong><span>{l}</span></div>)}
      </div>
      <div className="table-wrap panel"><table>
        <thead><tr><th>When</th><th>Sent by (name · email)</th><th>Card (to → from)</th><th>Channel</th><th>Sent to</th></tr></thead>
        <tbody>
          {data.shares.map((s) => (
            <tr key={s.id}>
              <td className="small">{new Date(s.at).toLocaleString()}</td>
              <td><b>{s.ownerName}</b><br /><span className="small">{s.ownerEmail}</span></td>
              <td>For {s.recipient}<br /><span className="muted small">{s.occasion} · from {s.sender} · <a href={`/c/${s.slug}`} target="_blank" rel="noopener noreferrer">/c/{s.slug}</a></span></td>
              <td><span className="badge">{s.channel}</span></td>
              <td>{s.target ? <code>{s.target}</code> : <span className="muted">(link shared)</span>}</td>
            </tr>
          ))}
          {!data.shares.length && <tr><td colSpan={5} className="muted">No card has been sent yet.</td></tr>}
        </tbody>
      </table></div>
    </>
  );
}

function Security() {
  const { data, error, reload } = useLoad("/admin/2fa", []);
  const [setup, setSetup] = useState(null);
  const [qr, setQr] = useState("");
  const [code, setCode] = useState("");
  const [pw, setPw] = useState("");
  const [msg, setMsg] = useState(null);
  const run = async (fn) => { setMsg(null); try { await fn(); } catch (e) { setMsg({ ok: false, text: e.message }); } };
  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">Loading…</p>;
  return (
    <div className="panel sec-panel">
      <h3>2-step sign-in {data.enabled ? <span className="badge">ON</span> : <span className="badge bad">OFF</span>}</h3>
      <p className="muted">With this on, a stolen password alone can't open your admin panel. You also need the 6-digit code from an authenticator app (Google Authenticator, Microsoft Authenticator, Authy).</p>
      {!data.enabled && !setup && <button className="btn btn-primary" onClick={() => run(async () => { const d = await api("/admin/2fa/setup", { method: "POST" }); setSetup(d); setQr(await QRCode.toDataURL(d.otpauth, { width: 200, margin: 1 })); })}>Set up 2-step sign-in</button>}
      {!data.enabled && setup && (
        <div className="form">
          <p>1. Scan this QR code with your authenticator app (or type the key by hand).</p>
          {qr && <img src={qr} alt="Authenticator QR code" width="200" height="200" style={{ background: "#fff", padding: 8, borderRadius: 12 }} />}
          <p>Key: <code>{setup.secret}</code></p>
          <label>2. Enter the 6-digit code it shows<input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="6-digit code" /></label>
          <button className="btn btn-primary" onClick={() => run(async () => { await api("/admin/2fa/enable", { method: "POST", body: { code } }); setSetup(null); setCode(""); setMsg({ ok: true, text: "2-step sign-in is ON. Keep your phone safe — if you lose it, run  npm run reset-2fa -- your@email  on the server." }); reload(); })}>Turn it on</button>
        </div>
      )}
      {data.enabled && (
        <div className="form">
          <p className="muted">To turn it off, confirm your password and a current code.</p>
          <label>Password<input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} /></label>
          <label>Code<input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="6-digit code" /></label>
          <button className="btn btn-danger" onClick={() => run(async () => { await api("/admin/2fa/disable", { method: "POST", body: { code, password: pw } }); setCode(""); setPw(""); reload(); })}>Turn off</button>
        </div>
      )}
      {msg && <p className={msg.ok ? "notice ok" : "error"} role="status">{msg.text}</p>}
    </div>
  );
}

function Viewers() {
  const { data, error } = useLoad("/admin/viewers", [], 20000);
  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">Loading…</p>;
  return (
    <>
      <div className="tiles">
        {[["Card opens", data.total], ["Last 24 hours", data.last24h], ["Unique viewers", data.uniqueViewers]].map(([l, v]) => <div className="tile" key={l}><strong>{n(v)}</strong><span>{l}</span></div>)}
      </div>
      <div className="table-wrap panel"><table>
        <thead><tr><th>Opened</th><th>Card</th><th>Viewer IP</th><th>Device</th><th>Owner</th></tr></thead>
        <tbody>
          {data.views.map((v) => (
            <tr key={v.id}><td className="small">{new Date(v.at).toLocaleString()}</td><td>For {v.recipient}<br /><span className="muted small">from {v.sender} · /c/{v.slug}</span></td><td><code>{v.ip || "—"}</code></td><td className="small">{v.device}</td><td className="small">{v.owner}</td></tr>
          ))}
          {!data.views.length && <tr><td colSpan={5} className="muted">No card has been opened yet.</td></tr>}
        </tbody>
      </table></div>
    </>
  );
}

function Traffic() {
  const { data: t, error } = useLoad("/admin/traffic", [], 15000);
  if (error) return <p className="error">{error}</p>;
  if (!t) return <p className="muted">Loading…</p>;
  return (
    <>
      <div className="tiles six">
        {[["Visits (7 days)", n(t.visits)], ["Online now", n(t.onlineNow)], ["Unique visitors", n(t.uniqueVisitors)], ["Avg. time per visit", dur(t.avgSeconds)], ["Total time on site", dur(t.totalSeconds)]].map(([l, v]) => <div className="tile" key={l}><strong>{v}</strong><span>{l}</span></div>)}
      </div>
      <section className="panel"><h3>Most visited pages</h3>
        <table><thead><tr><th>Page</th><th>Visits</th><th>Avg. time</th></tr></thead>
          <tbody>{t.pages.map((p) => <tr key={p.path}><td><code>{p.path}</code></td><td>{p.visits}</td><td>{dur(p.avgSeconds)}</td></tr>)}{!t.pages.length && <tr><td colSpan={3} className="muted">No data yet.</td></tr>}</tbody></table>
      </section>
      <section className="panel"><h3>Who spends the most time (signed-in users)</h3>
        <table><thead><tr><th>User</th><th>Time</th><th>Visits</th><th>Last seen</th></tr></thead>
          <tbody>{t.people.map((p) => <tr key={p.email}><td>{p.name}<br /><span className="muted small">{p.email}</span></td><td>{dur(p.seconds)}</td><td>{p.visits}</td><td className="small">{new Date(p.lastSeen).toLocaleString()}</td></tr>)}{!t.people.length && <tr><td colSpan={4} className="muted">No data yet.</td></tr>}</tbody></table>
      </section>
    </>
  );
}

function Overview() {
  const { data: s, error } = useLoad("/admin/stats", [], 15000);
  if (error) return <p className="error">{error}</p>;
  if (!s) return <p className="muted">Loading…</p>;
  const max = Math.max(1, ...s.trafficByHourUtc.map((h) => h.hits));
  const tiles = [
    ["Registered users", n(s.totalUsers), `+${n(s.newUsersToday)} today`],
    ["Cards sent today", n(s.cardsToday), `${n(s.totalCards)} all time`],
    ["Total views", n(s.totalViews), "envelope opens"],
    ["Active sessions", n(s.activeSessions), "last 15 minutes"],
    ["Open flags", n(s.openFlags), `${n(s.heldCards)} cards held`],
    ["Peak traffic hour", s.peakHourUtc == null ? "—" : `${String(s.peakHourUtc).padStart(2, "0")}:00 UTC`, "busiest, last 7 days"]
  ];
  return (
    <>
      <div className="tiles six">
        {tiles.map(([label, val, sub]) => (
          <div className="tile" key={label}><strong>{val}</strong><span>{label}</span><small>{sub}</small></div>
        ))}
      </div>
      <section className="panel">
        <h3>Last 14 days — new users and cards sent</h3>
        <div className="bars two" role="img" aria-label="Daily users and cards">
          {(s.daily || []).map((d) => {
            const m = Math.max(1, ...s.daily.map((x) => Math.max(x.users, x.cards)));
            return (
              <div key={d.day} className="bar" title={`${d.day}: ${d.users} users, ${d.cards} cards`}>
                <i style={{ height: `${Math.max(3, (d.cards / m) * 100)}%` }} />
                <i className="alt" style={{ height: `${Math.max(3, (d.users / m) * 100)}%` }} />
                <span>{d.day.slice(3)}</span>
              </div>
            );
          })}
        </div>
        <p className="muted small"><b style={{ color: "var(--rose)" }}>■</b> cards sent &nbsp; <b style={{ color: "var(--violet, #7c3aed)" }}>■</b> new users</p>
      </section>
      <section className="panel">
        <h3>API traffic by hour of day (UTC, last 7 days)</h3>
        <div className="bars" role="img" aria-label="Traffic by hour">
          {s.trafficByHourUtc.map((h) => (
            <div key={h.hour} className="bar" title={`${h.hour}:00 — ${h.hits} requests`}>
              <i style={{ height: `${Math.max(3, (h.hits / max) * 100)}%` }} />
              <span>{h.hour % 3 === 0 ? h.hour : ""}</span>
            </div>
          ))}
        </div>
        <p className="muted small">Traffic is counted in 30-second batches, so brand-new activity can take a moment to appear.</p>
      </section>
    </>
  );
}

function Photos({ me }) {
  const [kind, setKind] = useState("all");
  const [find, setFind] = useState("");
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [more, setMore] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const q = (offset) => `/admin/photos?kind=${kind}&q=${encodeURIComponent(find.trim())}&offset=${offset}`;
  const load = useCallback((reset) => {
    setBusy(true);
    api(q(reset ? 0 : items.length)).then((d) => {
      setItems((cur) => (reset ? d.items : [...cur, ...d.items])); setTotal(d.total); setMore(d.hasMore); setError("");
    }).catch((e) => setError(e.message)).finally(() => setBusy(false));
  }, [kind, find, items.length]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(() => load(true), find ? 300 : 0); return () => clearTimeout(t); }, [kind, find]); // eslint-disable-line react-hooks/exhaustive-deps

  const setBlocked = async (it, block) => {
    const who = it.email || "this guest";
    if (!window.confirm(block ? `Block ${who}? They are signed out at once and can't log in or register again with this email.` : `Unblock ${who}?`)) return;
    try {
      await api(`/admin/users/${it.userId}`, { method: "PATCH", body: { status: block ? "banned" : "active" } });
      setItems((cur) => cur.map((x) => (x.userId === it.userId ? { ...x, status: block ? "banned" : "active" } : x)));
    } catch (e) { window.alert(e.message); }
  };
  const removeFile = async (it) => {
    if (!window.confirm("Delete this file for good? It disappears from the card too.")) return;
    try {
      await api("/admin/photos/remove", { method: "POST", body: { url: it.url } });
      setItems((cur) => cur.filter((x) => x.url !== it.url)); setTotal((t) => Math.max(0, t - 1));
    } catch (e) { window.alert(e.message); }
  };
  const size = (b) => (b ? (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`) : "");

  return (
    <>
      <div className="admin-tools" style={{ flexWrap: "wrap" }}>
        <input type="search" placeholder="Search uploader email or name…" value={find} onChange={(e) => setFind(e.target.value)} aria-label="Search uploads" />
        <div className="tabs" role="tablist">
          {[["all", "All"], ["image", "Photos"], ["video", "Videos"]].map(([v, l]) => (
            <button key={v} role="tab" aria-selected={kind === v} className={kind === v ? "on" : ""} onClick={() => setKind(v)}>{l}</button>
          ))}
        </div>
      </div>
      <p className="muted small">Everything users uploaded, newest first ({n(total)} files). Check for illegal or abusive content; block the uploader's email if needed.</p>
      {error && <p className="error">{error}</p>}
      {!error && !busy && items.length === 0 && <p className="panel muted">No uploads yet.</p>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 14 }}>
        {items.map((it) => (
          <div className="panel" key={it.url} style={{ padding: 10 }}>
            <a href={it.url} target="_blank" rel="noopener noreferrer" style={{ display: "block", aspectRatio: "1", borderRadius: 10, overflow: "hidden", background: "#000" }}>
              {it.kind === "video" ? <video src={it.url} preload="metadata" muted playsInline controls style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <img src={it.url} alt="Uploaded by a user" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover" }} />}
            </a>
            <div style={{ marginTop: 8, wordBreak: "break-word" }}>
              <strong>{it.email || "Guest (no email)"}</strong>
              {it.name && <span className="muted small"> {it.name}</span>}
              {it.status === "banned" && <span className="badge bad"> Blocked</span>}
              <div className="muted small">{new Date(it.createdAt).toLocaleString()}{size(it.bytes) ? ` · ${size(it.bytes)}` : ""}{it.cardId ? " · on a card" : ""}</div>
              <div className="form-actions">
                <a className="btn btn-quiet" href={it.url} target="_blank" rel="noopener noreferrer">Open full size</a>
                {it.userId !== me.id && (it.status === "banned"
                  ? <button className="btn btn-primary" onClick={() => setBlocked(it, false)}>Unblock email</button>
                  : <button className="btn btn-danger" onClick={() => setBlocked(it, true)}>Block email</button>)}
                <button className="btn btn-quiet" onClick={() => removeFile(it)}>Delete file</button>
              </div>
            </div>
          </div>
        ))}
      </div>
      {more && <div className="form-actions"><button className="btn btn-quiet" disabled={busy} onClick={() => load(false)}>{busy ? "Loading…" : "Load more"}</button></div>}
    </>
  );
}

function Moderation() {
  const [status, setStatus] = useState("open");
  const { data, error, reload } = useLoad(`/admin/moderation?status=${status}`, [status]);
  const act = async (id, action) => { await api(`/admin/moderation/${id}`, { method: "POST", body: { action } }); reload(); };

  return (
    <>
      <div className="tabs" role="tablist">
        {["open", "approved", "rejected"].map((s) => (
          <button key={s} role="tab" aria-selected={status === s} className={status === s ? "on" : ""} onClick={() => setStatus(s)}>{s}</button>
        ))}
      </div>
      {error && <p className="error">{error}</p>}
      {!data ? <p className="muted">Loading…</p> : data.flags.length === 0 ? <p className="panel muted">Queue is clear ✨</p> : (
        <ul className="card-list">
          {data.flags.map((f) => (
            <li key={f.id} className="panel flag">
              <div className="flag-head">
                <span className={`badge ${f.source === "auto" ? "warn" : "bad"}`}>{f.source === "auto" ? "Auto-flag" : "User report"}</span>
                <strong>{f.reason}</strong>
                <span className="muted small">card status: {f.cardStatus} · owner: {f.ownerEmail}</span>
              </div>
              <p className="flag-body"><b>To {f.recipientName} from {f.senderName} ({f.occasion})</b><br />{f.message || <i>(no message)</i>}
                {f.secretMessage && <><br /><b>Secret:</b> {f.secretMessage}</>}</p>
              {f.mediaUrls.length > 0 && (
                <div className="thumbs">{f.mediaUrls.map((u) => <a key={u} href={u} target="_blank" rel="noopener noreferrer" className="thumb"><img src={u} alt="Uploaded photo to review" /></a>)}</div>
              )}
              {status === "open" && (
                <div className="form-actions">
                  <button className="btn btn-primary" onClick={() => act(f.id, "approve")}>Approve (release card)</button>
                  <button className="btn btn-danger" onClick={() => act(f.id, "reject")}>Remove card</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

const BLANK_TPL = { key: "", name: "", category: "Love", description: "", isActive: true, sortOrder: 100,
  style: { bg1: "#2a1030", bg2: "#0f172a", accent: "#e11d48", text: "#fff1f4", font: "script", pattern: "hearts", glyph: "♥", layout: "classic" } };

function Templates({ canEdit }) {
  const { data, error, reload } = useLoad("/admin/templates");
  const [form, setForm] = useState(null);
  const [formErr, setFormErr] = useState("");
  const isNew = form && !form.id;

  async function toggle(t) {
    await api(`/admin/templates/${t.key}`, { method: "PATCH", body: { isActive: !t.isActive } });
    reload();
  }
  async function remove(t) {
    if (!window.confirm(`Delete the template “${t.name}” for good? Cards that use it will show the default look.`)) return;
    try { await api(`/admin/templates/${t.key}`, { method: "DELETE" }); reload(); } catch (c) { window.alert(c.message); }
  }
  async function save(e) {
    e.preventDefault(); setFormErr("");
    try {
      const { id, builtIn, ...body } = form;
      if (isNew) await api("/admin/templates", { method: "POST", body });
      else { const { key, ...rest } = body; await api(`/admin/templates/${key}`, { method: "PATCH", body: rest }); }
      setForm(null); reload();
    } catch (c) { setFormErr(c.message); }
  }
  const setStyle = (k, v) => setForm((f) => ({ ...f, style: { ...f.style, [k]: v } }));

  return (
    <>
      {error && <p className="error">{error}</p>}
      {canEdit && !form && <button className="btn btn-primary" onClick={() => setForm(BLANK_TPL)}>+ New template</button>}
      {form && (
        <form className="panel form" onSubmit={save}>
          <h3>{isNew ? "New template" : `Edit “${form.name}”`}</h3>
          <div className="two-fields">
            <label>Key (a-z, 0-9, dash)<input required pattern="[a-z0-9-]{2,40}" disabled={!isNew} value={form.key} onChange={(e) => setForm({ ...form, key: e.target.value })} /></label>
            <label>Name<input required maxLength={60} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
          </div>
          <div className="two-fields">
            <label>Category<input required maxLength={30} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></label>
            <label>Sort order<input type="number" min={0} max={9999} value={form.sortOrder} onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })} /></label>
          </div>
          <label>Description<input maxLength={160} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
          <div className="colors">
            {["bg1", "bg2", "accent", "text"].map((k) => (
              <label key={k}>{k}<input type="color" value={form.style[k]} onChange={(e) => setStyle(k, e.target.value)} /></label>
            ))}
            <label>Font<select value={form.style.font} onChange={(e) => setStyle("font", e.target.value)}><option>script</option><option>serif</option><option>sans</option></select></label>
            <label>Pattern<select value={form.style.pattern} onChange={(e) => setStyle("pattern", e.target.value)}>{["none", "hearts", "stars", "dots", "rays", "petals", "confetti"].map((p) => <option key={p}>{p}</option>)}</select></label>
            <label>Layout<select value={form.style.layout || "classic"} onChange={(e) => setStyle("layout", e.target.value)}>{["classic", "glass", "neon", "paper", "frame", "postcard", "ticket", "polaroid", "cosmos", "petals", "editorial"].map((p) => <option key={p}>{p}</option>)}</select></label>
            <label>Glyph<input maxLength={4} required value={form.style.glyph} onChange={(e) => setStyle("glyph", e.target.value)} /></label>
          </div>
          <div className="tpl-live" style={{ background: `linear-gradient(150deg, ${form.style.bg1}, ${form.style.bg2})`, color: form.style.text }}>
            <span style={{ color: form.style.accent }}>{form.style.glyph}</span> {form.name || "Preview"}
          </div>
          {formErr && <p className="error">{formErr}</p>}
          <div className="form-actions">
            <button className="btn btn-primary">Save template</button>
            <button type="button" className="btn btn-quiet" onClick={() => setForm(null)}>Cancel</button>
          </div>
        </form>
      )}
      {!data ? <p className="muted">Loading…</p> : (
        <div className="tpl-admin">
          {data.templates.map((t) => (
            <div key={t.key} className={`panel tpl-admin-row ${t.isActive ? "" : "off"}`}>
              <span className="tpl-swatch" style={{ background: `linear-gradient(150deg, ${t.style.bg1}, ${t.style.bg2})`, color: t.style.accent }}>{t.style.glyph}</span>
              <div><strong>{t.name}</strong><br /><span className="muted small">{t.category} · {t.key}</span></div>
              {canEdit ? (
                <div className="form-actions">
                  <button className="btn btn-quiet" onClick={() => setForm(t)}>Edit</button>
                  <button className={`btn ${t.isActive ? "btn-danger" : "btn-primary"}`} onClick={() => toggle(t)}>{t.isActive ? "Disable" : "Publish"}</button>
                  {!t.builtIn && <button className="btn btn-danger" onClick={() => remove(t)}>Delete</button>}
                </div>
              ) : <span className={`badge ${t.isActive ? "ok" : "muted"}`}>{t.isActive ? "Live" : "Disabled"}</span>}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function Users({ me }) {
  const { data, error, reload } = useLoad("/admin/users");
  const [find, setFind] = useState("");
  const patch = async (id, body) => { try { await api(`/admin/users/${id}`, { method: "PATCH", body }); reload(); } catch (e) { window.alert(e.message); } };
  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">Loading…</p>;
  const list = data.users.filter((u) => !find || `${u.name} ${u.email}`.toLowerCase().includes(find.toLowerCase()));
  const csv = () => {
    const rows = [["name", "email", "role", "status", "cards", "created"], ...data.users.map((u) => [u.name, u.email, u.role, u.status, u.cards, u.createdAt])];
    const blob = new Blob([rows.map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "users.csv"; a.click();
  };
  const del = async (u) => { if (window.confirm(`Delete ${u.email} and all their cards? This cannot be undone.`)) { try { await api(`/admin/users/${u.id}`, { method: "DELETE" }); reload(); } catch (e) { window.alert(e.message); } } };
  return (
    <>
    <div className="admin-tools">
      <input type="search" placeholder="Search name or email…" value={find} onChange={(e) => setFind(e.target.value)} aria-label="Search users" />
      <button className="btn btn-quiet" onClick={csv}>Export CSV</button>
    </div>
    <div className="table-wrap panel">
      <table>
        <thead><tr><th>User</th><th>Role</th><th>Cards</th><th>Registered</th><th>Last login</th><th>Last IP</th><th>Time on site</th><th>Status</th></tr></thead>
        <tbody>
          {list.map((u) => (
            <tr key={u.id}>
              <td><strong>{u.name}</strong><br /><span className="muted small">{u.email}</span></td>
              <td>
                <select value={u.role} disabled={u.id === me.id} aria-label={`Role for ${u.email}`} onChange={(e) => patch(u.id, { role: e.target.value })}>
                  <option value="user">user</option><option value="moderator">moderator</option><option value="superadmin">superadmin</option>
                </select>
              </td>
              <td>{u.cards}</td>
              <td className="small">{new Date(u.createdAt).toLocaleString()}<br /><span className="muted">{u.signupIp || ""}</span></td>
              <td className="small">{u.lastLogin ? new Date(u.lastLogin).toLocaleString() : "—"}</td>
              <td className="small"><code>{u.lastIp || "—"}</code></td>
              <td className="small">{dur(u.secondsOnSite)}</td>
              <td>
                {u.id !== me.id && (
                  <button className={`btn ${u.status === "active" ? "btn-danger" : "btn-primary"}`} onClick={() => patch(u.id, { status: u.status === "active" ? "banned" : "active" })}>
                    {u.status === "active" ? "Ban" : "Unban"}
                  </button>
                )}
                {u.status !== "active" && <span className="badge bad">banned</span>}
                {u.id !== me.id && <button className="btn btn-quiet" onClick={() => del(u)}>Delete</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    </>
  );
}

function Cards({ canDelete }) {
  const [q, setQ] = useState("");
  const { data, error, reload } = useLoad(`/admin/cards?q=${encodeURIComponent(q)}`, [q]);
  const act = async (fn) => { try { await fn(); reload(); } catch (e) { window.alert(e.message); } };
  return (
    <>
      <input className="admin-search" type="search" placeholder="Search by link code, owner email or recipient…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search cards" />
      {error && <p className="error">{error}</p>}
      {!data ? <p className="muted">Loading…</p> : (
        <div className="table-wrap panel"><table>
          <thead><tr><th>Card</th><th>Created by</th><th>Opens</th><th>Status</th><th>Actions</th></tr></thead>
          <tbody>
            {data.cards.map((c) => (
              <tr key={c.id}>
                <td><a href={`/c/${c.slug}`} target="_blank" rel="noopener noreferrer">{c.slug}</a><br /><span className="muted small">{c.senderName} → {c.recipientName}</span></td>
                <td className="small"><b>{c.ownerName}</b><br />{c.ownerEmail}<br /><span className="muted">{new Date(c.createdAt).toLocaleString()}</span></td>
                <td>{c.views}</td>
                <td><span className="badge">{c.status}</span></td>
                <td>
                  {c.status !== "blocked"
                    ? <button className="btn btn-danger" onClick={() => act(() => api(`/admin/cards/${c.id}`, { method: "PATCH", body: { status: "blocked" } }))}>Block</button>
                    : <button className="btn btn-primary" onClick={() => act(() => api(`/admin/cards/${c.id}`, { method: "PATCH", body: { status: "active" } }))}>Unblock</button>}
                  {canDelete && <button className="btn btn-quiet" onClick={() => window.confirm("Delete this card permanently?") && act(() => api(`/admin/cards/${c.id}`, { method: "DELETE" }))}>Delete</button>}
                </td>
              </tr>
            ))}
            {data.cards.length === 0 && <tr><td colSpan="5" className="muted">No cards found.</td></tr>}
          </tbody>
        </table></div>
      )}
    </>
  );
}

function Activity() {
  const { data, error } = useLoad("/admin/audit");
  if (error) return <p className="error">{error}</p>;
  if (!data) return <p className="muted">Loading…</p>;
  return (
    <div className="table-wrap panel"><table>
      <thead><tr><th>When</th><th>Who</th><th>Action</th><th>Target</th></tr></thead>
      <tbody>
        {data.entries.map((e) => (
          <tr key={e.id}><td className="small">{new Date(e.at).toLocaleString()}</td><td className="small">{e.actor}</td><td>{e.action}</td><td className="small">{e.target} <span className="muted">{e.detail}</span></td></tr>
        ))}
        {data.entries.length === 0 && <tr><td colSpan="4" className="muted">No admin actions yet.</td></tr>}
      </tbody>
    </table></div>
  );
}

function Health() {
  const { data: h, error } = useLoad("/admin/health", [], 8000);
  if (error) return <p className="error">{error}</p>;
  if (!h) return <p className="muted">Loading…</p>;
  const up = h.uptimeSeconds;
  const uptime = `${Math.floor(up / 86400)}d ${Math.floor((up % 86400) / 3600)}h ${Math.floor((up % 3600) / 60)}m`;
  const rows = [
    ["API", h.api, h.api === "ok"], ["Database", h.database, h.database === "ok"],
    ["Database latency", h.databaseLatencyMs == null ? "—" : `${h.databaseLatencyMs} ms`, (h.databaseLatencyMs ?? 999) < 200],
    ["Uptime", uptime, true], ["Memory", `${h.memoryMb} MB`, true],
    ["5xx error rate", `${h.errorRatePercent}%`, h.errorRatePercent < 2],
    ["Cache", `${h.cache.entries} entries · ${h.cache.hits} hits / ${h.cache.misses} misses`, true],
    ["File storage", h.storage === "supabase" ? "Supabase Storage" : "Local disk", true],
    ["Reset emails", h.email === "smtp" ? "SMTP" : "Console only (no SMTP set)", h.email === "smtp"],
    ["Node", h.node, true]
  ];
  return (
    <div className="panel health">
      {rows.map(([k, v, ok]) => (
        <div key={k} className="health-row"><span><i className={`dot ${ok ? "ok" : "warn"}`} />{k}</span><strong>{v}</strong></div>
      ))}
      <p className="muted small">Refreshes every 8 seconds.</p>
    </div>
  );
}

/** The only door to the admin area. Nothing on the public site links here; only the owner (super-admin) gets in. */
function OwnerLogin() {
  const { setUser } = useAuth();
  const [f, setF] = useState({ email: "", password: "" });
  const [showPw, setShowPw] = useState(false);
  const [totp, setTotp] = useState("");
  const [needTotp, setNeedTotp] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const d = await api("/auth/login", { method: "POST", body: needTotp ? { ...f, totp } : f });
      if (d.user?.role !== "superadmin") {
        await api("/auth/logout", { method: "POST" }).catch(() => {});
        throw new Error("This area is private.");
      }
      setUser(d.user);
    } catch (err) { if (err.data?.needTotp) setNeedTotp(true); setError(err.message); } finally { setBusy(false); }
  }
  return (
    <main className="auth-wrap owner-login">
      <div className="panel auth-card">
        <p className="eyebrow">PRIVATE</p>
        <h1>Owner sign-in</h1>
        <form className="form" onSubmit={submit}>
          <label>Owner email<input type="email" autoComplete="username" autoCapitalize="none" autoCorrect="off" spellCheck={false} required value={f.email} onChange={(e) => { setF({ ...f, email: e.target.value }); setError(""); }} /></label>
          <label>Password<input type={showPw ? "text" : "password"} autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} required value={f.password} onChange={(e) => { setF({ ...f, password: e.target.value }); setError(""); }} /></label>
          <label className="check"><input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} /> Show password</label>
          {needTotp && <label>Authenticator code<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="6-digit code" required autoFocus value={totp} onChange={(e) => { setTotp(e.target.value.replace(/\D/g, "")); setError(""); }} /></label>}
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn btn-primary" disabled={busy}>{busy ? "Checking…" : "Enter"}</button>
        </form>
      </div>
    </main>
  );
}

/** Owner is signed in, but admin stays locked until the password (and 2-step code) is typed again. */
function UnlockAdmin({ email, totp: needTotpInit, onDone }) {
  const [pw, setPw] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [code, setCode] = useState("");
  const [needTotp, setNeedTotp] = useState(needTotpInit);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(e) {
    e.preventDefault(); setBusy(true); setError("");
    try {
      await api("/admin/unlock", { method: "POST", body: needTotp ? { password: pw, totp: code } : { password: pw } });
      onDone();
    } catch (err) { if (err.data?.needTotp) setNeedTotp(true); setError(err.message); } finally { setBusy(false); }
  }
  return (
    <main className="auth-wrap owner-login">
      <div className="panel auth-card">
        <p className="eyebrow">PRIVATE</p>
        <h1>Admin password</h1>
        <p className="muted">Signed in as {email}. Enter your owner password to open the control room.</p>
        <form className="form" onSubmit={submit}>
          <input type="text" autoComplete="username" value={email} readOnly hidden />
          <label>Password<input type={showPw ? "text" : "password"} autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} required autoFocus value={pw} onChange={(e) => { setPw(e.target.value); setError(""); }} /></label>
          <label className="check"><input type="checkbox" checked={showPw} onChange={(e) => setShowPw(e.target.checked)} /> Show password</label>
          {needTotp && <label>Authenticator code<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="6-digit code" required value={code} onChange={(e) => { setCode(e.target.value.replace(/\D/g, "")); setError(""); }} /></label>}
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn btn-primary" disabled={busy}>{busy ? "Checking…" : "Open admin"}</button>
        </form>
      </div>
    </main>
  );
}

export default function Admin() {
  const { user } = useAuth();
  const [tab, setTab] = useState("overview");
  const [gate, setGate] = useState(null); // null = checking, else { unlocked, totp, email }
  const isOwner = user?.role === "superadmin";
  const checkGate = useCallback(() => api("/admin/gate").then(setGate).catch(() => setGate({ unlocked: false, totp: false, email: user?.email })), [user?.email]);
  useEffect(() => { if (isOwner) checkGate(); }, [isOwner, checkGate]);
  useEffect(() => {
    const lock = () => setGate((g) => ({ ...(g || {}), unlocked: false }));
    window.addEventListener("lp-admin-locked", lock);
    return () => window.removeEventListener("lp-admin-locked", lock);
  }, []);
  useEffect(() => {
    const m = document.createElement("meta"); m.name = "robots"; m.content = "noindex,nofollow";
    document.head.appendChild(m);
    return () => m.remove();
  }, []);
  if (user === undefined) return <p className="center-note">Loading…</p>;
  if (!user || user.role !== "superadmin") return <OwnerLogin />;
  if (!gate) return <p className="center-note">Loading…</p>;
  if (!gate.unlocked) return <UnlockAdmin email={gate.email || user.email} totp={gate.totp} onDone={checkGate} />;
  const isSuper = true;
  const lockNow = async () => { await api("/admin/lock", { method: "POST" }).catch(() => {}); setGate({ ...gate, unlocked: false }); };

  const tabs = [["overview", "Overview"], ["moderation", "Moderation"], ["photos", "Uploaded photos"], ["cards", "All cards"], ["templates", "Templates"], ["viewers", "Viewers"], ["traffic", "Traffic & time"], ...(isSuper ? [["users", "Users"], ["logins", "Logins & visitors"], ["shares", "Cards sent"], ["activity", "Activity log"]] : []), ["health", "System health"], ["security", "Security"]];
  return (
    <Layout>
      <main className="container dash">
        <div className="dash-head">
          <div><p className="eyebrow">OWNER</p><h1>Control room</h1></div>
          <button className="btn btn-quiet" onClick={lockNow}>🔒 Lock</button>
        </div>
        <div className="tabs wide" role="tablist">
          {tabs.map(([v, l]) => <button key={v} role="tab" aria-selected={tab === v} className={tab === v ? "on" : ""} onClick={() => setTab(v)}>{l}</button>)}
        </div>
        {tab === "overview" && <Overview />}
        {tab === "moderation" && <Moderation />}
        {tab === "photos" && <Photos me={user} />}
        {tab === "cards" && <Cards canDelete={isSuper} />}
        {tab === "activity" && isSuper && <Activity />}
        {tab === "logins" && isSuper && <Logins />}
        {tab === "shares" && isSuper && <Shares />}
        {tab === "viewers" && <Viewers />}
        {tab === "traffic" && <Traffic />}
        {tab === "templates" && <Templates canEdit={isSuper} />}
        {tab === "users" && isSuper && <Users me={user} />}
        {tab === "health" && <Health />}
        {tab === "security" && <Security />}
      </main>
    </Layout>
  );
}