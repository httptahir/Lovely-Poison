// Dependency-free canvas confetti + heart burst (60fps requestAnimationFrame).
const COLORS = ["#E11D48", "#F59E0B", "#7C3AED", "#FB7185", "#FDE68A", "#C084FC", "#FFFFFF"];

export function burst({ x = innerWidth / 2, y = innerHeight / 2, count = 170, power = 1 } = {}) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const canvas = document.createElement("canvas");
  const dpr = Math.min(devicePixelRatio || 1, 2);
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  Object.assign(canvas.style, { position: "fixed", inset: 0, width: "100%", height: "100%", pointerEvents: "none", zIndex: 9999 });
  document.body.appendChild(canvas);
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);

  const parts = Array.from({ length: count }, (_, i) => {
    const a = Math.random() * Math.PI * 2;
    const v = (4 + Math.random() * 11) * power;
    return {
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 5 * power,
      size: 5 + Math.random() * 7, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3,
      color: COLORS[i % COLORS.length], heart: i % 5 === 0, life: 1
    };
  });

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(2, (now - last) / 16.67);
    last = now;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    let alive = 0;
    for (const p of parts) {
      p.vy += 0.22 * dt; p.vx *= 0.992; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
      p.life -= 0.0075 * dt;
      if (p.life <= 0 || p.y > innerHeight + 30) continue;
      alive++;
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life * 1.6));
      ctx.translate(p.x, p.y); ctx.rotate(p.rot); ctx.fillStyle = p.color;
      if (p.heart) {
        ctx.font = `${p.size * 2}px serif`; ctx.textAlign = "center"; ctx.fillText("♥", 0, 0);
      } else {
        ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      }
      ctx.restore();
    }
    if (alive) requestAnimationFrame(frame);
    else canvas.remove();
  }
  requestAnimationFrame(frame);
}
