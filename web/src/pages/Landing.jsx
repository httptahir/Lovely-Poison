import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import Layout from "../components/Layout.jsx";
import Container3D from "../components/Container3D.jsx";
import { api } from "../lib/api.js";
import { BOXES, OCCASIONS, OCCASION_ICONS } from "../lib/constants.js";

const BLURBS = {
  Birthday: "Candles, confetti and a wish that lands.",
  Love: "Say the thing you always almost say.",
  Wedding: "Vows and blessings in gold and ivory.",
  Friendship: "For the one who always stayed.",
  Anniversary: "Another chapter of 'us'.",
  "Dark Romance": "Velvet shadows and a rose-red heart.",
  "Custom Secret": "Any moment. Any feeling. A locked surprise."
};

export default function Landing() {
  const [heroOpen, setHeroOpen] = useState(false);
  const rail = useRef(null);

  useEffect(() => {
    const t = setInterval(() => setHeroOpen((o) => !o), 3800);
    return () => clearInterval(t);
  }, []);

  const scroll = (d) => rail.current?.scrollBy({ left: d * 320, behavior: "smooth" });

  return (
    <Layout>
      <main>
        <section className="hero container">
          <motion.div className="hero-copy" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7 }}>
            <p className="eyebrow">🖤 DANGEROUSLY ADDICTIVE DIGITAL SURPRISES</p>
            <h1>A little magic,<br /><em>just for them.</em></h1>
            <p className="lead">
              Write something personal. Seal it in a velvet envelope or a gift box.
              Add photos, music and a secret only they can unlock — then share one private link.
            </p>
            <div className="hero-actions">
              <Link className="btn btn-primary btn-lg" to="/studio">Design your card ↗</Link>
              <a className="btn btn-quiet btn-lg" href="#how-it-works">How it works</a>
            </div>
          </motion.div>

          <div className="hero-visual" onMouseEnter={() => setHeroOpen(true)} onMouseLeave={() => setHeroOpen(false)}>
            <span className="glow glow-one" /><span className="glow glow-two" />
            <Container3D type="royal-envelope" opened={heroOpen} vibe="rose" />
            <span className="visual-caption">Something lovely is inside.</span>
          </div>
        </section>

        <section className="section container" aria-labelledby="occ-h">
          <div className="section-head">
            <div><p className="eyebrow">MAKE IT YOURS</p><h2 id="occ-h">Choose the feeling.</h2></div>
            <div className="rail-btns">
              <button onClick={() => scroll(-1)} aria-label="Scroll left">‹</button>
              <button onClick={() => scroll(1)} aria-label="Scroll right">›</button>
            </div>
          </div>
          <div className="rail" ref={rail}>
            {OCCASIONS.map((o, i) => (
              <Link key={o} className="occasion-tile" to={`/studio?occasion=${encodeURIComponent(o)}`}>
                <span className="tile-icon" aria-hidden="true">{OCCASION_ICONS[i]}</span>
                <span className="tile-name">{o}</span>
                <span className="tile-blurb">{BLURBS[o]}</span>
                <span className="tile-arrow" aria-hidden="true">↗</span>
              </Link>
            ))}
          </div>
        </section>

        <section className="section container">
          <p className="eyebrow">CHOOSE HOW IT OPENS</p>
          <h2>Five ways to unwrap a feeling.</h2>
          <div className="box-showcase">
            {BOXES.map((b) => <Showcase key={b.id} box={b} />)}
          </div>
        </section>

        <section className="section container" id="how-it-works">
          <p className="eyebrow">THREE SMALL STEPS</p>
          <h2>Easy to make. Hard to forget.</h2>
          <div className="step-grid">
            <div><b>01</b><h3>Write</h3><p>Pick one of 24 designs, add names, your words, photos and a song.</p></div>
            <div><b>02</b><h3>Seal</h3><p>Choose an envelope or gift box. Hide a secret behind a scratch-off or a riddle.</p></div>
            <div><b>03</b><h3>Share</h3><p>Copy the private link or send it on WhatsApp — then watch it get opened.</p></div>
          </div>
          <div className="cta-band">
            <h3>Ready to send something unforgettable?</h3>
            <Link className="btn btn-primary btn-lg" to="/studio">Create your card ↗</Link>
          </div>
        </section>
      </main>
    </Layout>
  );
}

function Showcase({ box }) {
  const [open, setOpen] = useState(false);
  // Only draw the heavy 3D box while it is (nearly) on screen — keeps scrolling smooth.
  const ref = useRef(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") { setSeen(true); return; }
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { rootMargin: "120px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <button className="showcase" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onClick={() => setOpen((o) => !o)}>
      <div className="showcase-stage" ref={ref}><div className="showcase-scene">{seen && <Container3D type={box.id} opened={open} vibe="rose" />}</div></div>
      <strong>{box.name}</strong>
      <span>{box.note}</span>
    </button>
  );
}