import { vibeColor } from "../lib/constants.js";

// CSS-3D unboxing containers. Fully controlled: parent passes `opened`.
// Envelopes use a rotating flap + wax seal; boxes are real 3D cuboids with a lifting lid.

function Cuboid({ className = "", children }) {
  return (
    <div className={`cuboid ${className}`}>
      <i className="f" /><i className="b" /><i className="l" /><i className="r" /><i className="t" /><i className="bt" />
      {children}
    </div>
  );
}

/** The memory card waiting inside the container. It stays hidden while closed and rises/appears when opened. */
function MiniCard({ card, mode = "rise" }) {
  return (
    <div className={`mc mc-${mode}`} aria-hidden="true">
      {card?.photo ? <img src={card.photo} alt="" /> : <i>{card?.glyph || "♥"}</i>}
      <small>For</small><b>{card?.name || "you"}</b>
      {card?.text && <p>{card.text}</p>}
      {card?.message && <p>{card.message}</p>}
    </div>
  );
}

function Envelope({ kind, opened, card }) {
  return (
    <div className={`env env-${kind} ${opened ? "is-open" : ""}`}>
      <div className="env-back" />
      <div className="env-letter">{card?.photo ? <img src={card.photo} alt="" /> : <span>{card?.glyph || "♥"}</span>}<small>For</small><b>{card?.name || "you"}</b>{card?.message && <p>{card.message}</p>}</div>
      <div className="env-front" />
      <div className="env-flap">
        <div className="flap-out" />
        <div className="flap-in" />
      </div>
      <div className={`env-seal ${kind === "royal-envelope" ? "wax" : "gold-heart"}`} aria-hidden="true">
        <span>{kind === "royal-envelope" ? "LP" : "♥"}</span>
      </div>
    </div>
  );
}

function GiftBox({ kind, opened, card }) {
  return (
    <div className={`gift gift-${kind} ${opened ? "is-open" : ""}`}>
      <div className="gift-beam" />
      <MiniCard card={card} />
      <div className="gift-scene">
        <Cuboid className="gift-body" />
        <Cuboid className="gift-lid">
          <span className="bow bow-a" /><span className="bow bow-b" />
        </Cuboid>
      </div>
    </div>
  );
}

const SCENES = ["treasure-chest", "stage-curtain", "heart-locket", "love-scroll", "rose-bloom", "love-book", "magic-door", "star-jar"];
const HEART = "M50 88 C12 58 4 34 18 20 C30 8 44 14 50 28 C56 14 70 8 82 20 C96 34 88 58 50 88Z";

/** The eight "scene" containers share one skeleton (parts a–g) and are styled apart in CSS. */
const MINI_MODE = { "treasure-chest": "rise", "rose-bloom": "rise", "star-jar": "rise", "stage-curtain": "fade", "love-book": "fade", "magic-door": "fade", "heart-locket": "fade" };
function Scene({ kind, opened, card }) {
  const heart = (cls) => (
    <svg className={cls} viewBox="0 0 100 100"><path d={HEART} /></svg>
  );
  return (
    <div className={`cx cx-${kind} ${opened ? "is-open" : ""}`}>
      <i className="cx-glow" />
      {MINI_MODE[kind] && <MiniCard card={card} mode={MINI_MODE[kind]} />}
      {kind === "heart-locket" ? (<>{heart("lk lk-l")}{heart("lk lk-r")}<i className="cx-ring" /></>) : (<>
        <i className="cx-a" /><i className="cx-b" /><i className="cx-c" /><i className="cx-d" /><i className="cx-e" /><i className="cx-f" />
      </>)}
      {kind === "star-jar" && ["✦", "✧", "★", "✦", "✧"].map((s, i) => <b key={i} className={`cx-star s${i}`}>{s}</b>)}
      {kind === "love-book" && <b className="cx-title">♥</b>}
      {kind === "rose-bloom" && <b className="cx-core">♥</b>}
    </div>
  );
}

export default function Container3D({ type = "royal-envelope", opened = false, vibe = "rose", card }) {
  const color = vibeColor(vibe);
  const isEnv = type.endsWith("envelope");
  return (
    <div className="container3d" style={{ "--glow": color }} aria-hidden="true">
      <span className="container-halo" />
      {SCENES.includes(type) ? <Scene kind={type} opened={opened} card={card} /> : isEnv ? <Envelope kind={type} opened={opened} card={card} /> : <GiftBox kind={type.replace("-box", "")} opened={opened} card={card} />}
    </div>
  );
}
