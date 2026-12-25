// Стенд страницы «Видео → Reels»: настоящая главная Mini App и настоящий API (`apps/worker/src/api/routes.ts`) на
// подставной базе (память вместо D1 и R2). Контейнера монтажа нет: сборка «идёт» сама по тем же шагам и с процентами,
// как их присылает контейнер, готовый ролик — короткое видео, которое рисует ffmpeg. Нужен, чтобы до выпуска смотреть в
// браузере гармошку шагов, сборку с процентами, «Отменить сборку», готовый ролик и «Мои проекты».
//   node tests/stand/video.ts [порт]      →  http://localhost:8768/app/
// STAND_BUILD_SEC=20 — сколько секунд идёт сборка (по умолчанию 12). STAND_FAIL=1 — сборка кончается ошибкой.
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { execFileSync } from "node:child_process";
import { registerHooks } from "node:module";
import { callbackToken } from "../../apps/worker/src/lib/crypto.ts";

// Пакет контейнеров Cloudflare вне Worker не грузится, а на стенде контейнера и нет: вместо него пустышка.
registerHooks({
  resolve: (spec, ctx, next) => (spec === "@cloudflare/containers" ? { url: "data:text/javascript,export class Container{};export const getContainer=()=>({fetch:async()=>new Response('{}')});", shortCircuit: true } : next(spec, ctx)),
});
const { api } = await import("../../apps/worker/src/api/routes.ts");
const { handleCallback } = await import("../../apps/worker/src/lib/jobs.ts");

const here = path.dirname(new URL(import.meta.url).pathname);
const root = path.join(here, "../..");
const app = path.join(root, "apps/worker/public/app");
const [, , port = "8768"] = process.argv;
const USER = 100, TOKEN = "1:stand";
const BUILD_MS = Number(process.env.STAND_BUILD_SEC ?? 12) * 1000;

// ---------- подставная база и хранилище ----------
const db = new DatabaseSync(":memory:");
const mig = path.join(root, "apps/worker/migrations");
for (const f of fs.readdirSync(mig).sort()) db.exec(fs.readFileSync(path.join(mig, f), "utf8"));
const stmt = (sql: string, args: unknown[] = []) => ({
  bind: (...a: unknown[]) => stmt(sql, a),
  async all() { return { results: db.prepare(sql).all(...(args as never[])) }; },
  async first() { return db.prepare(sql).get(...(args as never[])) ?? null; },
  async run() { const p = db.prepare(sql); if (/^\s*SELECT/i.test(sql)) return { results: p.all(...(args as never[])), meta: { changes: 0 } }; return { meta: { changes: Number(p.run(...(args as never[])).changes) } }; },
});
const stored = new Map<string, Buffer>();
const got = (v: Buffer) => ({ body: v, size: v.length, httpMetadata: {}, customMetadata: {}, text: async () => v.toString("utf8"), json: async () => JSON.parse(v.toString("utf8")), arrayBuffer: async () => v.buffer.slice(v.byteOffset, v.byteOffset + v.length) });
const BUCKET = {
  head: async (k: string) => (stored.has(k) ? { size: stored.get(k)!.length } : null),
  get: async (k: string) => (stored.has(k) ? got(stored.get(k)!) : null),
  put: async (k: string, v: string | Uint8Array | ArrayBuffer) => void stored.set(k, typeof v === "string" ? Buffer.from(v) : Buffer.from(v as ArrayBuffer)),
  delete: async (k: string | string[]) => { for (const x of [k].flat()) stored.delete(x); },
  list: async ({ prefix }: { prefix: string }) => ({ objects: [...stored.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }),
};

/** Готовый ролик стенда: 6 секунд, 9:16, со звуком (рисует ffmpeg, один раз). */
function standReel(): Buffer {
  const f = path.join(os.tmpdir(), "stand-video-reel.mp4");
  if (!fs.existsSync(f)) {
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", "testsrc2=s=540x960:r=30:d=6", "-f", "lavfi", "-i", "sine=f=330:d=6",
      "-c:v", "libx264", "-preset", "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", "-shortest", f]);
  }
  return fs.readFileSync(f);
}

const env = {
  DB: { prepare: (sql: string) => stmt(sql), async batch(list: { run(): Promise<unknown> }[]) { const out = []; for (const x of list) out.push(await x.run()); return out; } },
  BUCKET, ADMIN_IDS: String(USER), OWNER_ID: String(USER), TELEGRAM_BOT_TOKEN: TOKEN, INTERNAL_SECRET: "stand", PUBLIC_URL: `http://localhost:${port}`,
  R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET_NAME: "b", FREE_TRIAL_RENDERS: "3",
  // Очереди и контейнера нет: сборка проходит свои шаги сама, теми же сообщениями, что шлёт контейнер.
  RENDER_QUEUE: { send: async (m: { jobId?: string }) => { if (m.jobId) void fakeBuild(m.jobId); } },
};

async function fakeBuild(jobId: string): Promise<void> {
  const say = async (body: Record<string, unknown>) => { await handleCallback(env as never, jobId, await callbackToken("stand", jobId), { jobId, ...body } as never).catch((e) => console.warn("стенд, сборка:", e)); };
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  await wait(BUILD_MS * 0.08);
  db.prepare(`UPDATE jobs SET status = 'starting', updated_at = ? WHERE id = ? AND status = 'queued'`).run(Date.now(), jobId);
  await wait(BUILD_MS * 0.1);
  await say({ status: "transcribing" });
  await wait(BUILD_MS * 0.12);
  await say({ status: "rendering" });
  for (let i = 1; i <= 10; i++) { await wait(BUILD_MS * 0.065); await say({ status: "rendering", progress: 0.25 + 0.07 * i }); }
  if (process.env.STAND_FAIL) return say({ status: "error", error: "стенд: сборка оборвана нарочно" });
  await say({ status: "uploading" });
  await wait(BUILD_MS * 0.05);
  const job = db.prepare(`SELECT user_id FROM jobs WHERE id = ?`).get(jobId) as { user_id: number } | undefined;
  if (!job) return;
  stored.set(`users/${job.user_id}/outputs/${jobId}.mp4`, standReel());
  await say({ status: "done", durationSec: 6, sourceDurationSec: 9, outputBytes: standReel().length });
}

// Telegram на стенде молчит (бот не отвечает), остальная сеть как есть.
const realFetch = globalThis.fetch;
globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
  const url = typeof u === "string" ? u : u instanceof URL ? u.href : u.url;
  if (url.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  return realFetch(u, init);
}) as typeof fetch;

// ---------- вход: настоящая подпись initData ----------
function initData(): string {
  const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000)), user: JSON.stringify({ id: USER, first_name: "Стенд" }) });
  const check = [...p.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}=${v}`).join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(TOKEN).digest();
  p.set("hash", crypto.createHmac("sha256", secret).update(check).digest("hex"));
  return p.toString();
}
/** Скрипт Telegram на стенде: то, что нужно страницам, и ничего больше. `?tg=ios` — как Telegram на iPhone. */
const tgJs = () => `(function(){var W={initData:${JSON.stringify(initData())},initDataUnsafe:{user:{id:${USER},first_name:"Стенд"}},platform:"android",version:"9.1",colorScheme:"dark",themeParams:{},isFullscreen:true,
isVersionAtLeast:function(){return true},BackButton:{show(){},hide(){},onClick(){},offClick(){}},HapticFeedback:{impactOccurred(){},selectionChanged(){},notificationOccurred(){}},
showAlert:function(m,f){window.__alerts=(window.__alerts||[]).concat(m);f&&f()},showConfirm:function(m,f){window.__alerts=(window.__alerts||[]).concat(m);f&&f(true)},downloadFile:function(){}};
["ready","expand","close","requestFullscreen","disableVerticalSwipes","setHeaderColor","setBackgroundColor","setBottomBarColor","onEvent","offEvent","openLink"].forEach(function(n){W[n]=function(){}});
window.Telegram={WebApp:W};var s=document.documentElement.style;s.setProperty("--tg-safe-area-inset-top","28px");s.setProperty("--tg-content-safe-area-inset-top","46px");s.setProperty("--tg-safe-area-inset-bottom","16px");})();`;

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".ttf": "font/ttf", ".otf": "font/otf", ".mp3": "audio/mpeg" };
const R2 = /https:\/\/acc\.r2\.cloudflarestorage\.com\/b\/([^"?]+)\?[^"]*/g;
const CTX = { waitUntil: (p: Promise<unknown>) => void p.catch((e) => console.warn("стенд, после ответа:", e)), passThroughOnException() {}, props: {} };

http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://stand");
  const u = decodeURIComponent(url.pathname);
  const send = (code: number, type: string, data: string | Buffer) => { res.writeHead(code, { "content-type": type, "cache-control": "no-store" }); res.end(data); };
  try {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    if (u === "/stand/telegram.js") return send(200, "text/javascript", tgJs());
    if (u.startsWith("/stand-r2/")) {
      // Вместо хранилища R2: загрузка исходника и музыки, раздача готового ролика кусками (Range), как отдаёт R2.
      const key = u.slice("/stand-r2/".length);
      if (req.method === "PUT") { stored.set(key, Buffer.concat(chunks)); return send(200, "text/plain", ""); }
      const buf = stored.get(key);
      if (!buf) return send(404, "text/plain", "not found");
      const type = key.endsWith(".mp3") ? "audio/mpeg" : buf.toString("latin1", 4, 8) === "ftyp" ? "video/mp4" : "application/octet-stream";
      const m = /^bytes=(\d+)-(\d*)$/.exec(String(req.headers.range ?? ""));
      if (m) {
        const a = Number(m[1]), z = Math.min(buf.length - 1, m[2] ? Number(m[2]) : buf.length - 1);
        res.writeHead(206, { "content-type": type, "content-range": `bytes ${a}-${z}/${buf.length}`, "accept-ranges": "bytes", "content-length": z - a + 1 });
        return res.end(buf.subarray(a, z + 1));
      }
      res.writeHead(200, { "content-type": type, "accept-ranges": "bytes", "content-length": buf.length, "cache-control": "no-store" });
      return res.end(buf);
    }
    if (u.startsWith("/api/")) {
      const r = await api.request(u.slice(4) + url.search, { method: req.method, headers: { "content-type": "application/json", "X-Telegram-Init-Data": String(req.headers["x-telegram-init-data"] ?? "") },
        body: chunks.length ? Buffer.concat(chunks) : undefined }, env, CTX);
      let out = Buffer.from(await r.arrayBuffer());
      if ((r.headers.get("content-type") ?? "").includes("json")) out = Buffer.from(String(out).replace(R2, (_, k: string) => `/stand-r2/${decodeURIComponent(k)}`));
      return send(r.status, r.headers.get("content-type") ?? "application/json", out);
    }
    const file = u.startsWith("/app/") ? path.join(app, path.normalize(u.slice(5)).replace(/^(\.\.[/\\])+/, ""), u.endsWith("/") ? "index.html" : "") : null;
    if (!file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(404, "text/plain", "not found");
    let data: string | Buffer = fs.readFileSync(file);
    // Скрипт Telegram и шрифты Google со стенда недоступны: вместо первого свой, вторые не грузим.
    if (file.endsWith(".html")) data = String(data).replace(/<script src="https:\/\/telegram\.org[^"]*"><\/script>/, `<script src="/stand/telegram.js"></script>`).replace(/<link rel="stylesheet"[^>]*fonts\.googleapis\.com[^>]*>/g, "");
    send(200, TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream", data);
  } catch (e) {
    console.error(u, e);
    send(500, "text/plain", String(e));
  }
}).listen(Number(port), () => console.log(`стенд «Видео → Reels»: http://localhost:${port}/app/`));
