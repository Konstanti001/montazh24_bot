// Локальный стенд редактора стиля: отдаёт Mini App как есть и страницу с подставным API (page/index.html).
// Запуск: node tests/stand/server.mjs  (порт 8765). Дальше см. .claude/rules/style-editor-approved.md.
import http from "node:http"; import fs from "node:fs"; import path from "node:path";
const here = path.dirname(new URL(import.meta.url).pathname);
const [,, app = path.join(here, "../../apps/worker/public/app"), h = path.join(here, "page")] = process.argv;
const T = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png" };
http.createServer((req, res) => {
  const u = new URL(req.url, "http://x").pathname;
  if (req.method === "PUT") { let n = 0; req.on("data", (d) => (n += d.length)); req.on("end", () => { console.log("PUT", u, n); res.writeHead(200); res.end(); }); return; }
  const f = u.startsWith("/app/") ? path.join(app, u.slice(5)) : path.join(h, u === "/" ? "index.html" : u);
  fs.readFile(f, (e, d) => {
    if (e) { res.writeHead(404); res.end(); return; }
    // The page imports subsettings.js with the same ?v= stamp as the app (one module, one state): __V__ is taken from fontstudio.js.
    if (!u.startsWith("/app/") && f.endsWith(".html")) d = String(d).replaceAll("__V__", /subsettings\.js\?v=(\w+)/.exec(fs.readFileSync(path.join(app, "fontstudio.js"), "utf8"))?.[1] ?? "");
    res.writeHead(200, { "content-type": T[path.extname(f)] || "application/octet-stream" }); res.end(d);
  });
}).listen(8765);
