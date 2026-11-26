import { useEffect, useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import { api } from "../lib/api.js";

export default function ShortLink() {
  const { alias } = useParams();
  const [slug, setSlug] = useState(null);
  const [bad, setBad] = useState(false);
  useEffect(() => { api(`/cards/alias/${alias}`).then((d) => setSlug(d.slug)).catch(() => setBad(true)); }, [alias]);
  if (slug) return <Navigate to={`/c/${slug}`} replace />;
  return <p className="viewer-msg" role="status">{bad ? "This link doesn't exist." : "Opening…"}</p>;
}
