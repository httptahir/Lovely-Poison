import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import Particles from "../components/Particles.jsx";
import Container3D from "../components/Container3D.jsx";
import CardStage from "../components/CardStage.jsx";
import { Monogram } from "../components/Brand.jsx";
import { grandBurst } from "../components/confetti.js";
import { api } from "../lib/api.js";
import { useTemplates } from "../lib/useTemplates.js";
import { musicIsPlaying, playMusic, setVolume, stopMusic } from "../lib/music.js";
import { vibeColor } from "../lib/constants.js";
import { isVideoUrl } from "../lib/media.js";

/** Love Scroll: the parchment itself unrolls and carries the card (text + photos) on its surface. */
function ScrollReveal({ children }) {
  const [done, setDone] = useState(false);
  return (
    <div className="scroll-wrap">
      <span className="scroll-rod" />
      <motion.div className="scroll-sheet" style={{ overflow: done ? "visible" : "hidden" }}
        initial={{ height: 0 }} animate={{ height: "auto" }} transition={{ duration: 2, ease: [0.3, 0.7, 0.2, 1] }}
        onAnimationComplete={() => setDone(true)}>
        {children}
      </motion.div>
      <motion.span className="scroll-rod" initial={{ y: -20 }} animate={{ y: 0 }} transition={{ duration: 2, ease: [0.3, 0.7, 0.2, 1] }} />
    </div>
  );
}

/** Heart Locket: two golden halves swing open; photo sits in the left half, the message in the right. */
function LocketReveal({ children }) {
  const cover = (side) => ({ initial: { rotateY: 0 }, animate: { rotateY: side * 165 }, transition: { delay: 0.35, duration: 1.4, ease: [0.3, 0.8, 0.3, 1] } });
  return (
    <div className="locket-wrap">
      <motion.i className="lk-cover lk-cover-l" {...cover(-1)} />
      <motion.i className="lk-cover lk-cover-r" {...cover(1)} />
      {children}
    </div>
  );
}

function Locked({ card, onReady }) {
  const offset = useMemo(() => new Date(card.serverNow).getTime() - Date.now(), [card.serverNow]);
  const target = new Date(card.openAt).getTime();
  const [left, setLeft] = useState(Math.max(0, target - (Date.now() + offset)));
  useEffect(() => {
    const t = setInterval(() => {
      const l = target - (Date.now() + offset);
      setLeft(Math.max(0, l));
      if (l <= 0) { clearInterval(t); onReady(); }
    }, 1000);
    return () => clearInterval(t);
  }, [target, offset, onReady]);
  const s = Math.ceil(left / 1000), d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return (
    <div className="viewer-msg locked" role="status">
      <div className="locked-icon" aria-hidden="true">🔒</div>
      <h1>A surprise for {card.recipientName}</h1>
      <p className="muted">{card.senderName ? `${card.senderName} has` : "Someone has"} sent you a {card.occasion} card. It opens on {new Date(card.openAt).toLocaleString()}.</p>
      <div className="countdown" aria-live="off">
        {[[d, "days"], [h, "hours"], [m, "min"], [sec, "sec"]].map(([v, l]) => <div key={l}><b>{String(v).padStart(2, "0")}</b><span>{l}</span></div>)}
      </div>
    </div>
  );
}

function ReactBar({ slug }) {
  const [msg, setMsg] = useState("");
  const [reply, setReply] = useState("");
  const [done, setDone] = useState(false);
  async function send(emoji) {
    try { const d = await api(`/cards/public/${slug}/react`, { method: "POST", body: { emoji, reply: reply || undefined } }); setMsg(d.message); setDone(true); }
    catch (e) { setMsg(e.message); }
  }
  return (
    <div className="react-bar center">
      {!done && <input value={reply} maxLength={200} onChange={(e) => setReply(e.target.value)} placeholder="Write a short reply (optional)" aria-label="Reply" />}
      {!done && <div className="react-emojis">{["❤️", "😍", "🥹", "😂", "🔥", "🙏"].map((e) => <button key={e} type="button" onClick={() => send(e)} aria-label={`React ${e}`}>{e}</button>)}</div>}
      {msg && <p className="small" role="status">{msg}</p>}
    </div>
  );
}

export default function Viewer() {
  const { slug } = useParams();
  const templates = useTemplates();
  const [card, setCard] = useState(null);
  const [error, setError] = useState(null);
  const [phase, setPhase] = useState("closed"); // closed → opening → revealed
  const [muted, setMuted] = useState(false);
  const [opens, setOpens] = useState(null);
  const [reporting, setReporting] = useState(false);
  const [more, setMore] = useState(false);
  const [reportMsg, setReportMsg] = useState("");
  const timers = useRef([]);

  useEffect(() => {
    let live = true;
    api(`/cards/public/${slug}`)
      .then((d) => live && setCard(d))
      .catch((e) => live && setError({ message: e.message, status: e.status }));
    return () => { live = false; };
  }, [slug]);

  useEffect(() => () => { timers.current.forEach(clearTimeout); stopMusic(); }, []);
  const [needTap, setNeedTap] = useState(false);
  // A YouTube song that forbids embedding can't play for the recipient → fall back to a built-in song so there is always music.
  useEffect(() => {
    const f = () => { playMusic("preset:velvet", 0.45); setNeedTap(false); };
    window.addEventListener("lp-music-error", f);
    return () => window.removeEventListener("lp-music-error", f);
  }, []);

  const template = useMemo(() => templates.find((t) => t.key === card?.templateKey), [templates, card]);
  const vibe = { color: vibeColor(card?.vibe) };
  const integrated = card?.boxStyle === "love-scroll" ? "scroll" : card?.boxStyle === "heart-locket" ? "locket" : null;
  const mini = card ? {
    name: card.recipientName, glyph: template?.style?.glyph,
    text: (card.message || "").replace(/[*_#>~`\[\]]/g, "").replace(/\s+/g, " ").trim().slice(0, 90), message: (card.message || "").replace(/[*_#]/g, "").slice(0, 90),
    photo: (card.mediaUrls || []).find((u) => !isVideoUrl(u))
  } : null;

  function open() {
    if (phase !== "closed") return;
    setPhase("opening");
    if (card.audioUrl) {
      playMusic(card.audioUrl, 0.45); // user gesture → allowed to play
      setTimeout(() => { if (!musicIsPlaying()) setNeedTap(true); }, 1500); // browser blocked it? → show a tap-to-play button
    }
    api(`/cards/public/${slug}/open`, { method: "POST" }).then((d) => setOpens(d.opens)).catch(() => {});
    timers.current.push(setTimeout(grandBurst, integrated ? 900 : 1500));
    timers.current.push(setTimeout(() => setPhase("revealed"), integrated ? 1700 : 3000));
  }

  function toggleMute() {
    setMuted((m) => { setVolume(m ? 0.45 : 0); return !m; });
  }

  async function report(e) {
    e.preventDefault();
    const reason = new FormData(e.currentTarget).get("reason");
    try {
      const d = await api(`/cards/public/${slug}/report`, { method: "POST", body: { reason } });
      setReportMsg(d.message);
    } catch (c) { setReportMsg(c.message); }
  }

  return (
    <div className="viewer" style={{ "--glow": vibe.color }}>
      <Particles count={46} color={vibe.color} />
      <header className="viewer-top">
        <Link to="/" className="viewer-brand" aria-label="Lovely Poison"><Monogram size={34} /><span>Lovely Poison</span></Link>
        {card?.audioUrl && phase !== "closed" && needTap && (
          <button className="btn btn-primary" onClick={() => { playMusic(card.audioUrl, 0.45); setMuted(false); setNeedTap(false); }}>🎵 Tap to play the song</button>
        )}
        {card?.audioUrl && phase !== "closed" && (
          <button className="icon-btn" onClick={toggleMute} aria-label={muted ? "Unmute music" : "Mute music"}>{muted ? "🔇" : "🔊"}</button>
        )}
      </header>

      <main className="viewer-main" data-font={card?.fontKey || "classic"}>
        {error ? (
          <div className="viewer-msg" role="alert">
            <h1>{error.status === 423 ? "Almost ready…" : "Card not found"}</h1>
            <p className="muted">{error.message}</p>
            <Link className="btn btn-primary" to="/">Go home</Link>
          </div>
        ) : !card ? (
          <p className="viewer-msg" role="status">Opening your card…</p>
        ) : card.locked ? (
          <Locked card={card} onReady={() => { setCard(null); api(`/cards/public/${slug}`).then(setCard).catch((e) => setError(e)); }} />
        ) : (
          <>
            <AnimatePresence mode="wait">
              {phase !== "revealed" ? (
                <motion.section key="closed" className="viewer-intro" exit={{ opacity: 0, scale: 1.06 }} transition={{ duration: 0.35 }}>
                  <p className="eyebrow">A NOTE FROM {card.senderName.toUpperCase()}</p>
                  <h1>Something lovely<br /><em>is waiting for {card.recipientName}.</em></h1>
                  <button type="button" className="container-btn" onClick={open} disabled={phase !== "closed"}
                    aria-label={`Open the card for ${card.recipientName}`}>
                    <Container3D type={card.boxStyle} opened={phase === "opening"} vibe={card.vibe} card={mini} />
                  </button>
                  <p className="tap-hint">{phase === "closed" ? "Tap to open" : "✦ ✦ ✦"}</p>
                </motion.section>
              ) : (
                <motion.section key="open" className="viewer-card"
                  initial={integrated ? { opacity: 0 } : { opacity: 0, scale: 0.3, y: 90 }}
                  animate={integrated ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
                  transition={integrated ? { duration: 0.3 } : { type: "spring", stiffness: 90, damping: 15 }}>
                  {integrated === "scroll" ? <ScrollReveal><CardStage card={card} template={template} slug={slug} skin="scroll" /></ScrollReveal>
                    : integrated === "locket" ? <LocketReveal><CardStage card={card} template={template} slug={slug} skin="locket" /></LocketReveal>
                    : <CardStage card={card} template={template} slug={slug} />}
                  {(card.mediaUrls || []).length > 0 && (
                    <div className="center more-row">
                      <button type="button" className="btn btn-primary" onClick={() => setMore((m) => !m)} aria-expanded={more}>
                        {more ? "Hide" : "More"} · {card.mediaUrls.length} {card.mediaUrls.some(isVideoUrl) ? "photos & videos" : card.mediaUrls.length === 1 ? "photo" : "photos"}
                      </button>
                    </div>
                  )}
                  {more && (
                    <div className="more-gallery" role="region" aria-label="All photos and videos">
                      {card.mediaUrls.map((u) => isVideoUrl(u)
                        ? <video key={u} src={u} controls playsInline preload="metadata" />
                        : <a key={u} href={u} target="_blank" rel="noopener noreferrer"><img src={u} alt="" loading="lazy" /></a>)}
                    </div>
                  )}
                  {card.stickers?.length > 0 && <div className="stickers" aria-hidden="true">{card.stickers.map((st, i) => <span key={i} style={{ "--i": i }}>{st}</span>)}</div>}
                  {card.voiceUrl && <div className="voice-play center"><span className="small">🎙 A voice note for you</span><audio src={card.voiceUrl} controls preload="none" /></div>}
                  <ReactBar slug={slug} />
                  <div className="center small">
                    {reportMsg ? <span className="muted">{reportMsg}</span> : reporting ? (
                      <form className="report" onSubmit={report}>
                        <input name="reason" required minLength={3} maxLength={150} placeholder="What's wrong with this card?" aria-label="Reason" />
                        <button className="btn btn-quiet">Send report</button>
                      </form>
                    ) : <button className="link-btn" onClick={() => setReporting(true)}>Report this card</button>}
                  </div>
                  <Link className="btn btn-primary center-btn" to="/studio">Send your own card ↗</Link>
                </motion.section>
              )}
            </AnimatePresence>
          </>
        )}
      </main>
    </div>
  );
}