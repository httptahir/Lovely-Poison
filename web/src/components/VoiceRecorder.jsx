import { useEffect, useRef, useState } from "react";
import { uploadVoice } from "../lib/api.js";

const MAX_SECONDS = 90;

/** Record a short voice note in the browser (works on Chrome/Edge/Firefox/Safari, phones and desktops). */
export default function VoiceRecorder({ value, onChange, ensureUser }) {
  const [state, setState] = useState("idle"); // idle | recording | uploading
  const [secs, setSecs] = useState(0);
  const [err, setErr] = useState("");
  const rec = useRef(null), chunks = useRef([]), timer = useRef(null), stream = useRef(null);
  const supported = typeof window !== "undefined" && "MediaRecorder" in window && navigator.mediaDevices?.getUserMedia;

  useEffect(() => () => { clearInterval(timer.current); stream.current?.getTracks().forEach((t) => t.stop()); }, []);

  async function start() {
    setErr("");
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      return setErr(e?.name === "NotFoundError"
        ? "No microphone was found on this device. You can upload an audio file instead (below)."
        : "The browser blocked the microphone. Click the lock icon next to the address bar → Microphone → Allow, then press Record again. Or upload an audio file below.");
    }
    chunks.current = [];
    const mr = new MediaRecorder(stream.current);
    rec.current = mr;
    mr.ondataavailable = (e) => e.data.size && chunks.current.push(e.data);
    mr.onstop = async () => {
      clearInterval(timer.current);
      stream.current?.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks.current, { type: mr.mimeType || "audio/webm" });
      if (blob.size < 500) { setState("idle"); return setErr("Nothing was recorded. Try again."); }
      setState("uploading");
      try { await ensureUser?.(); const d = await uploadVoice(blob); onChange(d.url); setState("idle"); }
      catch (e) { setErr(e.message); setState("idle"); }
    };
    mr.start();
    setSecs(0); setState("recording");
    timer.current = setInterval(() => setSecs((s) => { if (s + 1 >= MAX_SECONDS) mr.state === "recording" && mr.stop(); return s + 1; }), 1000);
  }
  async function pickFile(e) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (f.size > 3 * 1024 * 1024) return setErr("That audio file is over 3 MB. Pick a shorter one.");
    setErr(""); setState("uploading");
    try { await ensureUser?.(); const d = await uploadVoice(f); onChange(d.url); } catch (x) { setErr(x.message); }
    setState("idle");
  }
  const stop = () => rec.current?.state === "recording" && rec.current.stop();

  const fileBtn = state === "idle" && (
    <label className="btn btn-quiet" style={{ cursor: "pointer" }}>📁 Upload an audio file
      <input type="file" accept="audio/*" hidden onChange={pickFile} />
    </label>
  );
  if (!supported) return <div className="voice"><p className="muted small">Recording isn't supported by this browser — you can upload an audio file instead.</p>{fileBtn}{err && <p className="error" role="alert">{err}</p>}</div>;
  return (
    <div className="voice">
      {value && state === "idle" && (
        <div className="voice-have">
          <audio src={value} controls preload="metadata" />
          <button type="button" className="btn btn-quiet" onClick={() => onChange("")}>Remove</button>
        </div>
      )}
      {state === "idle" && <button type="button" className="btn btn-quiet" onClick={start}>🎙 {value ? "Record again" : "Record a voice note"}</button>}
      {fileBtn}
      {state === "recording" && <button type="button" className="btn btn-primary rec" onClick={stop}>⏹ Stop · {secs}s / {MAX_SECONDS}s</button>}
      {state === "uploading" && <span className="muted" role="status">Saving voice note…</span>}
      {err && <p className="error" role="alert">{err}</p>}
    </div>
  );
}