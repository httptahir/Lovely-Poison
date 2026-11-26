import confetti from "canvas-confetti";

const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const COLORS = ["#E11D48", "#F59E0B", "#7C3AED", "#fda4af", "#fcd34d"];

let heartShape;
const hearts = () =>
  (heartShape ||= confetti.shapeFromPath({
    path: "M167 72c19-38 37-56 75-56 42 0 76 33 75 76-2 76-76 151-148 227C95 243 20 168 19 92c-1-43 33-76 75-76 38 0 57 18 73 56z"
  }));

/** Soft burst at a screen position (x,y in 0..1). */
export function burst(x = 0.5, y = 0.6, scale = 1) {
  if (reduced()) return;
  confetti({
    particleCount: Math.round(70 * scale), spread: 75, startVelocity: 38, origin: { x, y },
    colors: COLORS, scalar: 1.1, ticks: 220
  });
  confetti({
    particleCount: Math.round(26 * scale), spread: 100, startVelocity: 26, origin: { x, y },
    colors: COLORS, shapes: [hearts()], scalar: 1.6, ticks: 260
  });
}

/** Big celebratory explosion when a card is unboxed. */
export function grandBurst() {
  if (reduced()) return;
  burst(0.5, 0.55, 1.6);
  setTimeout(() => burst(0.2, 0.7, 1), 250);
  setTimeout(() => burst(0.8, 0.7, 1), 400);
}
