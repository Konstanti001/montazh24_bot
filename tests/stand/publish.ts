// Стенд страницы «Публикации» (/app/publish/): настоящая страница и настоящий API на подставной базе. Соцсети подделаны:
// загрузка через 4 секунды «выходит», одна площадка отвечает ошибкой. Нужен, чтобы посмотреть экран до выпуска.
//   node tests/stand/publish.ts [порт] [пусто|имя|пин]
// Страница: http://localhost:8767/app/publish/ . «пусто» — ни одного аккаунта и ролика; «имя» — неизвестный чтец получил
// имя, когда его ролики уже вышли; «пин» — подключён Pinterest в пробном режиме. Нужен ffmpeg (кадры роликов).
import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { publish } from "../../apps/worker/src/api/publish.ts";
import { enqueue, putLane } from "../../apps/worker/src/lib/publish-queue.ts";
import { saveAccount } from "../../apps/worker/src/lib/publish.ts";

const here = path.dirname(new URL(import.meta.url).pathname);
const app = path.join(here, "../../apps/worker/public/app");
const [, , port = "8767", mode = ""] = process.argv;
const USER = 100;

const db = new DatabaseSync(":memory:");
const mig = path.join(here, "../../apps/worker/migrations");
for (const f of fs.readdirSync(mig).sort()) db.exec(fs.readFileSync(path.join(mig, f), "utf8"));
const now = Date.now();
db.prepare(`INSERT INTO users (id, period_start, credits, created_at) VALUES (?, ?, 3, ?)`).run(USER, now, now);
const stmt = (sql: string, args: unknown[] = []) => ({
  bind: (...a: unknown[]) => stmt(sql, a),
  async all() { return { results: db.prepare(sql).all(...(args as never[])) }; },
  async first() { return db.prepare(sql).get(...(args as never[])) ?? null; },
  async run() { const r = db.prepare(sql).run(...(args as never[])); return { meta: { changes: Number(r.changes) } }; },
});
/** Загрузка: 4 секунды «загружается», потом вышла (Pinterest отвечает ошибкой). */
function upload(id: string) {
  const p = db.prepare(`SELECT platform FROM publications WHERE id = ?`).get(id) as { platform: string };
  db.prepare(`UPDATE publications SET status = 'uploading' WHERE id = ?`).run(id);
  setTimeout(() => {
    if (p.platform === "pinterest" && mode !== "пин") db.prepare(`UPDATE publications SET status = 'error', error = 'Pinterest не принял файл (500).', updated_at = ? WHERE id = ?`).run(Date.now(), id);
    else db.prepare(`UPDATE publications SET status = 'done', url = ?, remote_id = 'x', updated_at = ? WHERE id = ?`).run(p.platform === "telegram" ? "https://t.me/BASAIR_tafsir/12" : p.platform === "pinterest" ? "https://www.pinterest.com/pin/1/" : "https://youtube.com/shorts/x", Date.now(), id);
  }, 4000);
}
/** Новое имя: Telegram принимает (один пост — нет), YouTube ждёт разрешения, Instagram только руками. */
const rename = () => void setTimeout(() => {
  db.prepare(`UPDATE publications SET rename_state = 'left' WHERE rename_state = 'wait' AND platform = 'instagram'`).run();
  db.prepare(`UPDATE publications SET rename_state = 'left', rename_note = 'В описании не нашлось строки с чтецом: наверное, текст вы меняли сами.' WHERE rename_state = 'wait' AND id = 'rntelegram3'`).run();
  db.prepare(`UPDATE publications SET rename_state = NULL, reciter_name = rename_to WHERE rename_state = 'wait' AND platform = 'telegram'`).run();
}, 4000);
const env = {
  DB: { prepare: (sql: string) => stmt(sql), async batch(list: { run(): Promise<unknown> }[]) { const out = []; for (const x of list) out.push(await x.run()); return out; } },
  ADMIN_IDS: String(USER), OWNER_ID: String(USER), TELEGRAM_BOT_TOKEN: "77:x", INTERNAL_SECRET: "stand", PUBLIC_URL: `http://localhost:${port}`,
  GOOGLE_CLIENT_ID: "g", GOOGLE_CLIENT_SECRET: "g", PINTEREST_APP_SECRET: "p",
  R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET_NAME: "b",
  RENDER_QUEUE: { send: async (m: { publishId?: string; rename?: number }) => { if (m.publishId) upload(m.publishId); if (m.rename) rename(); } },
} as never;

// Кадры: короткие ролики-градиенты (webm: в Chromium без кодеков H.264 mp4 не открывается).
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stand-publish-"));
const COLORS = [["0x1b2a3a", "0xc9a35a"], ["0x0f2b24", "0x7fb59b"], ["0x2a1b33", "0xd08c6a"], ["0x10202f", "0x6fa3c9"]];
COLORS.forEach(([a, b], i) => execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `gradients=s=270x480:c0=${a}:c1=${b}:x0=0:y0=0:x1=60:y1=480:d=2:r=10:speed=0.00001`, "-pix_fmt", "yuv420p", "-c:v", "libvpx", "-b:v", "200k", path.join(dir, `${i}.webm`)]));

let n = 0;
function reel(title: string, o: { sec?: number; status?: string; format?: string } = {}): string {
  const id = `job${++n}`, status = o.status ?? "done";
  db.prepare(`INSERT INTO projects (id, user_id, source_key, title, created_at) VALUES (?, ?, 'k', ?, ?)`).run(`p${n}`, USER, title, now + n);
  db.prepare(`INSERT INTO jobs (id, project_id, user_id, chat_id, status, brandbook, paid_with, output_key, output_bytes, duration_sec, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 'plan', ?, 9000000, ?, ?, ?)`)
    .run(id, `p${n}`, USER, USER, status, JSON.stringify({ format: o.format ?? "9:16" }), status === "done" ? `${n % COLORS.length}.mp4` : null, status === "done" ? o.sec ?? 74 : null, now + n, now + n);
  return id;
}
if (mode !== "пусто") {
  const who = { name: "Басаир", handle: "@basair_tafsir", remoteId: "UC1" };
  await saveAccount(env, USER, "youtube", { access: "a", refresh: "r", expiresIn: 3600 }, who);
  await saveAccount(env, USER, "telegram", null, { name: "Басаир | بصائر", handle: "@BASAIR_tafsir", remoteId: "-1001" });
  if (mode === "пин") await saveAccount(env, USER, "pinterest", { access: "a", refresh: "r", expiresIn: 3600 }, { name: "basair_tafsir", handle: "basair_tafsir" });
  await putLane(env, USER, "cy", { name: "Джуз Амма: слова и грамматика", times: ["12:00", "20:00"], tz: 180 });
  const post = (k: number) => { db.prepare(`INSERT INTO factory_posts (id, cycle_id, user_id, n, surah, ayah_from, ayah_to, state, created_at, updated_at) VALUES (?, 'cy', ?, ?, 78, 1, 5, 'ready', ?, ?)`).run(`po${k}`, USER, k, now, now); return `po${k}`; };
  await enqueue(env, USER, reel("x"), { lane: "cy", ord: 4, postId: post(4), title: "О чём они расспрашивают друг друга · Ан-Наба 1–5" });
  await enqueue(env, USER, reel("x", { status: "rendering" }), { lane: "cy", ord: 5, postId: post(5), title: "Земля как ложе, горы как колья · Ан-Наба 6–16" });
  await enqueue(env, USER, reel("x", { sec: 212 }), { lane: "cy", ord: 6, postId: post(6), title: "День различения · Ан-Наба 17–30" });
  await enqueue(env, USER, reel("Что значит «тяжёлое слово»"));
  // «Проверка перед выходом» (Mi 2026-12-23): тред чтения собрал ролики сам, они ждут «да» владельца.
  await putLane(env, USER, "rd", { name: "Коран по темам", times: ["12:00"], tz: 180 });
  db.prepare(`INSERT INTO factory_cycles (id, user_id, name, status, settings, created_at, updated_at) VALUES ('rd', ?, 'Коран по темам', 'active', '{"read":true,"auto":true,"cut":"topics"}', 0, 0)`).run(USER);
  // Ролики треда собирались вразнобой: в списках они всё равно стоят по номерам (Mi 2026-12-26).
  const topic = async (n: number, from: number, to: number, o: { status?: string; out?: boolean } = {}) => {
    const job = reel(`Коран 78:${from}–${to}`, { sec: 20 + 7 * n, status: o.status });
    db.prepare(`UPDATE jobs SET text_spec = ? WHERE id = ?`).run(JSON.stringify({ quran: { reciter: "ar.alafasy", ranges: [{ surah: 78, from, to }], ayahs: Array.from({ length: to - from + 1 }, (_, i) => ({ key: `78:${from + i}`, n: 5672 + from + i, ar: "x", tr: "" })) } }), job);
    db.prepare(`INSERT INTO factory_posts (id, cycle_id, user_id, n, surah, ayah_from, ayah_to, state, created_at, updated_at) VALUES (?, 'rd', ?, ?, 78, ?, ?, 'ready', ?, ?)`).run(`rd${n}`, USER, n, from, to, now, now);
    const id = await enqueue(env, USER, job, { lane: "rd", ord: n, postId: `rd${n}`, hold: true });
    if (o.out) db.prepare(`UPDATE publish_queue SET status = 'removed' WHERE id = ?`).run(id);
  };
  await topic(5, 31, 36); await topic(4, 21, 30); await topic(6, 37, 40, { status: "rendering" });
  await topic(3, 17, 20, { out: true }); await topic(2, 6, 16, { out: true });
  reel("Терпение Айюба, мир ему");
  // Коран-ролик с тафсиром: подпись собирает сам бот (`quranPost`).
  db.prepare(`UPDATE jobs SET text_spec = ? WHERE id = ?`).run(JSON.stringify({ quran: {
    reciter: "ar.alafasy", ayahs: [{ key: "94:5", n: 6095, ar: "x", tr: "" }, { key: "94:6", n: 6096, ar: "x", tr: "" }], dalil: "ab12cd34", books: ["Ибн Касир", "ат-Табари"],
    tafsir: { slug: "ar-tafsir-ibn-kathir", text: "Аллах сообщил, что вместе с тягостью приходит облегчение, а потом подтвердил это ещё раз. Тягость здесь одна, а облегчений два." },
  } }), reel("Коран 94:5–6")); reel("Лекция целиком", { sec: 300, format: "16:9" });
  const out = reel("Хвала Господу миров");
  const add = (p: string, st: string, url: string | null, error: string | null, short: number | null) => db.prepare(`INSERT INTO publications (id, user_id, job_id, chat_id, platform, status, url, error, privacy, is_short, checked_at, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'public', ?, ?, ?, ?)`)
    .run(`b${p}`, USER, out, USER, p, st, url, error, short, short === null ? null : now, now - 9e6, now - 9e6);
  add("youtube", "done", "https://youtube.com/shorts/x", null, 1); add("telegram", "done", "https://t.me/BASAIR_tafsir/11", null, null); add("pinterest", "error", null, "Pinterest не принял файл (500).", null);
  if (mode === "имя") {
    // Чтеца узнали, а его ролики уже вышли без имени (Mi 2026-12-24). Площадки «обновляются» за 4 секунды.
    db.prepare(`INSERT INTO own_reciters (id, name_ru, created_by, created_at) VALUES ('own.neizvestnyy2', 'Мухаммад аль-Лухайдан', ?, ?)`).run(USER, now);
    for (let k = 1; k <= 12; k++) {
      const job = reel(`Коран 78:${k}`);
      db.prepare(`UPDATE jobs SET text_spec = ? WHERE id = ?`).run(JSON.stringify({ quran: { reciter: "own.neizvestnyy2", reciterTitle: { ru: "Неизвестный исполнитель 2" }, ayahs: [{ key: `78:${k}`, n: 5672 + k, ar: "x", tr: "" }] } }), job);
      for (const p of k > 10 ? ["youtube", "telegram", "instagram"] : ["youtube", "telegram"]) db.prepare(`INSERT INTO publications (id, user_id, job_id, chat_id, platform, status, url, remote_id, privacy, reciter_id, reciter_name, account_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'done', ?, '5', 'public', 'own.neizvestnyy2', '', 'x', ?, ?)`)
        .run(`rn${p}${k}`, USER, job, USER, p, p === "telegram" ? `https://t.me/BASAIR_tafsir/${k}` : p === "instagram" ? "https://www.instagram.com/reel/x/" : "https://youtube.com/shorts/x", now - 1e7, now - 1e7);
    }
  }
}

const api = new Hono<any>();
api.use("*", async (c, next) => { c.set("user", { id: USER }); await next(); });
api.route("/publish", publish);
api.all("*", (c) => c.json({}));
const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".webm": "video/webm" };
const send = (res: http.ServerResponse, code: number, type: string, data: string | Buffer) => { res.writeHead(code, { "content-type": type, "cache-control": "no-store" }); res.end(data); };
http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://stand"), u = decodeURIComponent(url.pathname);
  try {
    if (u.startsWith("/api/")) {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const r = await api.request(u.slice(4) + url.search, { method: req.method, headers: { "content-type": "application/json" }, body: chunks.length ? Buffer.concat(chunks) : undefined }, env);
      return send(res, r.status, "application/json", (await r.text()).replace(/https:\/\/acc\.r2\.cloudflarestorage\.com\/b\/(\d)\.mp4\?[^"]*/g, "/video/$1.webm"));
    }
    const file = u.startsWith("/video/") ? path.join(dir, path.basename(u)) : u.startsWith("/app/") ? path.join(app, path.normalize(u.slice(5)).replace(/^(\.\.[/\\])+/, ""), u.endsWith("/") ? "index.html" : "") : null;
    if (!file || !fs.existsSync(file) || fs.statSync(file).isDirectory()) return send(res, 404, "text/plain", "not found");
    const data = fs.readFileSync(file);
    send(res, 200, TYPES[path.extname(file)] ?? "application/octet-stream", file.endsWith(".html") ? String(data).replace(/<script src="https:\/\/telegram\.org[^"]*"><\/script>/, "") : data);
  } catch (e) { console.error(u, e); send(res, 500, "text/plain", String(e)); }
}).listen(Number(port), () => console.log(`стенд публикаций: http://localhost:${port}/app/publish/`));
