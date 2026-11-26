import { useEffect, useRef } from "react";

/** One code field: digits only, paste-friendly, auto-submits at 6 digits. */
export default function OtpInput({ value, onChange, disabled, onComplete, autoFocus = true }) {
  const ref = useRef(null);
  useEffect(() => { if (autoFocus) ref.current?.focus(); }, [autoFocus]);
  const set = (raw) => {
    const v = raw.replace(/\D/g, "").slice(0, 6);
    onChange(v);
    if (v.length === 6) onComplete?.(v);
  };
  return (
    <input ref={ref} className="otp-single" inputMode="numeric" pattern="\d{6}" maxLength={12} value={value} disabled={disabled}
      placeholder="Enter 6-digit OTP" autoComplete="one-time-code" aria-label="6-digit OTP"
      onChange={(e) => set(e.target.value)} onPaste={(e) => { e.preventDefault(); set(e.clipboardData.getData("text") || ""); }} />
  );
}
