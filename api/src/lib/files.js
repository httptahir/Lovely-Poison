// Verify uploads by their real bytes (magic numbers), not by the file name or
// the browser-supplied MIME type — so a renamed .exe/.html/.svg is rejected.
export function sniff(buf) {
  if (buf.length < 12) return null;
  const hex = (a, b) => buf.subarray(a, b).toString("hex");
  const ascii = (a, b) => buf.subarray(a, b).toString("latin1");

  if (hex(0, 3) === "ffd8ff") return { kind: "image", ext: "jpg", mime: "image/jpeg" };
  if (hex(0, 8) === "89504e470d0a1a0a") return { kind: "image", ext: "png", mime: "image/png" };
  if (ascii(0, 4) === "GIF8") return { kind: "image", ext: "gif", mime: "image/gif" };
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return { kind: "image", ext: "webp", mime: "image/webp" };
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WAVE") return { kind: "audio", ext: "wav", mime: "audio/wav" };
  if (ascii(0, 4) === "OggS") return { kind: "audio", ext: "ogg", mime: "audio/ogg" };
  if (ascii(0, 3) === "ID3" || hex(0, 2) === "fffb" || hex(0, 2) === "fff3" || hex(0, 2) === "fff2") {
    return { kind: "audio", ext: "mp3", mime: "audio/mpeg" };
  }
  if (hex(0, 4) === "1a45dfa3") return { kind: "video", ext: "webm", mime: "video/webm" };
  if (ascii(4, 8) === "ftyp") {
    const brand = ascii(8, 12);
    if (["M4A ", "M4B "].includes(brand)) return { kind: "audio", ext: "m4a", mime: "audio/mp4" };
    if (brand === "qt  ") return { kind: "video", ext: "mov", mime: "video/quicktime" };
    return { kind: "video", ext: "mp4", mime: "video/mp4" }; // isom, mp41, mp42, avc1, iso2, M4V …
  }
  return null;
}
