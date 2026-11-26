// npm run doctor — checks that everything needed is in place
import { existsSync } from "node:fs";
const ok = (b, m) => console.log((b ? "  OK   " : "  FAIL ") + m);
const major = Number(process.versions.node.split(".")[0]);
ok(major >= 18, `Node ${process.versions.node} (need 18+)`);
ok(existsSync("api/node_modules"), "api dependencies installed");
ok(existsSync("web/node_modules"), "web dependencies installed");
for (const [name, url] of [["API", "http://127.0.0.1:4000/api/health"], ["Website", "http://127.0.0.1:5173/"], ["Website -> API proxy", "http://127.0.0.1:5173/api/health"]]) {
  try { const r = await fetch(url); ok(r.ok, `${name} answers (${r.status})  ${url}`); } catch { ok(false, `${name} not reachable  ${url}`); }
}
