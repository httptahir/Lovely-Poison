import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Rich } from "../lib/rich.jsx";
import { FALLBACK_STYLE } from "../lib/constants.js";
import { burst } from "./confetti.js";
import { api } from "../lib/api.js";
import { isVideoUrl } from "../lib/media.js";

const Media = ({ u, alt = "", ...rest }) => isVideoUrl(u)
  ? <video src={u} controls playsInline preload="metadata" {...rest} />
  : <img src={u} alt={alt} loading="lazy" {...rest} />;

export const styleVars = (style = FALLBACK_STYLE) => ({
  "--t-bg1": style.bg1, "--t-bg2": style.bg2, "--t-accent": style.accent, "--t-text": style.text
});

function PhotoShow({ urls, layout }) {
  const [i, setI] = useState(0);
  useEffect(() => { setI(0); }, [urls.length]);
  useEffect(() => {
    if (layout !== "polaroid" || urls.length < 2 || isVideoUrl(urls[i])) return;
    const t = setInterval(() => setI((n) => (n + 1) % urls.length), 4200);
    return () => clearInterval(t);
  }, [layout, urls.length, i, urls]);

  if (!urls.length) return null;
  if (layout === "grid") {
    return (
      <div className={`photo-grid n${Math.min(urls.length, 4)}`}>
        {urls.map((u) => <Media key={u} u={u} />)}
      </div>
    );
  }
  const go = (d) => setI((n) => (n + d + urls.length) % urls.length);
  return (
    <div className="polaroid-wrap">
      <AnimatePresence mode="wait">
        <motion.figure
          key={urls[i]}
          className="polaroid"
          initial={{ opacity: 0, x: 60, rotate: 6 }}
          animate={{ opacity: 1, x: 0, rotate: (i % 2 ? 2.5 : -2.5) }}
          exit={{ opacity: 0, x: -60, rotate: -6 }}
          transition={{ duration: 0.45, ease: "easeOut" }}
        >
          <Media u={urls[i]} alt={`Memory ${i + 1}`} />
          <figcaption>{i + 1} / {urls.length}</figcaption>
        </motion.figure>
      </AnimatePresence>
      {urls.length > 1 && (
        <div className="polaroid-nav">
          <button type="button" onClick={() => go(-1)} aria-label="Previous photo">‹</button>
          <button type="button" onClick={() => go(1)} aria-label="Next photo">›</button>
        </div>
      )}
    </div>
  );
}

function Decor({ layout }) {
  if (layout === "petals") {
    return (
      <div className="petals" aria-hidden="true">
        {Array.from({ length: 16 }, (_, i) => (
          <i key={i} style={{ left: `${(i * 53 + 7) % 100}%`, animationDelay: `${-((i * 1.3) % 10)}s`, animationDuration: `${7 + ((i * 5) % 6)}s`, fontSize: `${14 + ((i * 7) % 16)}px` }}>❀</i>
        ))}
      </div>
    );
  }
  return <div className="decor" aria-hidden="true"><i className="dc a" /><i className="dc b" /><i className="dc c" /><i className="dc d" /></div>;
}

function Scratch({ text, onDone }) {
  const canvas = useRef(null);
  const moves = useRef(0);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const c = canvas.current;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    const w = c.width = c.clientWidth, h = c.height = c.clientHeight;
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "#b8860b"); g.addColorStop(0.5, "#f7d27a"); g.addColorStop(1, "#b8860b");
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(60,30,0,.55)";
    ctx.font = "600 14px Poppins, sans-serif"; ctx.textAlign = "center";
    ctx.fillText("✦ Scratch to reveal ✦", w / 2, h / 2 + 5);
  }, []);

  const finish = () => {
    if (done) return;
    setDone(true);
    canvas.current.style.opacity = 0;
    burst(0.5, 0.7, 0.5);
    onDone?.();
  };
  const cleared = () => {
    const c = canvas.current;
    const data = c.getContext("2d").getImageData(0, 0, c.width, c.height).data;
    // erased pixels can stick at alpha 1-2 because of rounding, so "almost transparent" counts as scratched
    let clear = 0, total = 0;
    for (let p = 3; p < data.length; p += 64) { total++; if (data[p] < 24) clear++; }
    return clear / total;
  };

  const draw = (e) => {
    if (e.buttons !== 1 && e.pointerType === "mouse") return;
    const c = canvas.current, r = c.getBoundingClientRect(), ctx = c.getContext("2d");
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(e.clientX - r.left, e.clientY - r.top, 20, 0, Math.PI * 2);
    ctx.fill();
    // Check progress while scratching (touch screens may never send a clean "pointer up").
    if (++moves.current % 8 === 0 && cleared() > 0.45) finish();
  };

  return (
    <div className="scratch">
      <p className="scratch-text"><Rich text={text} /></p>
      <canvas
        ref={canvas}
        className="scratch-canvas"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); draw(e); }}
        onPointerMove={draw}
        onPointerUp={() => cleared() > 0.45 && finish()}
        aria-hidden="true"
      />
      {!done && <button type="button" className="btn btn-quiet scratch-skip" onClick={finish}>Reveal instead</button>}
    </div>
  );
}

function Cipher({ hint, onUnlock }) {
  const [answer, setAnswer] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true); setErr("");
    try {
      const secret = await onUnlock(answer);
      setMsg(secret);
      burst(0.5, 0.7, 0.6);
    } catch (cause) { setErr(cause.message); }
    finally { setBusy(false); }
  }

  if (msg !== "") return <p className="secret-open"><Rich text={msg} /></p>;
  return (
    <form className="cipher" onSubmit={submit}>
      <span className="cipher-lock" aria-hidden="true">🔒</span>
      <p className="cipher-hint">{hint ? `Hint: ${hint}` : "A secret is waiting. Solve the hint."}</p>
      <div className="cipher-row">
        <input value={answer} onChange={(e) => setAnswer(e.target.value)} maxLength={60}
          placeholder="Your answer" aria-label="Your answer" required />
        <button className="btn btn-primary" disabled={busy}>{busy ? "…" : "Unlock"}</button>
      </div>
      {err && <p className="error" role="alert">{err}</p>}
    </form>
  );
}

/** The greeting card + optional secret layer. Used by the Studio preview AND the recipient viewer. */
export default function CardStage({ card, template, slug, preview = false, skin }) {
  const style = template?.style || FALLBACK_STYLE;
  const layout = style.layout || "classic";
  const photos = card.mediaUrls || [];
  const hasSecret = card.secretType !== "none" && (preview ? Boolean(card.secretMessage) : card.hasSecret);

  const unlock = async (answer) => {
    if (preview) {
      const norm = (v) => (v || "").trim().toLowerCase().replace(/\s+/g, " ");
      if (!norm(card.secretAnswer)) throw new Error("Preview: type the secret answer in the Studio first (the field next to the hint).");
      if (norm(answer) === norm(card.secretAnswer)) return card.secretMessage;
      throw new Error("Not quite — try again.");
    }
    const d = await api(`/cards/public/${slug}/unlock`, { method: "POST", body: { answer } });
    return d.secretMessage;
  };

  return (
    <div className="stage">
      <article className={`greeting-card lay-${layout} pat-${style.pattern} font-${style.font}${preview ? "" : " anim"}${skin ? ` skin-${skin}` : ""}`} style={styleVars(style)}>
        {!skin && <Decor layout={layout} />}
        {skin === "locket" ? (
          <>
            <div className="locket-body">
              <figure className="lk-photo">
                {photos[0] ? <Media u={photos[0]} /> : <span className="lk-glyph" aria-hidden="true">{style.glyph || "♥"}</span>}
              </figure>
              <div className="lk-text">
                <span className="card-kicker">{card.occasion || "A special moment"}</span>
                <h2>For {card.recipientName || "someone wonderful"}</h2>
                <p className="card-message">{card.message ? <Rich text={card.message} /> : <span className="ghost">Your message will appear here.</span>}</p>
                <p className="card-signature">With love, <b>{card.senderName || "you"}</b></p>
              </div>
            </div>
            {photos.length > 1 && <PhotoShow urls={photos.slice(1)} layout={card.photoLayout} />}
          </>
        ) : (
          <>
            <span className="card-kicker">{card.occasion || "A special moment"}</span>
            <div className="card-glyph" aria-hidden="true">{style.glyph}</div>
            <h2>For {card.recipientName || "someone wonderful"}</h2>
            <p className="card-message">
              {card.message ? <Rich text={card.message} /> : <span className="ghost">Your message will appear here as you write it.</span>}
            </p>
            <PhotoShow urls={photos} layout={card.photoLayout} />
            <p className="card-signature">With love,</p>
            <div className="card-names">
              <span><small>To</small><b>{card.recipientName || "someone wonderful"}</b></span>
              <span><small>From</small><b>{card.senderName || "you"}</b></span>
            </div>
          </>
        )}
      </article>

      {hasSecret && (
        <div className="secret-card" style={styleVars(style)}>
          <span className="eyebrow">A SECRET LAYER</span>
          {card.secretType === "scratch"
            ? <Scratch key={card.secretMessage} text={card.secretMessage} />
            : <Cipher key={card.secretHint + card.secretAnswer} hint={card.secretHint} onUnlock={unlock} />}
        </div>
      )}
    </div>
  );
}
