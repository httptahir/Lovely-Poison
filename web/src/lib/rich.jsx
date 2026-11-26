import { Fragment } from "react";

// Safe mini-markdown: **bold**, *italic*, line breaks. Everything is rendered as React text
// nodes (never innerHTML), so card text can never inject HTML or scripts.
export function Rich({ text }) {
  const lines = String(text ?? "").split("\n");
  return lines.map((line, i) => (
    <Fragment key={i}>
      {inline(line)}
      {i < lines.length - 1 && <br />}
    </Fragment>
  ));
}

function inline(line) {
  const out = [];
  const re = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let last = 0, m, k = 0;
  while ((m = re.exec(line))) {
    if (m.index > last) out.push(line.slice(last, m.index));
    const tok = m[0];
    out.push(tok.startsWith("**")
      ? <strong key={k++}>{tok.slice(2, -2)}</strong>
      : <em key={k++} className="rich-em">{tok.slice(1, -1)}</em>);
    last = m.index + tok.length;
  }
  if (last < line.length) out.push(line.slice(last));
  return out;
}
