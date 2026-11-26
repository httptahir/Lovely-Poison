import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import Layout from "../components/Layout.jsx";
import ShareModal from "../components/ShareModal.jsx";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";

const STATUS = {
  active: ["Live", "ok"], draft: ["Draft", "muted"],
  held: ["In review", "warn"], blocked: ["Removed", "bad"]
};
const fmt = (d) => (d ? new Date(d).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "Never");

export default function Dashboard() {
  const { user, setUser, logout } = useAuth();
  const [cards, setCards] = useState(null);
  const [params, setParams] = useSearchParams();
  const filter = ["all", "active", "draft", "held"].includes(params.get("filter")) ? params.get("filter") : "all";
  const setFilter = (v) => setParams(v === "all" ? {} : { filter: v });
  const [share, setShare] = useState(null);
  const [error, setError] = useState("");
  const [profile, setProfile] = useState({ name: user?.name || "", currentPassword: "", newPassword: "" });
  const [profMsg, setProfMsg] = useState("");

  useEffect(() => { api("/cards/mine").then((d) => setCards(d.cards)).catch((e) => setError(e.message)); }, []);

  const shown = useMemo(() => (cards || []).filter((c) => filter === "all" || c.status === filter), [cards, filter]);
  const totals = useMemo(() => ({
    cards: (cards || []).filter((c) => c.status !== "draft").length,
    opens: (cards || []).reduce((n, c) => n + c.views, 0),
    drafts: (cards || []).filter((c) => c.status === "draft").length
  }), [cards]);

  async function remove(c) {
    if (!window.confirm(`Delete the card for ${c.recipientName}? Its link will stop working.`)) return;
    try { await api(`/cards/${c.id}`, { method: "DELETE" }); setCards((l) => l.filter((x) => x.id !== c.id)); }
    catch (e) { setError(e.message); }
  }

  async function saveProfile(e) {
    e.preventDefault();
    setProfMsg("");
    try {
      const body = { name: profile.name };
      if (profile.newPassword) { body.currentPassword = profile.currentPassword; body.newPassword = profile.newPassword; }
      const d = await api("/auth/me", { method: "PATCH", body });
      setUser(d.user);
      setProfile((p) => ({ ...p, currentPassword: "", newPassword: "" }));
      setProfMsg("Saved ✓");
    } catch (c) { setProfMsg(c.message); }
  }

  async function logoutAll() {
    await api("/auth/logout-all", { method: "POST" }).catch(() => {});
    await logout();
  }

  return (
    <Layout>
      <main className="container dash">
        <div className="dash-head">
          <div><p className="eyebrow">YOUR DASHBOARD</p><h1>Hello, {user?.name?.split(" ")[0]} 👋</h1></div>
          <Link className="btn btn-primary btn-lg" to="/studio">+ New card</Link>
        </div>

        {user?.role === "guest" && (
          <p className="notice">You're using a guest session — your cards live in this browser only. <Link to="/register?next=/dashboard"><strong>Create a free account</strong></Link> to keep them safe on every device (they all move with you).</p>
        )}

        <div className="tiles">
          <div className="tile"><strong>{totals.cards}</strong><span>cards sent</span></div>
          <div className="tile"><strong>{totals.opens.toLocaleString()}</strong><span>total opens</span></div>
          <div className="tile"><strong>{totals.drafts}</strong><span>saved drafts</span></div>
        </div>

        <div className="tabs wide" role="tablist">
          {[["all", "All"], ["active", "Live"], ["draft", "Drafts"], ["held", "In review"]].map(([v, l]) => (
            <button key={v} role="tab" aria-selected={filter === v} className={filter === v ? "on" : ""} onClick={() => setFilter(v)}>{l}</button>
          ))}
        </div>

        {error && <p className="error" role="alert">{error}</p>}
        {!cards ? <p className="muted" role="status">Loading…</p> : shown.length === 0 ? (
          <div className="empty panel">
            <p>{filter === "all" ? "You haven't made a card yet." : "Nothing here."}</p>
            <Link className="btn btn-primary" to="/studio">Create your first card</Link>
          </div>
        ) : (
          <ul className="card-list">
            {shown.map((c) => (
              <li key={c.id} className="card-row panel">
                <div className="card-row-main">
                  <div className="card-row-title">
                    <strong>For {c.recipientName}</strong>
                    <span className={`badge ${STATUS[c.status][1]}`}>{STATUS[c.status][0]}</span>
                    <span className="badge muted">{c.occasion}</span>
                  </div>
                  <p className="muted small">
                    👁 {c.views.toLocaleString()} {c.views === 1 ? "open" : "opens"} · last opened {fmt(c.lastOpenedAt)} · created {fmt(c.createdAt)}
                  </p>
                  {c.shares?.length > 0 && (
                    <p className="small muted">📤 Sent to: {c.shares.slice(0, 6).map((s, i) => <span key={i}>{i > 0 && ", "}{s.target || s.channel}{s.target ? ` (${s.channel})` : ""}</span>)}{c.shares.length > 6 ? ` +${c.shares.length - 6} more` : ""}</p>
                  )}
                  {c.reactions?.length > 0 && (
                    <p className="reactions-line small">💌 {c.reactions.map((r, i) => <span key={i} title={r.reply || ""}>{r.emoji}{r.reply ? ` “${r.reply}”` : ""} </span>)}</p>
                  )}
                </div>
                <div className="card-row-actions">
                  {c.status === "active" && (
                    <button className="btn btn-quiet" onClick={() => setShare({ url: `${window.location.origin}${c.alias ? `/s/${c.alias}` : `/c/${c.slug}`}`, sender: c.senderName, id: c.id })}>Share</button>
                  )}
                  {c.status === "active" && <a className="btn btn-quiet" href={`/c/${c.slug}`} target="_blank" rel="noopener noreferrer">View</a>}
                  {c.status !== "blocked" && <Link className="btn btn-quiet" to={`/studio/${c.id}`}>{c.status === "draft" ? "Continue" : "Edit"}</Link>}
                  <button className="btn btn-danger" onClick={() => remove(c)}>Delete</button>
                </div>
              </li>
            ))}
          </ul>
        )}

        {user && user.role !== "guest" && (
        <section className="panel profile">
          <h2>Account</h2>
          <form onSubmit={saveProfile} className="form">
            <div className="two-fields">
              <label>Name<input autoComplete="off" value={profile.name} maxLength={80} onChange={(e) => setProfile({ ...profile, name: e.target.value })} /></label>
              <label>Email<input value={user?.email || ""} disabled /></label>
            </div>
            <div className="two-fields">
              <label>Current password<input type="password" autoComplete="current-password" value={profile.currentPassword} onChange={(e) => setProfile({ ...profile, currentPassword: e.target.value })} /></label>
              <label>New password<input type="password" autoComplete="new-password" minLength={8} maxLength={72} value={profile.newPassword} onChange={(e) => setProfile({ ...profile, newPassword: e.target.value })} /></label>
            </div>
            <div className="form-actions">
              <button className="btn btn-primary">Save changes</button>
              <button type="button" className="btn btn-quiet" onClick={logoutAll}>Sign out everywhere</button>
              {profMsg && <span className="small">{profMsg}</span>}
            </div>
          </form>
        </section>
        )}
      </main>
      {share && <ShareModal url={share.url} cardId={share.id} senderName={share.sender} onClose={() => setShare(null)} />}
    </Layout>
  );
}