import { useEffect, useState } from "react";
import { api } from "./api.js";

let cached = null;

export function useTemplates() {
  const [templates, setTemplates] = useState(cached || []);
  useEffect(() => {
    if (cached) return;
    api("/templates").then((d) => { cached = d.templates; setTemplates(d.templates); }).catch(() => {});
  }, []);
  return templates;
}
