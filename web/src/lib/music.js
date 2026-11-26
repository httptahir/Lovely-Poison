// Romantic ambient music generated live with the Web Audio API — no audio files,
// no copyright issues. Custom audio (uploaded / URL) is played with a normal <audio> element.
const PRESETS = {
  velvet: { tempo: 56, wave: "sine", chords: [[220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7], [164.8, 207.7, 246.9]] },
  golden: { tempo: 72, wave: "triangle", chords: [[261.6, 329.6, 392], [196, 246.9, 293.7], [220, 261.6, 329.6], [174.6, 220, 261.6]] },
  moonlit: { tempo: 60, wave: "sine", chords: [[246.9, 293.7, 370], [220, 277.2, 329.6], [196, 246.9, 311.1], [207.7, 261.6, 311.1]] }
};

let ctx, master, timer, audioEl, ytFrame;

// ───────── YouTube (hidden embedded player — plays only after the viewer's tap) ─────────
function ytCommand(func, args = []) {
  ytFrame?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), "*");
}
function startYouTube(id, volume) {
  const f = document.createElement("iframe");
  f.src = `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&loop=1&playlist=${id}&controls=1&playsinline=1&modestbranding=1&rel=0&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;
  f.allow = "autoplay; encrypted-media";
  f.referrerPolicy = "strict-origin-when-cross-origin"; // YouTube refuses to play (error 153) when no referrer is sent
  f.title = "Background music";
  f.tabIndex = -1;
  f.setAttribute("aria-hidden", "true");
  // A visible (small) player: YouTube requires embeds to be on screen, and it shows its own message if a video can't be embedded.
  f.className = "yt-mini";
  f.title = "Background music (YouTube)";
  f.removeAttribute("aria-hidden"); f.tabIndex = 0;
  f.addEventListener("load", () => {
    f.contentWindow?.postMessage(JSON.stringify({ event: "listening" }), "*");
    // Ask the player to start explicitly (some browsers ignore the autoplay flag), then set the volume.
    for (const ms of [400, 1500, 3500]) setTimeout(() => { ytCommand("playVideo"); ytCommand("unMute"); ytCommand("setVolume", [Math.round(volume * 100)]); }, ms);
  });
  document.body.appendChild(f);
  ytFrame = f;
}
// The player reports videos that forbid embedding; tell the UI so it can ask for another song.
if (typeof window !== "undefined") {
  window.addEventListener("message", (e) => {
    if (!/youtube(-nocookie)?\.com$/.test(new URL(e.origin).hostname)) return;
    try {
      const d = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      if (d?.event === "onError") window.dispatchEvent(new CustomEvent("lp-music-error"));
    } catch { /* not a player message */ }
  });
}

function stopSynth() {
  clearInterval(timer);
  timer = null;
  if (master && ctx) {
    const g = master;
    g.gain.cancelScheduledValues(ctx.currentTime);
    g.gain.setTargetAtTime(0, ctx.currentTime, 0.4);
    setTimeout(() => { try { g.disconnect(); } catch { /* already gone */ } }, 1500);
    master = null;
  }
}

function startSynth(name, volume) {
  const preset = PRESETS[name];
  if (!preset) return;
  ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
  ctx.resume?.();
  master = ctx.createGain();
  master.gain.value = 0;
  master.gain.setTargetAtTime(volume * 0.5, ctx.currentTime, 1.2);
  master.connect(ctx.destination);

  const beat = 60 / preset.tempo;
  let step = 0;
  const play = () => {
    if (!master) return;
    const chord = preset.chords[step % preset.chords.length];
    const t = ctx.currentTime;
    chord.forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = preset.wave;
      o.frequency.value = f;
      o.detune.value = (i - 1) * 4;
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.16, t + beat * 1.2);
      g.gain.linearRampToValueAtTime(0, t + beat * 4.2);
      o.connect(g).connect(master);
      o.start(t);
      o.stop(t + beat * 4.3);
    });
    // soft arpeggio sparkle
    chord.forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = f * 2;
      const at = t + beat * (1 + i * 0.75);
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.05, at + 0.05);
      g.gain.exponentialRampToValueAtTime(0.0001, at + beat * 1.6);
      o.connect(g).connect(master);
      o.start(at);
      o.stop(at + beat * 1.7);
    });
    step++;
  };
  play();
  timer = setInterval(play, beat * 4000);
}

export function stopMusic() {
  stopSynth();
  if (audioEl) { audioEl.pause(); audioEl = null; }
  if (ytFrame) { ytFrame.remove(); ytFrame = null; }
}

/** Must be called from a user gesture (tap/click) so browsers allow sound. */
export function playMusic(value, volume = 0.5) {
  stopMusic();
  if (!value) return;
  if (value.startsWith("preset:")) return startSynth(value.slice(7), volume);
  if (value.startsWith("yt:")) return startYouTube(value.slice(3), volume);
  audioEl = new Audio(value);
  audioEl.loop = true;
  audioEl.volume = volume;
  audioEl.play().catch(() => { /* blocked or unreadable — the viewer shows a tap-to-play button */ });
}

/** True when sound is actually coming out (so the viewer can offer a "tap to play" button if the browser blocked it). */
export function musicIsPlaying() {
  if (ytFrame) return true;
  if (audioEl) return !audioEl.paused;
  if (master && ctx) return ctx.state === "running";
  return false;
}

export function setVolume(volume) {
  if (master && ctx) master.gain.setTargetAtTime(volume * 0.5, ctx.currentTime, 0.1);
  if (audioEl) audioEl.volume = volume;
  if (ytFrame) {
    if (volume === 0) ytCommand("mute");
    else { ytCommand("unMute"); ytCommand("setVolume", [Math.round(volume * 100)]); }
  }
}