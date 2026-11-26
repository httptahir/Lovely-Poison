import { useEffect, useRef, useState } from "react";

export default function PhotoShow({ photos = [], layout = "polaroid" }) {
  const [i, setI] = useState(0);
  const start = useRef(null);
  const n = photos.length;

  useEffect(() => { if (i >= n) setI(0); }, [n, i]);
  useEffect(() => {
    if (layout !== "polaroid" || n < 2) return;
    const t = setInterval(() => setI((x) => (x + 1) % n), 4500);
    return () => clearInterval(t);
  }, [layout, n]);

  if (!n) return null;
  const go = (d) => setI((x) => (x + d + n) % n);

  if (layout === "grid") {
    return (
      <div className={`photo-grid g${Math.min(n, 4)}`}>
        {photos.map((src, k) => (
          <a key={src + k} href={src} target="_blank" rel="noopener noreferrer"><img src={src} alt={`Memory ${k + 1}`} loading="lazy" /></a>
        ))}
      </div>
    );
  }

  return (
    <div
      className="polaroids"
      onPointerDown={(e) => (start.current = e.clientX)}
      onPointerUp={(e) => {
        if (start.current == null) return;
        const dx = e.clientX - start.current; start.current = null;
        if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
      }}
    >
      {photos.map((src, k) => {
        const off = (k - i + n) % n;
        const hidden = off > 2 && off < n - 0;
        return (
          <figure
            key={src + k}
            className="polaroid"
            style={{
              zIndex: n - off,
              opacity: off === 0 ? 1 : off < 3 ? 0.9 : 0,
              pointerEvents: off === 0 ? "auto" : "none",
              transform: off === 0
                ? "translateX(0) rotate(-1.5deg) scale(1)"
                : `translateX(${off * 14}px) translateY(${off * 6}px) rotate(${off % 2 ? 4 : -5}deg) scale(${1 - off * 0.05})`,
              visibility: hidden ? "hidden" : "visible"
            }}
          >
            <img src={src} alt={`Memory ${k + 1}`} draggable="false" />
            <figcaption>{k + 1} / {n}</figcaption>
          </figure>
        );
      })}
      {n > 1 && (
        <>
          <button type="button" className="pol-btn prev" onClick={() => go(-1)} aria-label="Previous photo">‹</button>
          <button type="button" className="pol-btn next" onClick={() => go(1)} aria-label="Next photo">›</button>
        </>
      )}
    </div>
  );
}
