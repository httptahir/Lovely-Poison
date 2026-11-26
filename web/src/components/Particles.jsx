import { useEffect, useRef } from "react";

// Lightweight canvas of drifting hearts & sparkles. Pauses when the tab is hidden and
// is disabled entirely for people who prefer reduced motion.
export default function Particles({ count = 36, color = "#E11D48", className = "" }) {
  const ref = useRef(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const ctx = canvas.getContext("2d");
    let w = 0, h = 0, raf;
    // Weaker laptops/phones (<= 4 cores or <= 4 GB RAM) get a lighter version automatically: half the particles, 1x pixels, ~30 fps.
    const weak = (navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4 || window.matchMedia("(pointer: coarse)").matches;
    const dpr = weak ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    if (weak) count = Math.ceil(count / 2);
    let last = 0;

    const resize = () => {
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener("resize", resize);

    const palette = [color, "#F59E0B", "#7C3AED", "#fda4af"];
    const make = (initial) => ({
      x: Math.random() * w,
      y: initial ? Math.random() * h : h + 20,
      r: 2 + Math.random() * 5,
      vy: 0.15 + Math.random() * 0.45,
      vx: (Math.random() - 0.5) * 0.25,
      ph: Math.random() * Math.PI * 2,
      c: palette[Math.floor(Math.random() * palette.length)],
      heart: Math.random() < 0.35
    });
    const ps = Array.from({ length: count }, () => make(true));

    const heart = (x, y, s) => {
      ctx.beginPath();
      ctx.moveTo(x, y + s * 0.35);
      ctx.bezierCurveTo(x - s, y - s * 0.4, x - s * 0.5, y - s, x, y - s * 0.4);
      ctx.bezierCurveTo(x + s * 0.5, y - s, x + s, y - s * 0.4, x, y + s * 0.35);
      ctx.fill();
    };

    const tick = (t) => {
      if (weak && t - last < 33) { raf = requestAnimationFrame(tick); return; }
      last = t;
      ctx.clearRect(0, 0, w, h);
      for (const p of ps) {
        p.y -= p.vy;
        p.x += p.vx + Math.sin(t / 1600 + p.ph) * 0.18;
        if (p.y < -20) Object.assign(p, make(false));
        ctx.globalAlpha = 0.18 + 0.22 * Math.abs(Math.sin(t / 1100 + p.ph));
        ctx.fillStyle = p.c;
        if (p.heart) heart(p.x, p.y, p.r * 1.6);
        else { ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.6, 0, Math.PI * 2); ctx.fill(); }
      }
      raf = requestAnimationFrame(tick);
    };
    const onVis = () => { cancelAnimationFrame(raf); if (!document.hidden) raf = requestAnimationFrame(tick); };
    document.addEventListener("visibilitychange", onVis);
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [count, color]);

  return <canvas ref={ref} className={`particles ${className}`} aria-hidden="true" />;
}