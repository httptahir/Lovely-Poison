import { useRef } from "react";

const EMOJIS = ["❤️", "🖤", "🌹", "✨", "🥂", "🎂", "💍", "🌙", "🔥", "🥹"];

// Textarea + toolbar that inserts **bold** / *italic* / emoji at the cursor.
export default function RichEditor({ value, onChange, max = 1500, rows = 7, placeholder }) {
  const ref = useRef(null);

  const apply = (before, after = before, fallback = "text") => {
    const el = ref.current;
    const [s, e] = [el.selectionStart, el.selectionEnd];
    const picked = value.slice(s, e) || fallback;
    const next = value.slice(0, s) + before + picked + after + value.slice(e);
    if (next.length > max) return;
    onChange(next);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(s + before.length, s + before.length + picked.length); });
  };
  const insert = (str) => {
    const el = ref.current;
    const s = el.selectionStart;
    const next = value.slice(0, s) + str + value.slice(el.selectionEnd);
    if (next.length > max) return;
    onChange(next);
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(s + str.length, s + str.length); });
  };

  return (
    <div className="rich-editor">
      <div className="rich-toolbar" role="toolbar" aria-label="Text formatting">
        <button type="button" onClick={() => apply("**")} aria-label="Bold"><b>B</b></button>
        <button type="button" onClick={() => apply("*")} aria-label="Italic"><i>I</i></button>
        <button type="button" onClick={() => insert("\n\n")} aria-label="New paragraph">¶</button>
        <span className="rich-sep" />
        {EMOJIS.map((e) => (
          <button type="button" key={e} onClick={() => insert(e)} aria-label={`Insert ${e}`}>{e}</button>
        ))}
      </div>
      <textarea
        ref={ref} value={value} rows={rows} maxLength={max} placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      <small>{value.length}/{max} · use **bold** and *italic*</small>
    </div>
  );
}
