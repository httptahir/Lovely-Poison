import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import OtpInput from "../components/OtpInput.jsx";
import Layout from "../components/Layout.jsx";
import { api } from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";

function Shell({ title, sub, children, foot }) {
  return (
    <Layout>
      <main className="auth-wrap">
        <div className="panel auth-card">
          <p className="eyebrow">LOVELY POISON</p>
          <h1>{title}</h1>
          {sub && <p className="muted">{sub}</p>}
          {children}
          {foot && <div className="auth-foot">{foot}</div>}
        </div>
      </main>
    </Layout>
  );
}

function useSubmit(fn) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = async (e, ...args) => {
    e?.preventDefault?.();
    setBusy(true); setError("");
    try { await fn(...args); } catch (c) { setError(c.message); } finally { setBusy(false); }
  };
  return { busy, error, setError, run };
}

/** What this server can do: Google sign-in? real email? or development "console mail"? */
function useOptions() {
  const [opts, setOpts] = useState(null);
  useEffect(() => { api("/auth/options").then(setOpts).catch(() => setOpts({ google: false, canRegister: true, emailMode: "dev" })); }, []);
  return opts;
}

function PasswordInput({ value, onChange, autoComplete, minLength }) {
  const [show, setShow] = useState(false);
  return (
    <span className="pw-row">
      <input type={show ? "text" : "password"} autoComplete={autoComplete} required minLength={minLength} maxLength={72}
        value={value} onChange={(e) => onChange(e.target.value)} />
      <button type="button" className="btn btn-quiet pw-toggle" onClick={() => setShow((s) => !s)}>{show ? "Hide" : "Show"}</button>
    </span>
  );
}

// Only same-site paths may be used after sign-in (no open redirect to another website).
const safeNext = (n) => (typeof n === "string" && n.startsWith("/") && !n.startsWith("//") && !n.includes("\\") ? n : "/dashboard");

function GoogleButton({ next }) {
  return (
    <>
      <a className="btn btn-google" href={`/api/auth/google?next=${encodeURIComponent(next)}`}>
        <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
          <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
          <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4 7.1-10 7.1-17.5z" />
          <path fill="#FBBC05" d="M10.5 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z" />
          <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.9 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
        </svg>
        Continue with Google
      </a>
      <p className="or-line"><span>or use email</span></p>
    </>
  );
}

const RULES = [
  ["8+ characters", (p) => p.length >= 8], ["Uppercase letter", (p) => /[A-Z]/.test(p)],
  ["Lowercase letter", (p) => /[a-z]/.test(p)], ["A number", (p) => /\d/.test(p)],
  ["A special character", (p) => /[^A-Za-z0-9]/.test(p)]
];
const strong = (p) => RULES.every(([, f]) => f(p));

function PasswordFields({ password, setPassword, confirm, setConfirm, label = "Password", confirmLabel = "Confirm password" }) {
  return (
    <>
      <label>{label}<PasswordInput value={password} autoComplete="new-password" minLength={8} onChange={setPassword} /></label>
      <ul className="pw-rules" aria-label="Password requirements">
        {RULES.map(([t, f]) => <li key={t} className={f(password) ? "ok" : ""}>{t}</li>)}
      </ul>
      <label>{confirmLabel}<PasswordInput value={confirm} autoComplete="new-password" minLength={8} onChange={setConfirm} /></label>
      {confirm && password !== confirm && <p className="error" role="alert">Passwords don't match.</p>}
    </>
  );
}

function Steps({ n }) { return <div className="steps" aria-hidden="true"><i className="on" /><i className={n >= 2 ? "on" : ""} /><i className={n >= 3 ? "on" : ""} /></div>; }

/** "Resend code" that unlocks after a 60-second countdown. */
function useCountdown(start) {
  const [left, setLeft] = useState(start);
  useEffect(() => { setLeft(start); }, [start]);
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);
  return [left, setLeft];
}

/** Step 2 (shared by sign-up and forgot password): the six code boxes. Password fields never appear here. */
function OtpStep({ email, purpose, resend, onVerified, onBack, initialWait = 60, note }) {
  const [code, setCode] = useState("");
  const [left, setLeft] = useCountdown(initialWait);
  const [msg, setMsg] = useState("");
  const { busy, error, setError, run } = useSubmit(async (c = code) => {
    const d = await api("/auth/verify-otp", { method: "POST", body: { email, code: c, purpose } });
    onVerified(d.proof);
  });
  async function again() {
    setError(""); setMsg(""); setCode("");
    try { const d = await resend(); setLeft(d?.retryAfter ?? 60); setMsg("A new OTP has been sent. The old one no longer works."); }
    catch (e) { setError(e.message); if (e.data?.retryAfter) setLeft(e.data.retryAfter); }
  }
  return (
    <form className="form step-pane" onSubmit={run}>
      <p className="notice" role="status">We sent a 6-digit OTP to <b>{email}</b>. It is valid for <b>1 minute</b>.</p>
      <p className={`timer ${left > 0 ? "" : "expired"}`} role="timer" aria-live="polite">
        {left > 0 ? <>OTP expires in <b>0:{String(left).padStart(2, "0")}</b></> : <>OTP expired. Request a new one below.</>}
      </p>
      {note}
      <OtpInput value={code} onChange={(v) => { setCode(v); setError(""); }} disabled={busy} onComplete={(c) => run(undefined, c)} />
      {error && <p className="error center" role="alert">{error}</p>}
      {msg && <p className="notice center" role="status">{msg}</p>}
      <button className="btn btn-primary" disabled={busy || code.length !== 6}>{busy ? "Checking…" : "Verify OTP"}</button>
      <button type="button" className="btn btn-quiet" disabled={left > 0} onClick={again}>{left > 0 ? `Resend OTP in ${left}s` : "Resend OTP"}</button>
      <button type="button" className="link-btn" onClick={onBack}>← Use a different email</button>
    </form>
  );
}

export function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const opts = useOptions();
  const [f, setF] = useState({ email: "", password: "" });
  const [totp, setTotp] = useState("");
  const [needTotp, setNeedTotp] = useState(false);
  const { busy, error, setError, run } = useSubmit(async () => {
    try { await login(f.email, f.password, needTotp ? totp : undefined); }
    catch (e) { if (e.data?.needTotp) setNeedTotp(true); throw e; }
    nav(next, { replace: true });
  });
  const urlError = params.get("error");
  const okMsg = params.get("reset") ? "Password updated. Please sign in with your new password." : "";

  return (
    <Shell title="Welcome back" sub="Sign in to see your cards and who opened them."
      foot={<>New here? <Link to={`/register?next=${encodeURIComponent(next)}`}>Create an account</Link></>}>
      {okMsg && <p className="notice ok" role="status">{okMsg}</p>}
      {opts?.google && <GoogleButton next={next} />}
      <form onSubmit={run} className="form">
        <label>Email<input type="email" autoComplete="email" required value={f.email} onChange={(e) => { setF({ ...f, email: e.target.value }); setError(""); }} /></label>
        <label>Password<PasswordInput value={f.password} autoComplete="current-password" onChange={(v) => { setF({ ...f, password: v }); setError(""); }} /></label>
        {needTotp && <label>Authenticator code<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="6-digit code" required autoFocus value={totp} onChange={(e) => { setTotp(e.target.value.replace(/\D/g, "")); setError(""); }} /></label>}
        {(error || urlError) && <p className="error" role="alert">{error || urlError}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
        <Link className="small-link" to="/forgot">Forgot your password?</Link>
      </form>
    </Shell>
  );
}

export function Register() {
  const { setUser } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const next = safeNext(params.get("next"));
  const opts = useOptions();
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState("");
  const [wait, setWait] = useState(60);
  const [proof, setProof] = useState("");
  const [name, setName] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [mailNote, setMailNote] = useState(false);

  const start = async () => {
    const d = await api("/auth/send-register-otp", { method: "POST", body: { email } });
    setWait(d.retryAfter ?? 60); setMailNote(d.mailSent === false);
    return d;
  };
  const s1 = useSubmit(async () => { await start(); setStep(2); });
  const s3 = useSubmit(async () => {
    const d = await api("/auth/complete-registration", { method: "POST", body: { proof, name, password: pw, confirm: pw2 } });
    setUser(d.user);
    nav(next, { replace: true });
  });

  return (
    <Shell title="Create your account"
      sub={step === 1 ? "Enter your email — we'll send a 6-digit OTP to confirm it's really yours." : step === 2 ? "Enter the code we emailed you." : "Email verified. Now choose a name and password."}
      foot={<>Already have an account? <Link to={`/login?next=${encodeURIComponent(next)}`}>Sign in</Link></>}>
      <Steps n={step} />
      {step === 1 && (
        <>
          {opts?.google && <GoogleButton next={next} />}
          {opts && !opts.canRegister && <p className="notice" role="note">Email sign-up isn't available on this server right now.{opts.google ? " Please use “Continue with Google”." : ""}</p>}
          <form onSubmit={s1.run} className="form step-pane">
            <label>Email<input type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => { setEmail(e.target.value); s1.setError(""); }} /></label>
            {s1.error && <p className="error" role="alert">{s1.error}</p>}
            <button className="btn btn-primary" disabled={s1.busy || (opts && !opts.canRegister)}>{s1.busy ? "Sending code…" : "Continue"}</button>
          </form>
        </>
      )}
      {step === 2 && (
        <OtpStep email={email} purpose="REGISTRATION" resend={start} initialWait={wait}
          note={mailNote ? <p className="muted small">This server has no email service configured yet (development), so the code is printed in the server window instead of being emailed.</p> : null}
          onVerified={(p) => { setProof(p); setStep(3); }} onBack={() => setStep(1)} />
      )}
      {step === 3 && (
        <form onSubmit={s3.run} className="form step-pane">
          <label>Your name<input autoComplete="name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label>
          <PasswordFields password={pw} setPassword={setPw} confirm={pw2} setConfirm={setPw2} />
          {s3.error && <p className="error" role="alert">{s3.error}</p>}
          <button className="btn btn-primary" disabled={s3.busy || !name.trim() || !strong(pw) || pw !== pw2}>{s3.busy ? "Creating…" : "Create account"}</button>
        </form>
      )}
    </Shell>
  );
}

export function Forgot() {
  const nav = useNavigate();
  const [step, setStep] = useState(1);
  const [email, setEmail] = useState("");
  const [wait, setWait] = useState(60);
  const [proof, setProof] = useState("");
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");

  const start = async () => {
    const d = await api("/auth/forgot-password-otp", { method: "POST", body: { email } });
    setWait(d.retryAfter ?? 60);
    return d;
  };
  const s1 = useSubmit(async () => { await start(); setStep(2); });
  const s3 = useSubmit(async () => {
    await api("/auth/reset-password", { method: "POST", body: { proof, password: pw, confirm: pw2 } });
    nav("/login?reset=1", { replace: true });
  });

  return (
    <Shell title="Reset your password"
      sub={step === 1 ? "Enter your email and we'll send a 6-digit code." : step === 2 ? "Enter the code from your email." : "Code verified. Choose a new password."}
      foot={<Link to="/login">← Back to sign in</Link>}>
      <Steps n={step} />
      {step === 1 && (
        <form onSubmit={s1.run} className="form step-pane">
          <label>Email<input type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => { setEmail(e.target.value); s1.setError(""); }} /></label>
          {s1.error && <p className="error" role="alert">{s1.error}</p>}
          <button className="btn btn-primary" disabled={s1.busy}>{s1.busy ? "Sending…" : "Continue"}</button>
        </form>
      )}
      {step === 2 && (
        <OtpStep email={email} purpose="PASSWORD_RESET" resend={start} initialWait={wait}
          onVerified={(p) => { setProof(p); setStep(3); }} onBack={() => setStep(1)} />
      )}
      {step === 3 && (
        <form onSubmit={s3.run} className="form step-pane">
          <PasswordFields password={pw} setPassword={setPw} confirm={pw2} setConfirm={setPw2} label="New password" confirmLabel="Confirm new password" />
          {s3.error && <p className="error" role="alert">{s3.error}</p>}
          <button className="btn btn-primary" disabled={s3.busy || !strong(pw) || pw !== pw2}>{s3.busy ? "Saving…" : "Update password"}</button>
        </form>
      )}
    </Shell>
  );
}