import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import Layout from "../components/Layout.jsx";
import CardStage from "../components/CardStage.jsx";
import Container3D from "../components/Container3D.jsx";
import RichEditor from "../components/RichEditor.jsx";
import ShareModal from "../components/ShareModal.jsx";
import { api } from "../lib/api.js";
import VoiceRecorder from "../components/VoiceRecorder.jsx";
import { isVideoUrl, mediaKind, uploadMedia } from "../lib/media.js";
import { useAuth } from "../lib/auth.jsx";
import { useTemplates } from "../lib/useTemplates.js";
import { playMusic, stopMusic } from "../lib/music.js";
import { parseYouTube, ytThumb } from "../lib/youtube.js";
import { BOXES, EMPTY_CARD, FONTS, STICKERS, MUSIC, OCCASIONS, VIBES, vibeColor } from "../lib/constants.js";

const DRAFT_KEY = "lp-studio-draft";
const AI_STYLES = [["warm", "Warm"], ["romantic", "Romantic"], ["playful", "Playful"], ["poem", "Poem"]];

function readDraft() {
  try { return JSON.parse(sessionStorage.getItem(DRAFT_KEY)) || null; } catch { return null; }
}

const toLocalInput = (iso) => { const d = new Date(iso); const z = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`; };

export default function Studio() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const loc = useLocation();
  const { user, ensureUser } = useAuth();
  const templates = useTemplates();

  const [card, setCard] = useState(() => {
    if (id) return EMPTY_CARD;
    const chosen = params.get("occasion");
    const draft = readDraft();
    if (draft) return { ...EMPTY_CARD, ...draft };
    return { ...EMPTY_CARD, occasion: OCCASIONS.includes(chosen) ? chosen : "Love" };
  });
  const [loading, setLoading] = useState(Boolean(id));
  const [status, setStatus] = useState(null);       // existing card's status when editing
  const [saving, setSaving] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState(loc.state?.notice || "");
  const [shareUrl, setShareUrl] = useState(loc.state?.share || "");
  const [tab, setTab] = useState("card");
  // Picking a container plays its opening animation right away (closed → opens → closes again), so you see exactly what the receiver will see.
  const unboxTimers = useRef([]);
  function playUnbox() {
    unboxTimers.current.forEach(clearTimeout);
    setOpened(false);
    unboxTimers.current = [setTimeout(() => setOpened(true), 450), setTimeout(() => setOpened(false), 4200)];
  }
  useEffect(() => () => unboxTimers.current.forEach(clearTimeout), []);
  // Try-before-you-choose: tapping a container previews it right inside the picker (it opens, then closes again); "Use this container" picks it.
  const [peek, setPeek] = useState(null);
  const [peekOpen, setPeekOpen] = useState(false);
  const peekTimers = useRef([]);
  const peekBox = useRef(null);
  function playPeek(id) {
    peekTimers.current.forEach(clearTimeout);
    setPeek(id); setPeekOpen(false);
    peekTimers.current = [setTimeout(() => setPeekOpen(true), 400), setTimeout(() => setPeekOpen(false), 4200)];
    setTimeout(() => peekBox.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 60);
  }
  useEffect(() => () => peekTimers.current.forEach(clearTimeout), []);
  const [opened, setOpened] = useState(false);
  const [aiStyle, setAiStyle] = useState("warm");
  const [aiBusy, setAiBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadMsg, setUploadMsg] = useState("");
  const [showPreview, setShowPreview] = useState(false);
  const [shareId, setShareId] = useState(loc.state?.shareId || null);
  const dragFrom = useRef(null);
  const [category, setCategory] = useState("All");
  const [musicUrl, setMusicUrl] = useState("");
  const fileRef = useRef(null);
  const [mediaErr, setMediaErr] = useState("");
  const [aiProvider, setAiProvider] = useState("builtin");
  const [musicErr, setMusicErr] = useState("");

  // Load an existing card for editing.
  useEffect(() => {
    if (!id) return;
    api(`/cards/mine/${id}`)
      .then((d) => { setCard({ ...EMPTY_CARD, ...d.card }); setStatus(d.card.status); })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  // Keep an unsaved draft in this tab, so signing in mid-way doesn't lose work.
  useEffect(() => {
    if (id) return;
    try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(card)); } catch { /* storage unavailable */ }
  }, [card, id]);

  useEffect(() => () => stopMusic(), []);
  useEffect(() => { api("/ai/status").then((d) => setAiProvider(d.provider)).catch(() => {}); }, []);
  useEffect(() => {
    const onErr = () => setMusicErr("YouTube doesn't allow this video to be played on other sites. Please pick another song.");
    window.addEventListener("lp-music-error", onErr);
    return () => window.removeEventListener("lp-music-error", onErr);
  }, []);

  const set = useCallback((patch) => { setCard((c) => ({ ...c, ...patch })); setError(""); setNotice(""); }, []);
  const template = useMemo(() => templates.find((t) => t.key === card.templateKey), [templates, card.templateKey]);
  const categories = useMemo(() => ["All", ...new Set(templates.map((t) => t.category))], [templates]);
  const visible = category === "All" ? templates : templates.filter((t) => t.category === category);

  async function generate() {
    if (!card.recipientName.trim()) return setError("Add the recipient's name first.");
    if (!user || user.role === "guest") return setError("The AI writer is for members — create a free account (your card is kept).");
    setAiBusy(true); setError("");
    try {
      const d = await api("/ai/generate-wish", {
        method: "POST",
        body: { recipientName: card.recipientName, senderName: card.senderName, occasion: card.occasion, style: aiStyle }
      });
      set({ message: d.wish.slice(0, 1500) });
    } catch (e) { setError(e.message); } finally { setAiBusy(false); }
  }

  async function addFiles(fileList) {
    const files = [...fileList].slice(0, 8 - card.mediaUrls.length);
    if (!files.length) return;
    setUploading(true); setError(""); setMediaErr("");
    try {
      await ensureUser();
      // Photos: 3 at a time. As soon as a video is in the batch, one at a time (a 100 MB upload needs the whole connection).
      // One bad file never throws away the ones that worked.
      const results = new Array(files.length).fill(null);
      const errs = [];
      const frac = new Array(files.length).fill(0);
      let next = 0, done = 0;
      const show = () => setUploadMsg(`Uploading… ${done}/${files.length} (${Math.round((frac.reduce((a, b) => a + b, 0) / files.length) * 100)}%)`);
      show();
      const worker = async () => {
        while (next < files.length) {
          const i = next++;
          try { results[i] = (await uploadMedia(files[i], (f) => { frac[i] = f; show(); })).url; }
          catch (e) { errs.push(e.message); }
          frac[i] = 1; done++; show();
        }
      };
      const lanes = files.some((f) => mediaKind(f) === "video") ? 1 : 3;
      await Promise.all(Array.from({ length: lanes }, worker));
      const urls = results.filter(Boolean);
      if (urls.length) set({ mediaUrls: [...card.mediaUrls, ...urls] });
      if (errs.length) setMediaErr(errs[0]);
    } catch (e) { setMediaErr(e.message); } finally { setUploadMsg(""); setUploading(false); if (fileRef.current) fileRef.current.value = ""; }
  }

  function applyYouTube() {
    const id = parseYouTube(musicUrl);
    if (!id) return setError("That doesn't look like a YouTube link. Paste the address from the YouTube app or browser.");
    set({ audioUrl: `yt:${id}` }); setMusicUrl(""); setMusicErr(""); playMusic(`yt:${id}`, 0.5);
  }

  async function save(publish) {
    const missing = [["recipientName", "the recipient's name"], ["senderName", "your name"], ["occasion", "the occasion"]].find(([k]) => !String(card[k] || "").trim());
    if (missing) { setError(`Please add ${missing[1]}.`); return; }
    setSaving(publish ? "publish" : "draft"); setError("");
    try {
      await ensureUser(); // no account needed: a private guest session is created on first save
      const { shares: _sentTo, ...cardFields } = card; // 'shares' is read-only (who received it) — never send it back
      const body = { ...cardFields, publish };
      delete body.id; delete body.slug; delete body.status; delete body.views; delete body.lastOpenedAt;
      delete body.createdAt; delete body.updatedAt; delete body.reactions;
      body.openAt = null; // scheduled opening was removed: every card opens right away
      const d = id
        ? await api(`/cards/${id}`, { method: "PUT", body })
        : await api("/cards", { method: "POST", body });

      try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
      if (!publish) { nav("/dashboard"); return; }
      if (d.card.status === "held") {
        const notice = "Your card was saved, but our automatic safety check holds it for review (it contains a link, or a word that is not allowed). Remove it from the message and press Publish again — it goes live right away.";
        if (!id) nav(`/studio/${d.card.id}`, { replace: true, state: { notice } });
        else setNotice(notice);
        return;
      }
      const share = `${window.location.origin}${d.card.alias ? `/s/${d.card.alias}` : d.path}`;
      // New cards move to /studio/:id (a different route → remount), so carry the share link along.
      if (!id) nav(`/studio/${d.card.id}`, { replace: true, state: { share, shareId: d.card.id } });
      else { setShareId(d.card.id); setShareUrl(share); setStatus(d.card.status); }
    } catch (e) { setError(e.message); } finally { setSaving(""); }
  }

  if (loading) return <Layout><p className="center-note" role="status">Loading your card…</p></Layout>;

  return (
    <Layout particles={false}>
      <main className="container studio">
        <div className="page-heading">
          <p className="eyebrow">{id ? "EDIT CARD" : "THE CARD STUDIO"}</p>
          <h1>Make it beautifully personal.</h1>
          <p className="muted">Everything you change shows up live on the right.</p>
          {(!user || user.role === "guest") && user !== undefined && (
            <p className="notice">No account needed — design, publish and send your card right here. <Link to="/register?next=/studio">Create a free account</Link> any time to keep your cards safe on every device (nothing you made is lost).</p>
          )}
        </div>

        <div className="studio-grid">
          <form className="editor panel" onSubmit={(e) => { e.preventDefault(); save(true); }}>
            <h2>Your card</h2>

            <fieldset>
              <legend>Occasion</legend>
              <div className="chips">
                {OCCASIONS.map((o) => (
                  <button type="button" key={o} className={`chip ${card.occasion === o ? "on" : ""}`} onClick={() => set({ occasion: o })}>{o}</button>
                ))}
              </div>
              <label>Occasion label <span className="optional">(edit for a custom one)</span>
                <input value={card.occasion} maxLength={80} required onChange={(e) => set({ occasion: e.target.value })} />
              </label>
            </fieldset>

            <div className="two-fields">
              <label>Recipient name
                <input value={card.recipientName} maxLength={80} required placeholder="Tahir" onChange={(e) => set({ recipientName: e.target.value })} />
              </label>
              <label>Your name
                <input value={card.senderName} maxLength={80} required placeholder="" onChange={(e) => set({ senderName: e.target.value })} />
              </label>
            </div>

            <fieldset>
              <legend>Card design <span className="optional">({templates.length} templates)</span></legend>
              <div className="chips small">
                {categories.map((c) => (
                  <button type="button" key={c} className={`chip ${category === c ? "on" : ""}`} onClick={() => setCategory(c)}>{c}</button>
                ))}
              </div>
              <div className="tpl-grid" role="radiogroup" aria-label="Card design">
                {visible.map((t) => (
                  <button type="button" key={t.key} role="radio" aria-checked={card.templateKey === t.key}
                    className={`tpl ${card.templateKey === t.key ? "on" : ""}`} title={t.description}
                    onClick={() => set({ templateKey: t.key })}>
                    <span className="tpl-swatch" style={{ background: `linear-gradient(150deg, ${t.style.bg1}, ${t.style.bg2})`, color: t.style.accent }}>{t.style.glyph}</span>
                    <span className="tpl-name">{t.name}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend>Opening container</legend>
              {peek && (
                <div className="unbox-preview" ref={peekBox} style={{ "--glow": vibeColor(card.vibe), marginBottom: 12 }}>
                  <Container3D type={peek} opened={peekOpen} vibe={card.vibe} />
                  <p className="center small" style={{ margin: "4px 0" }}><strong>{BOXES.find((b) => b.id === peek)?.name}</strong> — {BOXES.find((b) => b.id === peek)?.note}</p>
                  <div className="form-actions" style={{ justifyContent: "center" }}>
                    <button type="button" className="btn btn-quiet" onClick={() => { peekTimers.current.forEach(clearTimeout); setPeekOpen((o) => !o); }}>{peekOpen ? "Close it" : "Open it ✨"}</button>
                    <button type="button" className="btn btn-quiet" onClick={() => playPeek(peek)}>↺ Replay</button>
                    {card.boxStyle === peek
                      ? <span className="badge">✓ Your container</span>
                      : <button type="button" className="btn btn-primary" onClick={() => { set({ boxStyle: peek }); playUnbox(); }}>✓ Use this container</button>}
                  </div>
                </div>
              )}
              <p className="muted small" style={{ margin: "0 0 8px" }}>Tap a container to see it open, then press “Use this container”.</p>
              <div className="box-grid" role="radiogroup" aria-label="Opening container">
                {BOXES.map((b) => (
                  <button type="button" key={b.id} role="radio" aria-checked={card.boxStyle === b.id}
                    className={`box-opt ${card.boxStyle === b.id ? "on" : ""}`}
                    style={peek === b.id && card.boxStyle !== b.id ? { borderColor: "var(--gold, #F59E0B)" } : undefined}
                    onClick={() => playPeek(b.id)}>
                    <strong>{card.boxStyle === b.id ? "✓ " : ""}{b.name}</strong><span>{b.note}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset>
              <legend>Your message</legend>
              <RichEditor value={card.message} onChange={(message) => set({ message })} placeholder="Say what you really want them to remember…" />
            </fieldset>

            <fieldset>
              <legend>Photos & videos <span className="optional">({card.mediaUrls.length}/8)</span></legend>
              <div className="dropzone" onClick={() => fileRef.current?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => { e.preventDefault(); addFiles(e.dataTransfer.files); }}
                role="button" tabIndex={0}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && fileRef.current?.click()}>
                <span aria-hidden="true">📷</span>
                {uploading ? (uploadMsg || "Uploading…") : "Drop photos or videos here, or click to browse"}
                <small>Photos: JPG, PNG, WebP, GIF (big ones are shrunk automatically) · Videos: MP4, WebM, MOV up to 100 MB</small>
              </div>
              <input ref={fileRef} type="file" accept="image/*,video/*" multiple hidden
                onChange={(e) => addFiles(e.target.files)} />
              {mediaErr && mediaErr !== "signin" && <p className="error" role="alert">{mediaErr}</p>}
              {card.mediaUrls.length > 0 && (
                <>
                  <div className="thumbs">
                    {card.mediaUrls.map((u, i) => (
                      <div className="thumb" key={u} draggable
                        onDragStart={() => { dragFrom.current = i; }}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => { e.preventDefault(); e.stopPropagation(); const from = dragFrom.current; dragFrom.current = null; if (from === null || from === i) return; const a = [...card.mediaUrls]; const [m] = a.splice(from, 1); a.splice(i, 0, m); set({ mediaUrls: a }); }}>
                        <span className="thumb-move">
                          <button type="button" aria-label="Move earlier" disabled={i === 0} onClick={() => { const a = [...card.mediaUrls]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; set({ mediaUrls: a }); }}>◀</button>
                          <button type="button" aria-label="Move later" disabled={i === card.mediaUrls.length - 1} onClick={() => { const a = [...card.mediaUrls]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; set({ mediaUrls: a }); }}>▶</button>
                        </span>
                        {isVideoUrl(u) ? <video src={u} muted preload="metadata" /> : <img src={u} alt="" />}
                        <button type="button" aria-label="Remove" onClick={() => set({ mediaUrls: card.mediaUrls.filter((x) => x !== u) })}>✕</button>
                      </div>
                    ))}
                  </div>
                  <small className="muted">Drag photos (or use ◀ ▶) to change their order.</small>
                  <div className="chips small">
                    <button type="button" className={`chip ${card.photoLayout === "polaroid" ? "on" : ""}`} onClick={() => set({ photoLayout: "polaroid" })}>Polaroid slider</button>
                    <button type="button" className={`chip ${card.photoLayout === "grid" ? "on" : ""}`} onClick={() => set({ photoLayout: "grid" })}>Photo grid</button>
                  </div>
                </>
              )}
            </fieldset>

            <fieldset>
              <legend>Background music</legend>
              <div className="chips">
                {MUSIC.map((m) => (
                  <button type="button" key={m.id || "none"} className={`chip ${card.audioUrl === m.id ? "on" : ""}`}
                    onClick={() => { set({ audioUrl: m.id }); setMusicErr(""); m.id ? playMusic(m.id, 0.5) : stopMusic(); }}>
                    {m.name}
                  </button>
                ))}
              </div>
              <label className="yt-label">…or paste a YouTube song link
                <span className="yt-row">
                  <input value={musicUrl} onChange={(e) => setMusicUrl(e.target.value)} placeholder="https://www.youtube.com/watch?v=…" aria-label="YouTube link"
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); applyYouTube(); } }} />
                  <button type="button" className="btn btn-quiet" onClick={applyYouTube}>Use this song</button>
                </span>
              </label>
              {card.audioUrl.startsWith("yt:") && (
                <div className="yt-chosen">
                  <img src={ytThumb(card.audioUrl.slice(3))} alt="" />
                  <div>
                    <b>🎵 YouTube song selected</b>
                    <span className="small">
                      <button type="button" className="link-btn" onClick={() => { setMusicErr(""); playMusic(card.audioUrl, 0.5); }}>Play</button>{" · "}
                      <button type="button" className="link-btn" onClick={stopMusic}>Stop</button>{" · "}
                      <button type="button" className="link-btn" onClick={() => { set({ audioUrl: "" }); stopMusic(); }}>Remove</button>
                    </span>
                  </div>
                </div>
              )}
              {musicErr && <p className="error" role="alert">{musicErr}</p>}
              <small className="muted">The song starts softly when the recipient taps to open (browsers don't allow sound before a tap). It plays through YouTube's own player, so the video must allow embedding.</small>
            </fieldset>

            <fieldset>
              <legend>Secret layer <span className="optional">(optional)</span></legend>
              <div className="chips">
                {[["none", "None"], ["scratch", "Scratch to reveal"], ["cipher", "Cipher lock (riddle)"]].map(([v, l]) => (
                  <button type="button" key={v} className={`chip ${card.secretType === v ? "on" : ""}`} onClick={() => set({ secretType: v })}>{l}</button>
                ))}
              </div>
              {card.secretType !== "none" && (
                <>
                  <label>Secret message
                    <textarea rows={3} maxLength={500} value={card.secretMessage} onChange={(e) => set({ secretMessage: e.target.value })} placeholder="The thing you really wanted to say…" />
                  </label>
                  {card.secretType === "cipher" && (
                    <div className="two-fields">
                      <label>Hint / riddle<input maxLength={120} value={card.secretHint} onChange={(e) => set({ secretHint: e.target.value })} placeholder="Where did we first meet?" /></label>
                      <label>Answer<input maxLength={60} value={card.secretAnswer} onChange={(e) => set({ secretAnswer: e.target.value })} placeholder="Not case sensitive" /></label>
                    </div>
                  )}
                  <small className="muted">
                    {card.secretType === "cipher"
                      ? "A cipher-locked message is only sent to the recipient after they type the right answer."
                      : "Scratch is a visual surprise — the text is delivered with the card, so don't use it for anything truly private."}
                  </small>
                </>
              )}
            </fieldset>

            <fieldset>
              <legend>Background vibe</legend>
              <div className="chips">
                {VIBES.map((v) => (
                  <button type="button" key={v.id} className={`chip vibe ${card.vibe === v.id ? "on" : ""}`} onClick={() => set({ vibe: v.id })}>
                    <i style={{ background: v.color }} />{v.name}
                  </button>
                ))}
                <label className={`chip vibe custom ${/^#/.test(card.vibe) ? "on" : ""}`} title="Pick any colour">
                  <i style={{ background: vibeColor(card.vibe) }} />Custom
                  <input type="color" value={vibeColor(card.vibe)} onChange={(e) => set({ vibe: e.target.value })} aria-label="Custom colour" />
                </label>
              </div>
            </fieldset>

            <fieldset>
              <legend>Font, stickers & delivery</legend>
              <div className="chips" role="group" aria-label="Card font">
                {FONTS.map(([k, n]) => <button type="button" key={k} className={`chip font-${k} ${card.fontKey === k ? "on" : ""}`} onClick={() => set({ fontKey: k })}>{n}</button>)}
              </div>
              <div className="chips" role="group" aria-label="Stickers (up to 8)">
                {STICKERS.map((st) => {
                  const on = card.stickers.includes(st);
                  return <button type="button" key={st} className={`chip sticker ${on ? "on" : ""}`} aria-pressed={on}
                    onClick={() => set({ stickers: on ? card.stickers.filter((x) => x !== st) : card.stickers.length < 8 ? [...card.stickers, st] : card.stickers })}>{st}</button>;
                })}
              </div>
              <div><span className="field-label">Voice note (optional)</span><VoiceRecorder value={card.voiceUrl} onChange={(v) => set({ voiceUrl: v })} ensureUser={ensureUser} /></div>
            </fieldset>

            {error && <p className="error" role="alert">{error}</p>}
            {notice && <p className="notice" role="status">{notice}</p>}

            <div className="form-actions">
              <button className="btn btn-primary btn-lg grow" disabled={Boolean(saving)}>
                {saving === "publish" ? "Sealing…" : id && status !== "draft" ? "Save changes ↗" : "Seal & create card ↗"}
              </button>
              {(!id || status === "draft") && (
                <button type="button" className="btn btn-quiet btn-lg" disabled={Boolean(saving)} onClick={() => save(false)}>
                  {saving === "draft" ? "Saving…" : "Save draft"}
                </button>
              )}
            </div>
          </form>

          <aside className={`preview-column ${showPreview ? "open" : ""}`} aria-label="Live preview">
            <button type="button" className="btn btn-quiet preview-close" onClick={() => setShowPreview(false)}>✕ Close preview</button>
            <div className="tabs" role="tablist">
              <button role="tab" aria-selected={tab === "card"} className={tab === "card" ? "on" : ""} onClick={() => setTab("card")}>Card</button>
              <button role="tab" aria-selected={tab === "box"} className={tab === "box" ? "on" : ""} onClick={() => setTab("box")}>Unboxing</button>
            </div>
            {tab === "card" ? (
              <CardStage card={card} template={template} preview />
            ) : (
              <div className="unbox-preview" style={{ "--glow": vibeColor(card.vibe) }}>
                <Container3D type={card.boxStyle} opened={opened} vibe={card.vibe} />
                <button type="button" className="btn btn-quiet" onClick={() => setOpened((o) => !o)}>{opened ? "Close it" : "Open it ✨"}</button>
              </div>
            )}
            <p className="muted small center">Nothing is published until you press “Seal & create card”.</p>
          </aside>
        </div>
        {!showPreview && <button type="button" className="preview-fab" onClick={() => setShowPreview(true)}>💌 See card</button>}
      </main>
      {shareUrl && <ShareModal url={shareUrl} cardId={shareId} senderName={card.senderName} onClose={() => setShareUrl("")} />}
    </Layout>
  );
}