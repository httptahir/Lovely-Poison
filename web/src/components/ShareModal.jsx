import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { api } from "../lib/api.js";

export default function ShareModal({ url, senderName, cardId, onClose }) {
  const [mail, setMail] = useState("");
  const [phone, setPhone] = useState("");
  const [sendMsg, setSendMsg] = useState(null); // { ok, text }
  const [busy, setBusy] = useState(false);
  const track = (channel, target) => cardId ? api(`/cards/${cardId}/share`, { method: "POST", body: target ? { channel, target } : { channel } }).catch(() => {}) : null;
  const [copied, setCopied] = useState(false);
  const [hint, setHint] = useState("");
  const input = useRef(null);
  const closeRef = useRef(null);
  const [qr, setQr] = useState("");
  useEffect(() => { QRCode.toDataURL(url, { margin: 1, width: 180, color: { dark: "#0f172a", light: "#ffffff" } }).then(setQr).catch(() => {}); }, [url]);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      input.current?.select();
      document.execCommand?.("copy");
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2200);
  }

  async function sendEmail(e) {
    e.preventDefault();
    setBusy(true); setSendMsg(null);
    try { await api(`/cards/${cardId}/share`, { method: "POST", body: { channel: "email", target: mail } }); setSendMsg({ ok: true, text: `Sent to ${mail} ✓` }); setMail(""); }
    catch (err) { setSendMsg({ ok: false, text: err.message }); }
    finally { setBusy(false); }
  }
  async function sendWhatsApp(e) {
    e.preventDefault();
    setBusy(true); setSendMsg(null);
    try {
      const d = await api(`/cards/${cardId}/share`, { method: "POST", body: { channel: "whatsapp", target: phone } });
      const num = phone.replace(/[^0-9]/g, "");
      window.open(`https://wa.me/${num}?text=${encodeURIComponent(`${senderName ? senderName + " sent" : "Someone sent"} you a Lovely Poison surprise 💌 ${d.link}`)}`, "_blank", "noopener");
      setSendMsg({ ok: true, text: "WhatsApp opened — press send there." });
    } catch (err) { setSendMsg({ ok: false, text: err.message }); }
    finally { setBusy(false); }
  }

  const wa = `https://api.whatsapp.com/send?text=${encodeURIComponent(
    `${senderName ? senderName + " sent" : "Someone sent"} you a Lovely Poison surprise 💌 Open it here: ${url}`
  )}`;

  const msg = `${senderName ? senderName + " sent" : "Someone sent"} you a Lovely Poison surprise 💌`;
  const u = encodeURIComponent(url), m = encodeURIComponent(msg);
  const targets = [
    ["WhatsApp", wa, "#25d366"],
    ["Facebook", `https://www.facebook.com/sharer/sharer.php?u=${u}`, "#1877f2"],
    ["Messenger", `https://www.facebook.com/dialog/send?link=${u}&app_id=966242223397117&redirect_uri=${u}`, "#0a7cff"],
    ["X / Twitter", `https://twitter.com/intent/tweet?text=${m}&url=${u}`, "#111"],
    ["LinkedIn", `https://www.linkedin.com/sharing/share-offsite/?url=${u}`, "#0a66c2"],
    ["Telegram", `https://t.me/share/url?url=${u}&text=${m}`, "#229ed9"],
    ["Snapchat", `https://www.snapchat.com/scan?attachmentUrl=${u}`, "#c9a800"],
    ["Pinterest", `https://pinterest.com/pin/create/button/?url=${u}&description=${m}`, "#e60023"],
    ["Reddit", `https://www.reddit.com/submit?url=${u}&title=${m}`, "#ff4500"],
    ["Email", `mailto:?subject=${encodeURIComponent("A surprise for you 💌")}&body=${m}%0A%0A${u}`, "#7c3aed"],
    ["SMS", `sms:?&body=${m}%20${u}`, "#16a34a"]
  ];
  async function nativeShare(label) {
    // Instagram / TikTok have no web share link, so use the phone's share sheet, or copy the link for pasting there.
    if (navigator.share) {
      try { await navigator.share({ title: "Lovely Poison", text: msg, url }); return; } catch (e) { if (e.name === "AbortError") return; }
    }
    await copy();
    setHint(`Link copied — paste it in ${label}.`);
    setTimeout(() => setHint(""), 4000);
  }

  return (
    <div className="modal-backdrop" onClick={onClose} role="presentation">
      <div className="modal" role="dialog" aria-modal="true" aria-label="Share your card" onClick={(e) => e.stopPropagation()}>
        <button ref={closeRef} className="modal-close" onClick={onClose} aria-label="Close">✕</button>
        <div className="modal-check">✓</div>
        <h3>Your card is ready 🎉</h3>
        <p className="muted">Share this private link with your special person.</p>
        <div className="share-row">
          <input ref={input} readOnly value={url} aria-label="Card link" onFocus={(e) => e.target.select()} />
          <button className="btn btn-primary" onClick={copy}>{copied ? "Copied ✓" : "Copy"}</button>
        </div>
        {cardId && (
          <div className="send-direct">
            <h4>Send it directly</h4>
            <form onSubmit={sendEmail} className="send-row">
              <input type="email" required value={mail} onChange={(e) => setMail(e.target.value)} placeholder="Their email address" aria-label="Recipient email" autoComplete="off" />
              <button className="btn btn-primary" disabled={busy}>Email</button>
            </form>
            <form onSubmit={sendWhatsApp} className="send-row">
              <input type="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="WhatsApp number, e.g. +923001234567" aria-label="Recipient WhatsApp number" autoComplete="off" />
              <button className="btn btn-primary" disabled={busy}>WhatsApp</button>
            </form>
            {sendMsg && <p className={sendMsg.ok ? "notice" : "error"} role="status">{sendMsg.text}</p>}
          </div>
        )}
        <div className="share-grid" role="group" aria-label="Share on social media">
          {targets.map(([name, href, color]) => (
            <a key={name} className="share-btn" style={{ "--c": color }} href={href} target="_blank" rel="noopener noreferrer" onClick={() => track(name.toLowerCase().split(" ")[0].replace("sms", "sms"))}>{name}</a>
          ))}
          {["Instagram", "TikTok", "More…"].map((name) => (
            <button key={name} type="button" className="share-btn" style={{ "--c": name === "Instagram" ? "#d6249f" : name === "TikTok" ? "#0f0f0f" : "#64748b" }} onClick={() => { track(name === "More…" ? "other" : name.toLowerCase()); nativeShare(name === "More…" ? "any app" : name); }}>{name}</button>
          ))}
        </div>
        {qr && <div className="qr-box"><img src={qr} alt="QR code for the card link" width="140" height="140" /><span className="muted small">Scan to open on a phone</span></div>}
        {hint && <p className="notice" role="status">{hint}</p>}
        <a className="btn btn-quiet" href={url} target="_blank" rel="noopener noreferrer">Preview recipient view ↗</a>
      </div>
    </div>
  );
}