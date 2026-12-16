// Стенд страницы «Коран → Reels»: настоящая страница Mini App и настоящий API Корана на подставной базе
// (память вместо D1 и R2), остальные вызовы API отвечают заглушками. Нужен, чтобы проверять страницу в браузере
// до выпуска: окно «Вид кадра», ленту видов, шаги гармошки.
//   NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt node tests/stand/quran.ts [порт] [папка с фото]
// Страница: http://localhost:8766/app/quran/ . Текст аятов берётся у alquran.cloud (в облачной сессии он открыт).
// Фото видов: файлы из папки (jpg, png, webp, svg) по кругу; без папки — рисунок tests/stand/page/mount.svg.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { QURAN_PIN_LOOKS } from "@montazher/shared";
import { quran } from "../../apps/worker/src/api/quran.ts";

const here = path.dirname(new URL(import.meta.url).pathname);
const root = path.join(here, "../..");
const app = path.join(root, "apps/worker/public/app");
const fontsDir = path.join(root, "media-engine/fonts");
const [, , port = "8766", photosDir = ""] = process.argv;
const USER = 100;

// ---------- подставная база и хранилище ----------
const db = new DatabaseSync(":memory:");
const mig = path.join(root, "apps/worker/migrations");
for (const f of fs.readdirSync(mig).sort()) db.exec(fs.readFileSync(path.join(mig, f), "utf8"));
db.prepare(`INSERT INTO users (id, period_start, credits, created_at) VALUES (?, ?, 3, ?)`).run(USER, Date.now(), Date.now());
const stmt = (sql: string, args: unknown[] = []) => ({
  bind: (...a: unknown[]) => stmt(sql, a),
  async all() { return { results: db.prepare(sql).all(...(args as never[])) }; },
  async first() { return db.prepare(sql).get(...(args as never[])) ?? null; },
  async run() { const r = db.prepare(sql).run(...(args as never[])); return { meta: { changes: Number(r.changes) } }; },
});
const stored = new Map<string, string | Uint8Array | ArrayBuffer>();
const body = (v: string | Uint8Array | ArrayBuffer) => ({
  text: async () => (typeof v === "string" ? v : new TextDecoder().decode(v)),
  json: async () => JSON.parse(typeof v === "string" ? v : new TextDecoder().decode(v)),
  arrayBuffer: async () => (typeof v === "string" ? new TextEncoder().encode(v).buffer : v),
});
const BUCKET = {
  head: async (k: string) => (stored.has(k) ? {} : null),
  get: async (k: string) => (stored.has(k) ? body(stored.get(k)!) : null),
  put: async (k: string, v: string | Uint8Array | ArrayBuffer) => void stored.set(k, v),
  delete: async (k: string) => void stored.delete(k),
};
const env = {
  DB: { prepare: (sql: string) => stmt(sql), async batch(list: { run(): Promise<unknown> }[]) { const out = []; for (const x of list) out.push(await x.run()); return out; } },
  ADMIN_IDS: String(USER), TELEGRAM_BOT_TOKEN: "1:x", R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET_NAME: "b",
  BUCKET, RENDER_QUEUE: { send: async () => {} },
};

// Фото видов: как ответ стоков, только свои файлы.
const photos = photosDir ? fs.readdirSync(photosDir).filter((n) => /\.(jpe?g|png|webp|svg)$/i.test(n) && !n.startsWith("_")).sort() : [];
const photoUrl = (i: number) => (photos.length ? `/photos/${encodeURIComponent(photos[i % photos.length]!)}` : "/stand/mount.svg");
stored.set("quran-cache/look-bgs.json", JSON.stringify({ at: Date.now(), bgs: Object.fromEntries(QURAN_PIN_LOOKS.map((l, i) => [l.id, { url: photoUrl(i), thumb: photoUrl(i), title: l.bg.title, q: l.bg.q }])) }));

// Свой чтец стенда `own.stand`: в Фатихе аяты 3 и 4 прочитаны без остановки (проверка карточки связанных аятов).
stored.set("quran-own/own.stand/timing/001.json", JSON.stringify({ ayahs: Array.from({ length: 7 }, (_, i) => ({ from: i * 5, to: i * 5 + 5, start: i * 5 + 0.2, end: i * 5 + 4.8, joined: i === 2 })) }));

const api = new Hono<any>();
api.use("*", async (c, next) => { c.set("user", { id: USER }); await next(); });
// Длину ролика страница считает сама, когда сервер не ответил: файлы чтецов со стенда недоступны.
api.post("/quran/timeline", (c) => c.json({ error: "stand" }, 502));
api.route("/quran", quran);
api.get("/fonts", (c) => c.json(JSON.parse(fs.readFileSync(path.join(here, "page/fonts.json"), "utf8"))));
api.get("/text-style", (c) => c.json({ style: null }));
api.get("/text-presets", (c) => c.json([]));
api.get("/photos", (c) => c.json({ photos: [] }));
api.get("/logo", (c) => c.json({ enabled: false, corner: "topRight", widthPx: 180, opacity: 0.85, has: false, url: null }));
api.all("*", (c) => c.json({}));

// Шрифты страницы: вместо Google Fonts свои файлы из media-engine/fonts.
const FONTS: [string, number, string][] = [
  ["Forum", 400, "Forum-Regular.ttf"], ["Cormorant Garamond", 600, "CormorantGaramond-SemiBold.ttf"], ["Manrope", 700, "Manrope-Bold.ttf"],
  ["Aref Ruqaa", 700, "ArefRuqaa-Bold.ttf"], ["Amiri", 700, "Amiri-Bold.ttf"], ["Amiri Quran", 400, "AmiriQuran-Regular.ttf"],
  ["Scheherazade New", 700, "ScheherazadeNew-Bold.ttf"], ["Noto Naskh Arabic", 700, "NotoNaskhArabic-Bold.ttf"], ["Lateef", 700, "Lateef-Bold.ttf"],
  ["Noto Kufi Arabic", 800, "NotoKufiArabic-ExtraBold.ttf"], ["Tenor Sans", 400, "TenorSans-Regular.ttf"],
];
const fontsCss = FONTS.filter(([, , f]) => fs.existsSync(path.join(fontsDir, f)))
  .map(([family, weight, f]) => `@font-face{font-family:"${family}";font-weight:${weight};src:url("/stand/fonts/${f}");font-display:swap}`).join("\n");

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".otf": "font/otf", ".ttf": "font/ttf" };
const send = (res: http.ServerResponse, code: number, type: string, data: string | Buffer) => { res.writeHead(code, { "content-type": type, "cache-control": "no-store" }); res.end(data); };

http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://stand");
  const u = decodeURIComponent(url.pathname);
  try {
    if (u.startsWith("/api/")) {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const r = await api.request(u.slice(4) + url.search, { method: req.method, headers: { "content-type": "application/json" }, body: chunks.length ? Buffer.concat(chunks) : undefined }, env);
      return send(res, r.status, r.headers.get("content-type") ?? "application/json", Buffer.from(await r.arrayBuffer()));
    }
    if (u === "/stand/fonts.css") return send(res, 200, "text/css", fontsCss);
    const file = u.startsWith("/stand/fonts/") ? path.join(fontsDir, path.basename(u))
      : u.startsWith("/stand/") ? path.join(here, "page", path.basename(u))
      : u.startsWith("/photos/") && photosDir ? path.join(photosDir, path.basename(u))
      : u.startsWith("/app/") ? path.join(app, path.normalize(u.slice(5)).replace(/^(\.\.[/\\])+/, ""), u.endsWith("/") ? "index.html" : "")
      : null;
    if (!file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(res, 404, "text/plain", "not found");
    let data: string | Buffer = fs.readFileSync(file);
    if (file.endsWith(".html")) {
      // Сценарий Telegram и Google Fonts со стенда недоступны: страница работает без первого, шрифты свои.
      data = String(data).replace(/<script src="https:\/\/telegram\.org[^"]*"><\/script>/, "")
        .replace(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com[^"]*" \/>/, `<link rel="stylesheet" href="/stand/fonts.css" />`);
    }
    send(res, 200, TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream", data);
  } catch (e) {
    console.error(u, e);
    send(res, 500, "text/plain", String(e));
  }
}).listen(Number(port), () => console.log(`стенд Корана: http://localhost:${port}/app/quran/`));
