const NO_REFRESH = /^\/auth\/(login|refresh|register|forgot|logout)/;
let refreshing = null;

/** Silent session renewal (the refresh cookie is HttpOnly, so JS never sees it). One call at a time. */
export function refreshSession() {
  if (!refreshing) {
    refreshing = fetch("/api/auth/refresh", { method: "POST", credentials: "same-origin" })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok && d.benign) await new Promise((ok) => setTimeout(ok, 400)); // another tab just refreshed
        return r.ok || Boolean(d.benign);
      })
      .catch(() => false)
      .finally(() => { setTimeout(() => { refreshing = null; }, 0); });
  }
  return refreshing;
}

export async function api(path, { method = "GET", body, form } = {}, retried = false) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: "same-origin",
      headers: form || body === undefined ? undefined : { "Content-Type": "application/json" },
      body: form ?? (body === undefined ? undefined : JSON.stringify(body))
    });
  } catch {
    const err = new Error("Can't reach the server. Make sure it's running (start.bat) and try again.");
    err.status = 0;
    throw err;
  }
  if (res.status === 401 && !retried && !NO_REFRESH.test(path) && (await refreshSession())) {
    return api(path, { method, body, form }, true);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const unreachable = res.status >= 500 && !data.error;
    const err = new Error(data.error || (unreachable ? "The server isn't responding. Make sure it's running (start.bat) and try again." : `Request failed (${res.status})`));
    err.status = res.status;
    err.data = data;
    if (res.status === 403 && data.locked) window.dispatchEvent(new Event("lp-admin-locked"));
    throw err;
  }
  return data;
}

export const uploadFile = (file) => {
  const form = new FormData();
  form.append("file", file);
  return api("/uploads", { method: "POST", form });
};

export const uploadVoice = (blob) => {
  const form = new FormData();
  const ext = /mp4|m4a|aac/.test(blob.type) ? "mp4" : /ogg/.test(blob.type) ? "ogg" : /mpeg|mp3/.test(blob.type) ? "mp3" : /wav/.test(blob.type) ? "wav" : "webm";
  form.append("file", blob, `voice.${ext}`);
  return api("/uploads/voice", { method: "POST", form });
};