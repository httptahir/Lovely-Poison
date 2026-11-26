import { useMemo } from "react";
import { DEFAULT_STYLE } from "../lib/constants.js";

const SYMBOLS = { hearts: ["♥", "♡"], stars: ["✦", "✧", "·"], petals: ["❀", "✿", "❁"], confetti: ["■", "●", "▲", "◆"] };

function Pattern({ kind }) {
  const items = useMemo(() => {
    const set = SYMBOLS[kind];
    if (!set) return [];
    return Array.from({ length: 16 }, (_, i) => ({
      s: set[i % set.length],
      left: (i * 37 + 11) % 100,
      size: 10 + ((i * 7) % 16),
      delay: -((i * 1.7) % 12),
      dur: 9 + ((i * 3) % 8)
    }));
  }, [kind]);
  return (
    <div className="cf-pattern" aria-hidden="true">
      {items.map((p, i) => (
        <span key={i} style={{ left: `${p.left}%`, fontSize: p.size, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s` }}>{p.s}</span>
      ))}
    </div>
  );
}

export default function CardFace({ card }) {
  const st = card.templateStyle || DEFAULT_STYLE;
  const vars = { "--bg1": st.bg[0], "--bg2": st.bg[1], "--accent": st.accent, "--ctext": st.text };
  return (
    <article className={`cardface font-${st.font}`} style={vars}>
      <Pattern kind={st.pattern} />
      <span className="cf-kicker">{card.occasion || "A special moment"}</span>
      <div className="cf-icon" aria-hidden="true">{st.icon}</div>
      <h2>For {card.recipientName || "someone wonderful"}</h2>
      <p className="cf-msg">{card.message || "Your message will appear here as you write it…"}</p>
      <p className="cf-sign">With love, {card.senderName || "you"}</p>
    </article>
  );
}
