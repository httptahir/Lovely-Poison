import { refreshSession } from "./api.js";

export const isVideoUrl = (u) => /\.(mp4|webm|mov)(\?|$)/i.test(u || "");

const MB = 1024 * 1024;
const MAX_PHOTO = 25 * MB;
const MAX_VIDEO = 100 * MB;
const MAX_EDGE = 2560;   // long side of the photo we send (sharp on any phone/laptop screen, ~1-3 MB)
const VIDEO_EXT = /\.(mp4|m4v|mov|webm)$/i;
const IMAGE_EXT = /\.(jpe?g|png|webp|gif|heic|heif)$/i;

/** Phones/Windows often leave file.type empty (HEIC, MOV…), so fall back to the file name. */
export function mediaKind(file) {
  const t = file.type || "";
  if (t.startsWith("video/") || (!t && VIDEO_EXT.test(file.name))) return "video";
  if (t.startsWith("image/") || (!t && IMAGE_EXT.test(file.name))) return "image";
  return null;
}

/** Decodes a photo without ever crashing the tab on a huge (50–200 MP) picture. */
async function decode(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // Older browsers: decode through an <img> instead.
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      await img.decode();
      return img;
    } finally { setTimeout(() => URL.revokeObjectURL(url), 5000); }
  }
}

/** Keeps photos sharp: small/normal photos go up untouched; only very large ones are scaled to 2560 px at high quality. */
export async function prepareFile(file) {
  const kind = mediaKind(file);
  if (!kind) throw new Error(`"${file.name}" isn't a photo or video (use JPG, PNG, WebP, GIF, MP4, MOV or WebM).`);
  if (kind === "video") {
    if (file.size > MAX_VIDEO) throw new Error(`"${file.name}" is over 100 MB. Please pick a shorter video.`);
    if (!file.size) throw new Error(`"${file.name}" is empty.`);
    return file;
  }
  const plain = /^image\/(jpeg|png|webp)$/.test(file.type);
  if (file.type === "image/gif") {
    if (file.size > MAX_PHOTO) throw new Error(`"${file.name}" is over 25 MB.`);
    return file;
  }
  if (plain && file.size <= 3 * MB) return file; // already small: no re-compression, no quality loss
  try {
    const bmp = await decode(file);
    const w = bmp.width || bmp.naturalWidth, h = bmp.height || bmp.naturalHeight;
    if (plain && Math.max(w, h) <= MAX_EDGE && file.size <= 10 * MB) { bmp.close?.(); return file; }
    const scale = Math.min(1, MAX_EDGE / Math.max(w, h));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(w * scale)); c.height = Math.max(1, Math.round(h * scale));
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); // transparent PNGs stay white, not black
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close?.();
    const blob = await new Promise((res) => c.toBlob(res, "image/jpeg", 0.9));
    c.width = c.height = 0; // free the canvas memory right away (matters on phones)
    if (!blob) throw new Error("encode");
    if (plain && file.size <= MAX_PHOTO && blob.size >= file.size) return file; // never make it bigger
    return new File([blob], file.name.replace(/\.\w+$/, "") + ".jpg", { type: "image/jpeg" });
  } catch {
    if (plain && file.size <= MAX_PHOTO) return file;
    throw new Error(`Couldn't read "${file.name}". iPhone HEIC photos: choose a JPG, or set the camera to "Most Compatible".`);
  }
}

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

/** One POST with real progress. Resolves { status, data } — rejects only when the network itself fails. */
function sendOnce(file, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/uploads");
    xhr.withCredentials = true;
    xhr.timeout = 0; // big videos on slow mobile data may take many minutes — never cut them off
    xhr.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
    xhr.onload = () => {
      let data = {};
      try { data = JSON.parse(xhr.responseText || "{}"); } catch { /* not JSON */ }
      resolve({ status: xhr.status, data });
    };
    xhr.onerror = () => reject(new Error("network"));
    xhr.onabort = () => reject(new Error("network"));
    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}

/** Prepares (shrinks very large photos) and uploads one file, retrying on flaky connections / a busy server. Returns { url, kind }. */
export async function uploadMedia(original, onProgress) {
  const file = await prepareFile(original);
  const delays = [1500, 4000, 9000];
  let refreshed = false;
  for (let attempt = 0; ; attempt++) {
    let r;
    try { r = await sendOnce(file, onProgress); }
    catch {
      if (attempt < delays.length) { onProgress?.(0); await wait(delays[attempt]); continue; }
      throw new Error(`The upload of "${original.name}" was interrupted. Check your internet connection and try again.`);
    }
    if (r.status >= 200 && r.status < 300 && r.data.url) { onProgress?.(1); return r.data; }
    if (r.status === 401 && !refreshed && (await refreshSession())) { refreshed = true; continue; }
    if ([408, 502, 503, 504].includes(r.status) && attempt < delays.length) { onProgress?.(0); await wait(delays[attempt]); continue; }
    if (r.status === 413 && !r.data.error) throw new Error(`"${original.name}" is too large for the server. Videos: up to 100 MB, photos: up to 25 MB.`);
    throw new Error(r.data.error || `Upload failed (${r.status}). Please try again.`);
  }
}