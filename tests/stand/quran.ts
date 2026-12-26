// Стенд страницы «Коран → Reels»: настоящая страница Mini App и настоящий API Корана на подставной базе
// (память вместо D1 и R2), остальные вызовы API отвечают заглушками. Нужен, чтобы проверять страницу в браузере
// до выпуска: окно «Вид кадра», ленту видов, шаги гармошки.
//   NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt node tests/stand/quran.ts [порт] [папка с фото]
// Страница: http://localhost:8766/app/quran/ . Текст аятов берётся у alquran.cloud (в облачной сессии он открыт).
// Фото видов: файлы из папки (jpg, png, webp, svg) по кругу; без папки — рисунок tests/stand/page/mount.svg.
// Стоки (Pixabay, Pexels) из сессии закрыты: с STAND_STOCK=1 их ответы подделаны, на каждом кадре написано, что искали и какой
// он по счёту, поэтому видно, какие кадры и под каким аятом встали. Там же семь фото в «Свои фото и видео».
// STAND_THREAD=1 — идущий тред «Коран по темам» (/app/factory/?cycle=standth): четыре ролика собраны сами, один ещё
// собирается, подключены YouTube и Telegram. Ролики — градиенты (нужен ffmpeg); там же работают «Публикации». Рядом ещё три
// треда с тем же названием: standpause на паузе, standmade тестовый с готовым пробным, standnew тестовый, только что созданный.
// STAND_STOCK_MS=800 — картинки стоков приходят через столько мс: видно, не моргает ли телефон, пока они грузятся.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { Hono } from "hono";
import { FACTORY_QURAN_STYLE, globalAyah, mergeUiPrefs, parseTextStyle, QURAN_PIN_LOOKS, QURAN_STD_CARD } from "@montazher/shared";
import { recMp3Response } from "../../apps/worker/src/lib/rec-mp3.ts";
import { readUiPrefs } from "../../apps/worker/src/lib/db.ts";
import { execFileSync } from "node:child_process";
import { cutArgs, keptParts, wordSegments } from "../../media-engine/src/align.ts";
import { recStyles } from "../../media-engine/src/recording.ts";
import { quran } from "../../apps/worker/src/api/quran.ts";
import { addMyLook, deleteMyLook, fontsAnswer, getTextStyle, listMyLooks, saveTextStyle, updateMyLook } from "../../apps/worker/src/lib/textstyle.ts";
import { factory } from "../../apps/worker/src/factory/api.ts";
import { postAyahs } from "../../apps/worker/src/factory/ayahs.ts";
import { publish } from "../../apps/worker/src/api/publish.ts";
import { enqueue, putLane } from "../../apps/worker/src/lib/publish-queue.ts";
import { saveAccount } from "../../apps/worker/src/lib/publish.ts";
import { admin } from "../../apps/worker/src/api/admin.ts";
import { textReels } from "../../apps/worker/src/api/text-reels.ts";
import { library } from "../../apps/worker/src/api/library.ts";
import { runLibraryMessage } from "../../apps/worker/src/lib/tafsir-library.ts";
import { runFactoryMessage } from "../../apps/worker/src/factory/engine.ts";
import { handleRecCallback, recJobId, type RecRow } from "../../apps/worker/src/lib/recordings.ts";
import { callbackToken } from "../../apps/worker/src/lib/crypto.ts";
import { getJob } from "../../apps/worker/src/lib/db.ts";
import { deletePhoto, finishPhotoUpload, listPhotos, savePoster, startPhotoUpload } from "../../apps/worker/src/lib/photos.ts";
import { cancelJob, JOB_CANCELLED } from "../../apps/worker/src/lib/job-cancel.ts";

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
  async run() { const p = db.prepare(sql); if (/^\s*SELECT/i.test(sql)) return { results: p.all(...(args as never[])), meta: { changes: 0 } }; return { meta: { changes: Number(p.run(...(args as never[])).changes) } }; },
});
const stored = new Map<string, string | Uint8Array | ArrayBuffer>();
const body = (v: string | Uint8Array | ArrayBuffer) => ({
  body: v, httpMetadata: {}, customMetadata: {},
  text: async () => (typeof v === "string" ? v : new TextDecoder().decode(v)),
  json: async () => JSON.parse(typeof v === "string" ? v : new TextDecoder().decode(v)),
  arrayBuffer: async () => (typeof v === "string" ? new TextEncoder().encode(v).buffer : v),
});
// Поток Cloudflare с известной длиной: на стенде хватает обычного.
(globalThis as { FixedLengthStream?: unknown }).FixedLengthStream ??= class { constructor() { return new TransformStream(); } };
const BUCKET = {
  head: async (k: string) => (stored.has(k) ? { size: Buffer.from(stored.get(k) as string).length } : null),
  get: async (k: string, o?: { range?: { offset: number; length: number } }) => {
    if (!stored.has(k)) return null;
    if (!o?.range) return body(stored.get(k)!);
    const part = new Uint8Array(Buffer.from(stored.get(k) as string)).slice(o.range.offset, o.range.offset + o.range.length);
    return { ...body(part), arrayBuffer: async () => part.buffer, body: new Blob([part]).stream() };
  },
  put: async (k: string, v: string | Uint8Array | ArrayBuffer | ReadableStream) => void stored.set(k, v instanceof ReadableStream ? new Uint8Array(await new Response(v).arrayBuffer()) : v),
  delete: async (k: string | string[]) => { for (const x of [k].flat()) stored.delete(x); },
  list: async ({ prefix }: { prefix: string }) => ({ objects: [...stored.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }),
};
// «Аяты по темам»: готовая своя запись Аль-Бакары 12–20 (пример Mi), чтобы проверить тему и «В коллекцию».
db.prepare(`INSERT INTO quran_recordings (id, user_id, reciter_id, name_ru, name_ar, src_key, status, ranges, created_at, updated_at, title)
  VALUES ('standrec', ?, 'own.recstandrec', 'Фаиз аль-Харис', '', 'users/100/quran-rec/standrec.mp3', 'ready', '[{"surah":2,"from":12,"to":20}]', ?, ?, 'Аль-Бакара о лицемерах')`)
  .run(USER, Date.now() - 1000, Date.now() - 1000);
// «Наши теги» (Mi 2026-12-23): запись, ещё подписанная тегами файла, и запись с метками запрещённого медиа.
for (const [id, title, artist, album, n] of [["standold", "سورة الملك كاملة", "مشاري راشد العفاسي", "تلاوات", 67], ["standban", "سورة الأعلى", "", "الدولة الإسلامية", 87]] as const) {
  db.prepare(`INSERT INTO quran_recordings (id, user_id, reciter_id, name_ru, name_ar, src_key, status, ranges, created_at, updated_at, title, tags, duration)
    VALUES (?, ?, ?, '', ?, 'users/100/quran-rec/standrec.mp3', 'ready', ?, 1, 1, ?, ?, 95)`)
    .run(id, USER, `own.rec${id}`, artist, JSON.stringify([{ surah: n, from: 1, to: 5 }]), title, JSON.stringify({ title, artist, album }));
}
// «Послушать нарезку» со шкалой и оригиналом (Mi 2026-12-16): запись Ат-Таубы 128–129 со звуком. «Оригинал» —
// слоги-тоны 41,5 с с перечитанным куском в первом аяте (8–10 с) и паузами; файлы аятов режет настоящий код контейнера
// (`cutArgs` + `recStyles`), поэтому шкала на стенде такая же, как у записи в боте. Нужен ffmpeg.
const CMP_TIMING = { duration: 41.5, ayahs: [
  { start: 0.6, end: 19.9, from: 0.4, to: 20.2, conf: -0.4, joined: true, words: [[0.6, 1]], segments: [[0.4, 7.9], [10.1, 20.2]] },
  { start: 20.2, end: 38.4, from: 20.2, to: 38.9, conf: -0.6, joined: false, words: [[20.2, 21]] },
] };
const CMP_CUT = { smooth: 80, gapIn: 0, breath: 0 };
function seedCompare() {
  try {
    const dir = fs.mkdtempSync(path.join(process.env.TMPDIR ?? "/tmp", "stand-cmp-"));
    const src = path.join(dir, "orig.mp3");
    // Слоги по 0,25 с (как чтение), тишина: 0–0,4, 7,9–8,1 (перед повтором), 20,2… нет (аяты связаны), 38,9–41,5.
    const speech = "(between(t,0.4,7.9)+between(t,8.1,20.2)+between(t,20.2,38.9))*(0.35+0.3*sin(2*PI*t*0.37))*abs(sin(2*PI*t*2))";
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `aevalsrc='${speech}*sin(2*PI*(180+40*sin(2*PI*t*0.5))*t)':s=44100:d=41.5`,
      "-ac", "1", "-c:a", "libmp3lame", "-b:a", "96k", src]);
    stored.set("users/100/quran-rec/standcmp.mp3", fs.readFileSync(src));
    const styles = recStyles({ ayahs: CMP_TIMING.ayahs as never }, CMP_CUT);
    CMP_TIMING.ayahs.forEach((a, i) => {
      const out = path.join(dir, `a${i}.mp3`);
      execFileSync("ffmpeg", cutArgs(src, keptParts(a as never), out, styles[i]));
      stored.set(`quran-cache/audio/own.recstandcmp/${globalAyah(9, 128 + i)}.mp3`, fs.readFileSync(out));
      // «Сверка» (Mi 2026-12-17): время слов, как его пишет контейнер; слова ровно по сохранённым кускам аята
      // (14 слов в 9:128 и 17 в 9:129, как в тексте источника).
      const parts = keptParts(a as never), n = [14, 17][i]!, len = parts.reduce((x, [f, t]) => x + t - f, 0);
      const at = (d: number) => { for (const [f, t] of parts) { if (d <= t - f) return f + d; d -= t - f; } return parts[parts.length - 1]![1]; };
      const words = Array.from({ length: n }, (_, j) => [at((j * len) / n), 0] as [number, number]);
      stored.set(`quran-own/own.recstandcmp/words/${globalAyah(9, 128 + i)}.json`, JSON.stringify(wordSegments({ ...(a as never), words }, styles[i])));
      // Известный чтец для сверки (тон стенда вместо настоящего чтения).
      stored.set(`quran-cache/audio/ar.alafasy/${globalAyah(9, 128 + i)}.mp3`, fs.readFileSync(path.join(here, "page/ayah.mp3")));
    });
    stored.set("quran-own/own.recstandcmp/timing/rec.json", JSON.stringify(CMP_TIMING));
    db.prepare(`INSERT INTO quran_recordings (id, user_id, reciter_id, name_ru, name_ar, src_key, bytes, status, ranges, created_at, updated_at, title, duration, joins, repeats, cut_opts)
      VALUES ('standcmp', ?, 'own.recstandcmp', 'Фаиз аль-Харис', '', 'users/100/quran-rec/standcmp.mp3', ?, 'ready', '[{"surah":9,"from":128,"to":129}]', ?, ?, 'Конец Ат-Таубы', 41.5, 1, 1, ?)`)
      .run(USER, fs.statSync(src).size, Date.now() - 500, Date.now() - 500, JSON.stringify(CMP_CUT));
  } catch (e) { console.warn("стенд: запись со шкалой не собрана (нет ffmpeg?)", e); }
}
seedCompare();
// «Указать аяты самому» (Mi 2026-12-17): запись, где аяты не нашлись. Название как в канале («ما تيسر من سورة يوسف»), звук —
// тоны записи со шкалой, услышанное нейросетью — буквы Юсуфа 4–5 с ошибками, подсказка «Юсуф 4–6 с 0:03».
{
  const words = ("اذ قال يوسف لابيه يابت اني رايت احد عشر كوكبا والشمس والقمر رايتهم لي سجدين قال يبني لا تقصص رءياك على اخوتك "
    + "فيكيدوا لك كيدا ان الشيطن للانسن عدو مبين وكذلك يجتبيك ربك ويعلمك من تاويل الاحاديث").split(" ");
  const heard = words.map((w, i) => [Math.round((3 + i * 0.75 + (i >= 16 ? 1.5 : 0)) * 100) / 100, w]);
  stored.set("quran-own/own.recstandemp/heard.json", JSON.stringify({ words: heard, hints: [{ surah: 12, ayah: 4, to: 6, t: 3, hits: 25 }] }));
  db.prepare(`INSERT INTO quran_recordings (id, user_id, reciter_id, name_ru, name_ar, src_key, bytes, status, found, created_at, updated_at, title, duration, tags, file_name, folder)
    VALUES ('standemp', ?, 'own.recstandemp', '', 'القارئ فايح الحارثي', 'users/100/quran-rec/standcmp.mp3', 1, 'empty', '[]', ?, ?, 'ما تيسر من سورة يوسف', 41.5, ?, 'yusuf_alharthi.mp3', 'Фаиз аль-Харис')`)
    .run(USER, Date.now() - 300, Date.now() - 300, JSON.stringify({ title: "ما تيسر من سورة يوسف", artist: "القارئ فايح الحارثي", album: "تلاوات خاشعة" }));
  // «Скрытые» (Mi 2026-12-23): две записи убраны из «Кто читает», с длинным названием и альбомом из файла и без подписей.
  const hid = db.prepare(`INSERT INTO quran_recordings (id, user_id, reciter_id, name_ru, name_ar, src_key, bytes, status, ranges, created_at, updated_at, title, duration, tags, file_name, review, hidden)
    VALUES (?, ?, ?, ?, '', 'users/100/quran-rec/standcmp.mp3', 1, 'ready', ?, ?, ?, ?, 185, ?, ?, ?, 1)`);
  hid.run("standhd1", USER, "own.recstandhd1", "Наше имя", '[{"surah":9,"from":60,"to":64}]', Date.now() - 200, Date.now() - 200, "Ат-Тауба 60–64",
    JSON.stringify({ title: "إنما الصدقات للفقراء والمساكين والعاملين عليها", artist: "القارئ فلان بن فلان", album: "تلاوات خاشعة - المجموعة الأولى من صلاة التراويح" }), "sadaqat.mp3", 1);
  hid.run("standhd2", USER, "own.recstandhd2", "", '[{"surah":2,"from":255,"to":255},{"surah":112,"from":1,"to":4}]', Date.now() - 100, Date.now() - 100, "", null, "telawa_12.mp3", 0);
}
const env = {
  DB: { prepare: (sql: string) => stmt(sql), async batch(list: { run(): Promise<unknown> }[]) { const out = []; for (const x of list) out.push(await x.run()); return out; } },
  ADMIN_IDS: String(USER), TELEGRAM_BOT_TOKEN: "1:x", R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET_NAME: "b",
  // «Контент-завод»: очереди на стенде нет, пост готовится сразу (ИИ подделан ниже).
  BUCKET, RENDER_QUEUE: { send: async (m: { rec?: string; factory?: string; lib?: string }) => { if (m.rec) void fakeRecording(m.rec); if (m.factory) setTimeout(() => void runFactoryMessage(env as never, m.factory!), 1500); } },
  OWNER_ID: String(USER), INTERNAL_SECRET: "stand", PUBLIC_URL: "http://localhost", QURAN_OWN_REC: "all", ANTHROPIC_API_KEY: "stand", ELEVENLABS_API_KEY: "stand",
};

// Стоки на стенде (STAND_STOCK=1): по 40 фото и видео на запрос. Адреса такие же, как у настоящих (их проверяет сервер), а
// странице они уходят как `/stand-stock/…`. Что искали, отдаёт `/api/stand/stock`. Слово «пусто» не находит ничего.
const searched: string[] = [];
if (process.env.STAND_STOCK) {
  Object.assign(env, { PIXABAY_API_KEY: "stand", PEXELS_API_KEY: "stand" });
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof u === "string" ? u : u instanceof URL ? u.href : u.url);
    const pix = url.hostname === "pixabay.com", pex = url.hostname === "api.pexels.com";
    if (!pix && !pex) return realFetch(u, init);
    const p = url.searchParams, q = p.get("q") ?? p.get("query") ?? "", video = url.pathname.includes("videos"), lang = p.get("lang") ?? p.get("locale") ?? "";
    searched.push(`${pix ? "pixabay" : "pexels"} ${video ? "видео" : "фото"} «${q}»${lang ? ` ${lang}` : ""}`);
    await new Promise((r) => setTimeout(r, 500));
    const list = /пусто/i.test(q) ? [] : Array.from({ length: Number(p.get("per_page")) }, (_, i) => i + 1);
    const at = (host: string, n: number) => `https://${host}/stand/${encodeURIComponent(q)}/${pix ? "px" : "pe"}${video ? "v" : ""}${n}.svg`;
    if (pix) return Response.json({ hits: list.map((n) => (video ? { tags: q, duration: 6 + (n % 9), videos: { medium: { url: at("cdn.pixabay.com", n), width: 1080, size: 1e6, thumbnail: at("cdn.pixabay.com", n) } } } : { tags: q, largeImageURL: at("cdn.pixabay.com", n), webformatURL: at("cdn.pixabay.com", n) })) });
    if (!video) return Response.json({ photos: list.map((n) => ({ alt: q, src: { large2x: at("images.pexels.com", n), medium: at("images.pexels.com", n) } })) });
    return Response.json({ videos: list.map((n) => ({ url: q, duration: 6 + (n % 9), image: at("images.pexels.com", n), video_files: [{ link: at("videos.pexels.com", n), file_type: "video/mp4", width: 1080, height: 1920, fps: 30, size: 1e6 }] })) });
  }) as typeof fetch;
}
const STOCK_URL = /https:\/\/((?:cdn\.pixabay|images\.pexels|videos\.pexels)\.com)\/stand\//g;
const stockSvg = (q: string, n: string) => {
  const h = [...q].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7), i = Number(n.replace(/\D/g, "")) % 9;
  const text = q.replace(/[&<>]/g, "").split(" ").map((w, k) => `<text x="270" y="${430 + k * 66}">${w}</text>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="540" height="960" viewBox="0 0 540 960"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${h},48%,${70 - i * 3}%)"/><stop offset="1" stop-color="hsl(${h + 30},52%,${30 - i * 2}%)"/></linearGradient></defs><rect width="540" height="960" fill="url(#g)"/><g font-family="sans-serif" font-size="58" fill="#fff" text-anchor="middle">${text}<text x="270" y="330" font-size="88">${n}</text></g></svg>`;
};

// «Мои фото» (STAND_STOCK=1): семь своих фото, на каждом «Моё фото» и номер.
if (process.env.STAND_STOCK) {
  const add = db.prepare(`INSERT INTO photos (id, user_id, key, type, source, name, status, created_at) VALUES (?, ?, ?, 'image', 'upload', ?, 'ready', ?)`);
  for (let n = 1; n <= 7; n++) {
    const id = `00000000-0000-4000-8000-00000000000${n}`, key = `users/${USER}/photos/${id}.svg`;
    stored.set(key, stockSvg("Моё фото", String(n)));
    add.run(id, USER, key, `Фото ${n}`, 1000 - n);
  }
}

// Диктор ElevenLabs на стенде: два голоса, вместо речи тон по длине текста и равномерная разметка по знакам. Что ушло диктору
// (ударения, пометки интонации), отдаёт `/api/stand/voice`.
const voiced: { text: string; model: string }[] = [];
{
  const realFetch = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
    const url = typeof u === "string" ? u : u instanceof URL ? u.href : u.url;
    if (!url.includes("api.elevenlabs.io")) return realFetch(u, init);
    if (url.endsWith("/v1/voices")) return Response.json({ voices: [{ voice_id: "standvoice1", name: "Сидор", category: "professional", labels: { gender: "male" } }, { voice_id: "standvoice2", name: "Анна", category: "professional", labels: { gender: "female" } }] });
    if (!url.includes("/text-to-speech/")) return Response.json({ detail: "stand" }, { status: 404 });
    const b = JSON.parse(String(init?.body ?? "{}")) as { text: string; model_id: string };
    voiced.push({ text: b.text, model: b.model_id });
    const chars = [...b.text], sec = Math.max(0.6, chars.length / 14);
    const audio = execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", `sine=frequency=220:duration=${sec.toFixed(2)}`, "-ac", "1", "-b:a", "48k", "-f", "mp3", "pipe:1"], { maxBuffer: 1 << 26 });
    return Response.json({ audio_base64: audio.toString("base64"), alignment: { characters: chars, character_start_times_seconds: chars.map((_, i) => i / 14), character_end_times_seconds: chars.map((_, i) => (i + 1) / 14) } });
  }) as typeof fetch;
}

// ИИ на стенде (api.anthropic.com из сессии закрыт): «Цитаты из тафсиров» получают 8 мест по всему тексту по
// 2 предложения с пометкой «перевод стенда», выжимка — одну строку. Тексты книг настоящие (spa5k на GitHub открыт).
{
  const realFetch = globalThis.fetch;
  const baseTags = ["meaning", "lang", "aqida", "nuzul", "history", "hadith"];
  globalThis.fetch = (async (u: string | URL | Request, init?: RequestInit) => {
    const url = typeof u === "string" ? u : u instanceof URL ? u.href : u.url;
    if (!url.includes("api.anthropic.com")) return realFetch(u, init);
    const req = JSON.parse(String(init?.body ?? (u as Request).body ?? "{}"));
    const msg = String(req.messages?.[0]?.content ?? "");
    const reply = (text: string) => Response.json({ id: "stand", type: "message", role: "assistant", model: req.model, content: [{ type: "text", text }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
    // «Текст для диктора» (saytext.js): номера списка убраны, ударение на первой гласной длинного слова, тон у абзаца со словом
    // «гнев», пауза в конце. Ответ потоком, как у настоящего ИИ.
    if (String(req.system).startsWith("You prepare Russian texts for a professional narrator")) {
      await new Promise((r) => setTimeout(r, 1500));
      const text = [...msg.matchAll(/<p n="(\d+)">([\s\S]*?)<\/p>/g)].map((m) => {
        const say = m[2]!.replace(/(^|\n|[.!?»] )(?:(?:Первое|Второе|Третье|Четвёртое|Пятое): |\d+[.)] )(\p{Ll}?)/gu, (_, b, c) => b + c.toUpperCase())
          .replace(/\p{Script=Cyrillic}{6,}/gu, (w) => w.replace(/[аеиоуыэюя]/i, "$&\u0301"));
        return `<p n="${m[1]}">${/гнев|как ты смеешь/i.test(m[2]!) ? "[возмущённо] " : ""}${say} [пауза]</p>`;
      }).join("\n");
      const ev = (type: string, d: object) => `event: ${type}\ndata: ${JSON.stringify({ type, ...d })}\n\n`;
      return new Response(ev("message_start", { message: { id: "stand", type: "message", role: "assistant", model: req.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } })
        + ev("content_block_start", { index: 0, content_block: { type: "text", text: "" } }) + ev("content_block_delta", { index: 0, delta: { type: "text_delta", text } }) + ev("content_block_stop", { index: 0 })
        + ev("message_delta", { delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 1 } }) + ev("message_stop", {}), { headers: { "content-type": "text/event-stream" } });
    }
    // «Тафсир» треда «Коран по темам»: писатель стоит на первых строках первых двух книг, хадиса к этим аятам у него нет;
    // второе чтение ошибок не находит.
    if (String(req.system).startsWith("You write the tafsir that stands in the description")) {
      await new Promise((r) => setTimeout(r, 2500));
      const [material, task] = (req.messages[0].content as { text: string }[]).map((b) => b.text) as [string, string];
      const asked = /asks for a text of this very step:\n(\w+)/.exec(task)?.[1], ladder = [...task.matchAll(/^\d+\. (\w+) \(/gm)].map((m) => m[1]!);
      const passed = (list: string[]) => list.map((step) => ({ step, why: "[стенд] К этим аятам в книгах ничего нет" }));
      if (asked === "sunna") return reply(JSON.stringify({ passed: passed(["sunna"]), step: "none", text: [], sources: [] }));
      const step = asked ?? ladder[Math.min(2, ladder.length - 1)]!, at = Number(/^AYAHS OF THE TOPIC: .*?, \d+:(\d+)/m.exec(material)![1]);
      const books = [...material.matchAll(/^=== (B\d+) · (.+?), «[^\n]*\n(\d+): (.*)$/gm)].slice(0, 2);
      return reply(JSON.stringify({
        passed: passed(asked ? [] : ladder.slice(0, ladder.indexOf(step))), step,
        text: [`[Текст стенда, ступень ${step}] Что стоит за этими словами, если читать их вместе? Первым на это отвечает ${books[0]![2]}: связка держится на одной мысли, и каждый её аят ведёт к следующему.`, `Вторым о том же говорит ${books[1]?.[2] ?? books[0]![2]}: начало связки задаёт вопрос, середина готовит к ответу, а последние слова его дают.`, "Так вся связка становится одним рассказом, и последний аят в ней стоит не случайно."],
        sources: books.map((b) => ({ id: b[1], from: Number(b[3]), to: Number(b[3]), ayah: at, ru: `[Перевод стенда] ${"слово за словом, как в книге, ".repeat(Math.ceil(b[4]!.length / 24))}и так до конца места.` })),
      }));
    }
    if (String(req.system).startsWith("You are the last reader of a short Russian tafsir")) { await new Promise((r) => setTimeout(r, 1500)); return reply('{"problems":[]}'); }
    // «Контент-завод»: наказ цикла и выбор кусочков для поста (первое предложение каждого третьего места, у первого — слово аята).
    if (String(req.system).startsWith("You write a short instruction")) return reply("[наказ стенда] Выбирай места, где автор объясняет трудное слово аята. Не бери цепочки передатчиков и пересказ. Иди по порядку аятов.");
    // «Руку по темам»: руку делится пополам на две темы.
    if (String(req.system).startsWith("You plan the reels")) {
      const ns = [...msg.matchAll(/^(\d+) · /gm)].map((m) => Number(m[1]));
      const a = ns[0] ?? 1, z = ns.at(-1) ?? a, mid = Math.max(a, Math.floor((a + z) / 2));
      return reply(JSON.stringify([{ from: a, to: mid, title: "[тема стенда] Первая половина", focus: "Почему Аллах начал так и что связывает эти аяты", change: "split" }, ...(mid < z ? [{ from: mid + 1, to: z, title: "[тема стенда] Вторая половина", focus: "Главная мысль и её довод" }] : [])]));
    }
    // Шаг 3: пост из блокнота — короткий текст стенда с первыми словами двух кусочков блокнота.
    if (String(req.system).startsWith("You write the commentary")) {
      const items = [...msg.matchAll(/^\d+\. .*\n(.*)$/gm)].map((m) => m[1]!.slice(0, 120));
      await new Promise((r) => setTimeout(r, 700));
      return reply(`[пост стенда] Суть этих аятов: ${items[0] ?? "…"}\n\nДовод: ${items[1] ?? "…"}`);
    }
    if (String(req.system).startsWith("You choose authentic hadiths")) return Response.json({ content: [{ type: "text", text: '{"take":[1,2,3]}' }], stop_reason: "end_turn" });
    if (String(req.system).startsWith("You are the editor")) {
      const qs = [...new Set([...msg.matchAll(/^\[(\d+)\.1\] /gm)].map((m) => Number(m[1])))];
      return reply(JSON.stringify(qs.filter((_, i) => i % 3 === 0).slice(0, 5).map((n, i) => ({ q: n, s: 1, e: 1, ...(i === 0 ? { word: "قَوْلًا ثَقِيلًا" } : {}), ...(/"point":true/.test(String(req.system)) ? { g: i < 3 ? 1 : 2, ...(i === 1 || i === 4 ? { point: true } : {}) } : {}) }))));
    }
    // «Языковой разбор аята»: ответ в виде образца Mi (аль-Фатиха 1:1, сокращённо), с пометкой стенда.
    if (msg.includes("Тексты к этому аяту из книг:")) {
      await new Promise((r) => setTimeout(r, 900));
      return reply([
        "Это начало суры и всего Корана: с имени Аллаха начинается каждое дело. [разбор стенда]", "", "Источник: Ибн Касир, «Тафсир аль-Куран аль-Азым».", "", "⸻", "",
        "## Разбор по смысловым словосочетаниям", "", "1. بِسْمِ اللَّهِ", "", "**Перевод**", "", "«Во имя Аллаха». [разбор стенда]", "", "---", "",
        "1. التفسير اللغوي", "", "[Тафсир: Абу Хайян] Предлог بِ здесь не просто означает «с»: Абу Хайян называет его باء الاستعانة.", "", "[Размышление] Отсюда можно понять, что начало дела связано с именем Аллаха.", "",
        "2. Неочевидный перевод", "", "[Грамматика] В аяте отсутствует глагол. Не сказано:", "", "أبدأ باسم الله", "", "Человек может понимать:", "", "- начинаю читать;", "- начинаю есть;", "- начинаю молитву.", "",
        "⸻", "", "2. الرَّحْمَٰنِ الرَّحِيمِ", "", "Перевод", "", "«Милостивого, Милующего».", "", "1. Редкая форма слова", "", "الرَّحْمَٰن", "", "Построено по модели فَعْلان.", "",
        "📖 Коран объясняет Коран", "", "Ибн Касир приводит аят:", "", "{{27:30}}", "", "Источник: Ибн Касир.", "",
        msg.includes("Разбор предыдущего аята") ? "[стенд: ИИ получил разбор предыдущего аята]" : "[стенд: разбора предыдущего аята нет]", "",
        "⸻", "", "Общий смысл аята", "", "Аллах учит верующего, что любое благое дело должно начинаться с обращения к Нему.", "",
        "⸻", "", "Почему аят построен именно так?", "", "* действие начинается только с именем Аллаха;", "* первое качество, которым Аллах представляется Своим рабам, — это милость.",
      ].join("\n"));
    }
    if (!msg.includes("по предложениям:")) return reply("Выжимка на стенде: здесь будет короткий пересказ тафсира.");
    const lines = [...msg.matchAll(/^\[(\d+)\] (.*)$/gm)].map((m) => ({ n: Number(m[1]), t: m[2]! }));
    const ayahs = [...msg.matchAll(/^(\d+): /gm)].map((m) => Number(m[1]));
    const ar = /Translate in the manner/.test(String(req.system));
    // «Логика связки»: свои темы и пояснение «что уловил автор».
    const logic = /"why"/.test(String(req.system));
    const tags = logic ? ["link", "why", "word", "order", "accent"] : /The point: where the author/.test(String(req.system)) ? ["nuzul", "why", "link", "word", "lesson", "gram"] : baseTags;
    const picks = [];
    const step = Math.max(3, Math.floor(lines.length / 8));
    for (let i = 0; i + 1 < lines.length && picks.length < 8; i += step) {
      picks.push({ s: lines[i]!.n, e: lines[i + 1]!.n, tag: tags[picks.length % tags.length], ayah: ayahs[Math.floor(ayahs.length / 2)] ?? null, ...(ar ? { ru: `[перевод стенда] ${lines[i]!.t.slice(0, 160)}` } : {}), ...(logic ? { why: "[пояснение стенда] Автор видит, что этот аят объясняет приказ предыдущего: он стоит вставкой между двумя частями." } : {}) });
    }
    await new Promise((r) => setTimeout(r, 400));
    return reply(JSON.stringify(picks));
  }) as typeof fetch;
}

// Пачка: у другого человека уже разобран файл «Аят аль-Курси» (содержимое «kursi-demo»): тот же файл у нас — готово сразу.
{
  const sha = (await import("node:crypto")).createHash("sha256").update("kursi-demo").digest("hex");
  stored.set("users/200/quran-rec/standdnr.mp3", "kursi-demo");
  db.prepare(`INSERT INTO quran_recordings (id, user_id, reciter_id, name_ru, src_key, status, ranges, found, created_at, updated_at, sha)
    VALUES ('standdnr', 200, 'own.recstanddnr', 'Чужое имя', 'users/200/quran-rec/standdnr.mp3', 'ready', '[{"surah":2,"from":255,"to":255}]', '[{"surah":2,"from":255,"to":255}]', 1, 1, ?)`).run(sha);
}

// «Своя запись» на стенде: контейнера нет, поэтому «слушает» и «режет» подделка: через пару секунд «находит»
// Ат-Таубу 128–129 (или аяты, которые указали), потом пишет разметку и «готово». Файлы аятов не создаются.
async function fakeRecording(id: string) {
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const row = () => db.prepare(`SELECT * FROM quran_recordings WHERE id = ?`).get(id) as unknown as RecRow;
  const r0 = row();
  const jobId = recJobId(r0);
  const token = await callbackToken("stand", jobId);
  const cb = (b: object) => handleRecCallback(env as never, jobId, token, b as never);
  await wait(500);
  // Пачка (Mi 2026-12-17): аяты по имени файла, отпечаток по имени без «копия», тегов исполнителя нет (имя из имени файла).
  if (r0.batch_id) {
    const base = r0.file_name.replace(/\s*(копия|\(\d\))\s*/gi, "").replace(/\.\w+$/, "");
    let h = 7;
    for (const ch of base) h = (Math.imul(h, 31) + ch.charCodeAt(0)) >>> 0;
    const fp = Buffer.from(new Uint32Array(Array.from({ length: 120 }, (_, i) => (Math.imul(h + i * 2654435761, 2246822519) ^ (h >>> 3)) >>> 0)).buffer).toString("base64");
    if (r0.status === "finding" && r0.fp === null) await cb({ status: "fp", fp });
    if (r0.status === "finding" && r0.tags === null) await cb({ status: "tags", title: "", artist: "", album: "" });
    await wait(700);
    if (/не узна/i.test(r0.file_name)) { await cb({ status: "found", passages: [], heard: [[1.5, "قال"], [2.1, "يبني"], [4, "لاتقصص"]], hints: [] }); return; }
    const pick = [[2, 255, 255], [1, 1, 7], [112, 1, 4], [36, 1, 12], [9, 128, 129], [2, 285, 286]][((h ^ (h >>> 11)) >>> 0) % 6]!;
    const ranges = r0.status === "cutting" && r0.ranges ? JSON.parse(r0.ranges) : [{ surah: pick[0], from: pick[1], to: pick[2] }];
    const plan = (await (await cb({ status: "found", passages: ranges, duration: 40 })).json()) as { ayahs?: unknown[] };
    if (!plan.ayahs) return;
    await wait(600);
    stored.set(`quran-own/${r0.reciter_id}/timing/rec.json`, JSON.stringify({ ayahs: plan.ayahs.map((_, i) => ({ start: i * 10, end: i * 10 + 9, from: i * 10, to: i * 10 + 9.5, conf: -0.5 })) }));
    await cb({ status: "done", ayahs: plan.ayahs.length, lowConf: /провер/i.test(r0.file_name) ? [0] : [], joins: 0, repeats: 0 });
    return;
  }
  // Название, чтец и обложка «из файла» (обложка стенда — logo.png вместо картинки из MP3).
  if (r0.status === "finding" && r0.tags === null) {
    stored.set(`quran-own/${r0.reciter_id}/cover-${r0.created_at.toString(36)}.jpg`, fs.readFileSync(path.join(here, "page/logo.png")));
    await cb({ status: "tags", title: "الفاتحة وأواخر سورة التوبة", artist: "مشاري راشد العفاسي", album: "تلاوات", cover: true });
  }
  for (const p of [0.2, 0.5, 0.8]) { await wait(900); await cb({ status: "progress", progress: p }); }
  const ranges = r0.status === "cutting" && r0.ranges ? JSON.parse(r0.ranges) : [{ surah: 9, from: 128, to: 129 }];
  const plan = (await (await cb({ status: "found", passages: ranges, duration: 40 })).json()) as { ayahs?: unknown[] };
  if (!plan.ayahs) return;
  for (const p of [0.3, 0.7]) { await wait(900); await cb({ status: "progress", progress: p }); }
  stored.set(`quran-own/${r0.reciter_id}/timing/rec.json`, JSON.stringify({ ayahs: plan.ayahs.map((_, i) => ({ start: i * 10, end: i * 10 + 9, from: i * 10, to: i * 10 + 9.5, conf: -0.5 })) }));
  await cb({ status: "done", ayahs: plan.ayahs.length, lowConf: [], joins: 1, repeats: 2 });
}

// Фото видов: как ответ стоков, только свои файлы.
const photos = photosDir ? fs.readdirSync(photosDir).filter((n) => /\.(jpe?g|png|webp|svg)$/i.test(n) && !n.startsWith("_")).sort() : [];
const photoUrl = (i: number) => (photos.length ? `/photos/${encodeURIComponent(photos[i % photos.length]!)}` : "/stand/mount.svg");
const CARDS = [QURAN_STD_CARD, ...QURAN_PIN_LOOKS];
stored.set("quran-cache/look-bgs.json", JSON.stringify({ at: Date.now(), bgs: Object.fromEntries(CARDS.map((l, i) => [l.id, { url: photoUrl(i), thumb: photoUrl(i), title: l.bg.title, q: l.bg.q }])) }));
// Кадры по теме вида для плашки «Фон» единого экрана (/quran/look-shots): те же свои фото, по 12 на вид.
for (const [i, l] of CARDS.entries()) for (const f of ["v", "h"]) {
  stored.set(`quran-cache/look-shots/${l.id}-${f}.json`, JSON.stringify({ at: Date.now(), shots: Array.from({ length: 12 }, (_, k) => ({ type: "image", url: photoUrl(i + k), thumb: photoUrl(i + k) })) }));
}

// Свой чтец стенда `own.stand`: в Фатихе аяты 3 и 4 прочитаны без остановки (проверка карточки связанных аятов).
// Записи аятов Фатихи у Мишари и у `own.stand` (тон 0,9 с между тишиной): ▶ играет их слитно (seamless.js). Ссылки R2
// стенд не обслуживает: проверочный скрипт подменяет ответ (Playwright `page.route` на *.r2.cloudflarestorage.com).
for (let n = 1; n <= 7; n++) for (const r of ["ar.alafasy", "own.stand"]) stored.set(`quran-cache/audio/${r}/${n}.mp3`, fs.readFileSync(path.join(here, "page/ayah.mp3")));
stored.set("quran-own/own.stand/timing/001.json", JSON.stringify({ ayahs: Array.from({ length: 7 }, (_, i) => ({ from: i * 5, to: i * 5 + 5, start: i * 5 + 0.2, end: i * 5 + 4.8, joined: i === 2 })) }));

// «Свои чтецы» (загрузка в админке, `/admin/?tab=reciters`): с STAND_RECITERS=1 два чтеца с готовыми сурами, имена почти
// одинаковые; у второго нет Аль-Фатихи.
if (process.env.STAND_RECITERS) {
  const rec = db.prepare(`INSERT INTO own_reciters (id, name_ru, name_ar, public, created_by, created_at) VALUES (?, ?, '', 0, ?, ?)`);
  const sur = db.prepare(`INSERT INTO own_reciter_surahs (reciter_id, surah, src_key, file_name, bytes, status, duration, updated_at) VALUES (?, ?, ?, ?, 5000000, 'ready', 600, 1)`);
  for (const [id, name, from] of [["own.stand", "Неизвестный исполнитель", 1], ["own.standtwo", "Неизвестный исполнитель 2", 78]] as const) {
    rec.run(id, name, USER, from);
    for (let s = from; s <= 114; s++) sur.run(id, s, `quran-own/${id}/surah/${String(s).padStart(3, "0")}.mp3`, `${String(s).padStart(3, "0")}.mp3`);
  }
}

// «Мои стили» карточками в ленте (Mi 2026-12-20): с STAND_MY_STYLES=1 у человека два своих стиля — «Мой 22» (готовый вид
// с другим цветом и обводкой), «Перевод сверху» (перевод над аятом, блок не по центру) и «Из стандартного» (стандартный стиль
// Корана, как его сохраняет редактор: блок не по центру, перевод под аятом), как их сохраняет редактор.
const MY_STYLES = process.env.STAND_MY_STYLES ? (() => {
  const a = QURAN_PIN_LOOKS[1]!.style, b = QURAN_PIN_LOOKS[3]!.style;
  return [
    { id: "my22", name: "Мой 22", style: { ...a, color: "#FFE9A8", outlinePx: 3, outlineColor: "#1A1206" } },
    { id: "mytop", name: "Перевод сверху", style: { ...b, positionY: 0.7, deco: { ...b.deco, center: false }, translation: { ...b.translation, place: "above", color: "#B8E1FF" } } },
    { id: "mystd", name: "Из стандартного", style: FACTORY_QURAN_STYLE },
  ];
})() : [];
if (MY_STYLES.length) db.prepare(`UPDATE users SET text_presets = ? WHERE id = ?`).run(JSON.stringify(MY_STYLES), USER);

// Идущий тред с автомонтажом (Mi 2026-12-26: шаг «Автомонтаж» показывает собранные ролики и пост каждого).
const CLIPS = [["0x1b2a3a", "0xc9a35a"], ["0x0f2b24", "0x7fb59b"], ["0x2a1b33", "0xd08c6a"], ["0x10202f", "0x6fa3c9"]];
if (process.env.STAND_THREAD) {
  const now = Date.now(), id = "standth", times = ["12:00"], tz = 180, prefs = { reciter: "ar.husary" };
  await saveAccount(env as never, USER, "youtube", { access: "a", refresh: "r", expiresIn: 3600 }, { name: "Басаир", handle: "@basair_tafsir", remoteId: "UC1" });
  await saveAccount(env as never, USER, "telegram", null, { name: "Басаир | بصائر", handle: "@BASAIR_tafsir", remoteId: "-1001" });
  const settings = { read: true, auto: true, check: true, cut: "topics", start: { surah: 78, ayah: 1 }, end: { surah: 114, ayah: 6 }, ahead: 3, times, tz, reciter: "ar.husary" };
  db.prepare(`INSERT INTO factory_cycles (id, user_id, name, settings, status, template, cursor, created_at, updated_at) VALUES (?, ?, 'Коран по темам', ?, 'active', ?, '79:15', ?, ?)`)
    .run(id, USER, JSON.stringify(settings), JSON.stringify({ ...prefs, render: { reciter: "ar.husary", format: "9:16" } }), now, now);
  await putLane(env as never, USER, id, { name: "Коран по темам", times, tz });
  const dir = fs.mkdtempSync(path.join(process.env.TMPDIR ?? "/tmp", "stand-thread-"));
  const topics: [string, number, number, number, string][] = [["Спор о великой вести", 78, 1, 5, "out"], ["Знамения творения земли", 78, 6, 16, "queue"], ["День воздаяния", 78, 17, 20, "hold"], ["Геенна для преступивших", 78, 21, 30, "hold"], ["Награда богобоязненных", 78, 31, 36, "build"]];
  for (const [i, [theme, surah, from, to, state]] of topics.entries()) {
    const n = i + 1, job = `th${n}`, key = `users/${USER}/outputs/${job}.mp4`, ready = state !== "build";
    if (ready) {
      const file = path.join(dir, `${n}.webm`), [a, b] = CLIPS[i % CLIPS.length]!;
      execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `gradients=s=270x480:c0=${a}:c1=${b}:x0=0:y0=0:x1=60:y1=480:d=8:r=10:speed=0.00001`, "-pix_fmt", "yuv420p", "-c:v", "libvpx", "-b:v", "200k", file]);
      stored.set(key, fs.readFileSync(file));
    }
    const ayahs = (await postAyahs(env as never, { surah, from, to }).catch(() => [])).map((x) => ({ key: `${surah}:${x.n}`, ar: x.ar, tr: x.tr }));
    db.prepare(`INSERT INTO factory_posts (id, cycle_id, user_id, n, surah, ayah_from, ayah_to, state, content, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(`tp${n}`, id, USER, n, surah, from, to, state === "out" ? "published" : "ready", JSON.stringify({ theme: { title: theme } }), now, now);
    db.prepare(`INSERT INTO projects (id, user_id, source_key, title, created_at) VALUES (?, ?, 'k', ?, ?)`).run(`pr${n}`, USER, `Коран по темам №${n}`, now);
    db.prepare(`INSERT INTO jobs (id, project_id, user_id, chat_id, status, brandbook, text_spec, paid_with, output_key, output_bytes, duration_sec, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'plan', ?, ?, ?, ?, ?)`)
      .run(job, `pr${n}`, USER, USER, ready ? "done" : "rendering", JSON.stringify({ format: "9:16" }), JSON.stringify({ output: "reel", quran: { reciter: "ar.husary", ranges: [{ surah, from, to }], ayahs } }), ready ? key : null, ready ? 48e6 + n : null, ready ? 40 + n * 13 : null, now - (6 - n) * 36e5, now - (6 - n) * 36e5 + 212e3);
    await enqueue(env as never, USER, job, { lane: id, ord: n, postId: `tp${n}`, hold: state === "hold" || state === "build" });
    if (state === "out") db.prepare(`UPDATE publish_queue SET status = 'out', slot_at = ? WHERE job_id = ?`).run(now - 864e5, job);
  }
  // Ещё три треда с тем же названием (Mi 2026-12-26: «четыре темы появилось, и какую я сейчас создал, фиг его знает»): на паузе;
  // тестовый, пробный готов; тестовый, созданный только что.
  const more = (key: string, status: string, over: object, look: boolean, made: number, cursor: string) => db.prepare(`INSERT INTO factory_cycles (id, user_id, name, settings, status, template, cursor, created_at, updated_at) VALUES (?, ?, 'Коран по темам', ?, ?, ?, ?, ?, ?)`)
    .run(key, USER, JSON.stringify({ ...settings, ...over }), status, look ? JSON.stringify({ ...prefs, render: { reciter: "ar.husary", format: "9:16" } }) : null, cursor, made, made);
  db.prepare(`UPDATE factory_cycles SET created_at = ? WHERE id = ?`).run(now - 4 * 864e5, id);
  more("standpause", "paused", { start: { surah: 58, ayah: 1 }, end: { surah: 66, ayah: 12 } }, true, now - 864e5, "58:1");
  more("standmade", "active", { trial: true }, true, now - 3 * 36e5, "78:6");
  more("standnew", "draft", { trial: true, start: { surah: 67, ayah: 1 }, end: { surah: 77, ayah: 50 } }, false, now, "67:1");
  db.prepare(`INSERT INTO factory_posts (id, cycle_id, user_id, n, surah, ayah_from, ayah_to, state, content, created_at, updated_at) VALUES ('tptry', 'standmade', ?, 1, 78, 1, 5, 'ready', ?, ?, ?)`).run(USER, JSON.stringify({ theme: { title: "Спор о великой вести" } }), now, now);
  db.prepare(`INSERT INTO projects (id, user_id, source_key, title, created_at) VALUES ('prtry', ?, 'k', 'Коран по темам', ?)`).run(USER, now);
  db.prepare(`INSERT INTO jobs (id, project_id, user_id, chat_id, status, brandbook, text_spec, paid_with, output_key, output_bytes, duration_sec, created_at, updated_at) SELECT 'thtry', 'prtry', user_id, chat_id, status, brandbook, text_spec, paid_with, output_key, output_bytes, duration_sec, ?, ? FROM jobs WHERE id = 'th1'`).run(now, now);
  db.prepare(`INSERT INTO publications (id, user_id, job_id, chat_id, platform, status, privacy, trial, created_at, updated_at) VALUES ('pbtry', ?, 'thtry', ?, 'youtube', 'draft', 'unlisted', 'standmade', ?, ?)`).run(USER, USER, now, now);
}

const api = new Hono<any>();
api.use("*", async (c, next) => { c.set("user", { id: USER }); await next(); });
if (process.env.STAND_THREAD) api.route("/publish", publish);
// Длину ролика страница считает сама, когда сервер не ответил: файлы чтецов со стенда недоступны.
api.post("/quran/timeline", (c) => c.json({ error: "stand" }, 502));
api.route("/quran", quran);
api.route("/factory", factory);
api.route("/admin", admin);
api.route("/library", library);
api.route("/text-reels", textReels);
api.get("/fonts", async (c) => c.json(await fontsAnswer(env as never)));
// Последний вариант и «Мои стили» — теми же функциями, что в боте, в подставной базе (Mi 2026-12-24: «Сохранить как»).
api.get("/text-style", async (c) => c.json({ style: await getTextStyle(env as never, USER) }));
api.put("/text-style", async (c) => { const style = parseTextStyle((await c.req.json()).style)!; await saveTextStyle(env as never, USER, style); return c.json({ style }); });
api.get("/text-presets", async (c) => c.json(await listMyLooks(env as never, USER)));
api.post("/text-presets", async (c) => { const b = await c.req.json(); return c.json(await addMyLook(env as never, USER, String(b.name ?? ""), parseTextStyle(b.style)!)); });
api.put("/text-presets/:id", async (c) => { const b = await c.req.json(); return c.json(await updateMyLook(env as never, USER, c.req.param("id"), { name: b.name, style: b.style === undefined ? undefined : parseTextStyle(b.style)! })); });
api.delete("/text-presets/:id", async (c) => c.json(await deleteMyLook(env as never, USER, c.req.param("id"))));
api.get("/photos", async (c) => c.json({ photos: await listPhotos(env as never, USER) }));
api.post("/photos", async (c) => c.json(await startPhotoUpload(env as never, USER, await c.req.json().catch(() => ({})))));
api.post("/photos/:id/done", async (c) => c.json(await finishPhotoUpload(env as never, USER, c.req.param("id"))));
api.put("/photos/:id/poster", async (c) => c.json(await savePoster(env as never, USER, c.req.param("id"), await c.req.arrayBuffer())));
api.delete("/photos/:id", async (c) => c.json(await deletePhoto(env as never, USER, c.req.param("id"))));
api.get("/logo", (c) => c.json({ enabled: false, corner: "topRight", widthPx: 180, opacity: 0.85, has: false, url: null }));
// «Настройки → QR-код» (Mi 2026-12-21): ui-prefs как в боте (routes.ts), в подставной базе.
api.get("/ui-prefs", async (c) => c.json(await readUiPrefs(env as never, USER)));
api.put("/ui-prefs", async (c) => {
  const prefs = mergeUiPrefs(await readUiPrefs(env as never, USER), await c.req.json().catch(() => null));
  db.prepare(`UPDATE users SET ui_prefs = ? WHERE id = ?`).run(JSON.stringify(prefs), USER);
  return c.json(prefs);
});
// Сборка на стенде: контейнера нет, задача стоит «в очереди», пока её не отменят («Отменить сборку», Mi 2026-12-21).
api.get("/jobs/:id", async (c) => {
  const j = await getJob(env as never, c.req.param("id"));
  if (!j) return c.json({ error: "not_found" }, 404);
  const key = j.status === "done" ? j.output_key : null;
  return c.json({ id: j.id, status: j.status === "error" && j.error === JOB_CANCELLED ? "cancelled" : j.status,
    ...(key && stored.has(key) ? { downloadUrl: `/stand-r2/${key}`, durationSec: j.duration_sec, buildSec: 212, file: { ext: "mp4", width: 1080, height: 1920, fps: 30, bytes: j.output_bytes } } : {}) });
});
api.post("/jobs/:id/cancel", async (c) => {
  const j = await getJob(env as never, c.req.param("id"));
  if (!j) return c.json({ error: "not_found" }, 404);
  return c.json(await cancelJob(env as never, j, async () => {}));
});
// Что ушло бы в сборку: настройки кадра и задание. Нужно, чтобы нарисовать настоящий кадр libass и сверить с карточкой.
api.get("/stand/voice", (c) => c.json(voiced));
api.get("/stand/stock", (c) => c.json(searched));
api.get("/stand/jobs", (c) => c.json(db.prepare(`SELECT id, status, brandbook, text_spec FROM jobs ORDER BY created_at DESC LIMIT 20`).all()));
// Контейнера на стенде нет: задача «собралась» по слову проверки, ролик — короткое видео из папки стенда.
api.post("/stand/jobs/:id/done", (c) => c.json(db.prepare(`UPDATE jobs SET status = 'done', progress = 1, output_key = 'stand/reel.mp4', duration_sec = 20, output_bytes = 5000000, updated_at = ? WHERE id = ?`).run(Date.now(), c.req.param("id"))));
api.all("*", (c) => c.json({}));

// Шрифты страницы: вместо Google Fonts свои файлы из media-engine/fonts.
const FONTS: [string, number, string][] = [
  ["Forum", 400, "Forum-Regular.ttf"], ["Cormorant Garamond", 600, "CormorantGaramond-SemiBold.ttf"], ["Manrope", 700, "Manrope-Bold.ttf"],
  ["Aref Ruqaa", 700, "ArefRuqaa-Bold.ttf"], ["Amiri", 700, "Amiri-Bold.ttf"], ["Amiri Quran", 400, "AmiriQuran-Regular.ttf"],
  ["Scheherazade New", 700, "ScheherazadeNew-Bold.ttf"], ["Noto Naskh Arabic", 700, "NotoNaskhArabic-Bold.ttf"], ["Lateef", 700, "Lateef-Bold.ttf"],
  ["Noto Kufi Arabic", 800, "NotoKufiArabic-ExtraBold.ttf"], ["Tenor Sans", 400, "TenorSans-Regular.ttf"],
  // Сноска «Источник».
  ["Golos Text", 500, "GolosText-Medium.ttf"], ["Golos Text", 700, "GolosText-Bold.ttf"],
  // QR-код и «Настройки → QR-код».
  ["Oswald", 600, "Oswald-SemiBold.ttf"], ["Reem Kufi", 700, "ReemKufi-Bold.ttf"], ["El Messiri", 700, "ElMessiri-Bold.ttf"], ["Cairo", 800, "Cairo-ExtraBold.ttf"],
  ["Roboto Condensed", 800, "RobotoCondensed-ExtraBold.ttf"], ["PT Sans Narrow", 700, "PTSansNarrow-Bold.ttf"], ["Montserrat", 800, "Montserrat-ExtraBold.ttf"],
  // «Нумерация»: шрифты оформлений подписи «Сура · аят».
  ["Philosopher", 700, "Philosopher-Bold.ttf"], ["Yeseva One", 400, "YesevaOne-Regular.ttf"], ["Abril Fatface", 400, "AbrilFatface-Regular.ttf"], ["Fredericka the Great", 400, "FrederickatheGreat-Regular.ttf"],
  ["Marck Script", 400, "MarckScript-Regular.ttf"], ["Alice", 400, "Alice-Regular.ttf"], ["Playfair Display", 700, "PlayfairDisplay-Bold.ttf"],
];
const fontsCss = FONTS.filter(([, , f]) => fs.existsSync(path.join(fontsDir, f)))
  .map(([family, weight, f]) => `@font-face{font-family:"${family}";font-weight:${weight};src:url("/stand/fonts/${f}");font-display:swap}`).join("\n");

// «Библиотека тафсиров»: места, вычитанные руками, лежат в коде; русские книги целиком на стенде не наполняются.
await runLibraryMessage(env as never, 0);
/** Работа «после ответа» (waitUntil) на стенде идёт сама. */
const CTX = { waitUntil: (p: Promise<unknown>) => void p.catch((e) => console.warn("стенд, после ответа:", e)), passThroughOnException() {}, props: {} };

const TYPES: Record<string, string> = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".otf": "font/otf", ".ttf": "font/ttf" };
const send = (res: http.ServerResponse, code: number, type: string, data: string | Buffer) => { res.writeHead(code, { "content-type": type, "cache-control": "no-store" }); res.end(data); };

http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://stand");
  const u = decodeURIComponent(url.pathname);
  try {
    if (u.startsWith("/stand-upload/")) {
      // Загрузка записи вместо хранилища R2: файл кладётся туда, где его ищет сервер.
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const r = db.prepare(`SELECT src_key FROM quran_recordings WHERE id = ?`).get(path.basename(u)) as { src_key: string } | undefined;
      if (r) stored.set(r.src_key, Buffer.concat(chunks));
      res.writeHead(200, { "access-control-allow-origin": "*" });
      return res.end();
    }
    if (u.startsWith("/dl/rec/")) {
      const r = await recMp3Response(env as never, path.basename(u), Number(url.searchParams.get("e")), url.searchParams.get("s") ?? "", () => {});
      return send(res, r.status, r.headers.get("content-type") ?? "text/plain", Buffer.from(await r.arrayBuffer()));
    }
    if (u.startsWith("/stand-r2/")) {
      // Ссылки на хранилище (обложки записей, свои фото и видео) вместо R2.
      if (req.method === "PUT") {
        const chunks: Buffer[] = [];
        for await (const c of req) chunks.push(c as Buffer);
        stored.set(u.slice("/stand-r2/".length), Buffer.concat(chunks));
        return send(res, 200, "text/plain", "");
      }
      const v = stored.get(u.slice("/stand-r2/".length));
      if (!v) return send(res, 404, "text/plain", "not found");
      const buf = typeof v === "string" ? Buffer.from(v) : Buffer.from(v as ArrayBuffer);
      const type = u.endsWith(".png") ? "image/png" : u.endsWith(".mp3") ? "audio/mpeg" : u.endsWith(".json") ? "application/json" : u.endsWith(".svg") ? "image/svg+xml" : buf.readUInt32BE(0) === 0x1a45dfa3 ? "video/webm" : buf.toString("latin1", 4, 8) === "ftyp" ? "video/mp4" : "image/jpeg";
      // Куски файла по Range, как отдаёт R2: без них <audio> не перематывает.
      const m = /^bytes=(\d+)-(\d*)$/.exec(String(req.headers.range ?? ""));
      if (m) {
        const a = Number(m[1]), z = Math.min(buf.length - 1, m[2] ? Number(m[2]) : buf.length - 1);
        res.writeHead(206, { "content-type": type, "content-range": `bytes ${a}-${z}/${buf.length}`, "accept-ranges": "bytes", "content-length": z - a + 1 });
        return res.end(buf.subarray(a, z + 1));
      }
      res.writeHead(200, { "content-type": type, "accept-ranges": "bytes", "cache-control": "no-store" });
      return res.end(buf);
    }
    if (u.startsWith("/api/")) {
      const chunks: Buffer[] = [];
      for await (const c of req) chunks.push(c as Buffer);
      const raw = Buffer.concat(chunks), sent = raw.includes("/stand-stock/") ? String(raw).replace(/\/stand-stock\/([\w.]+)\//g, "https://$1/stand/") : raw;
      const r = await api.request(u.slice(4) + url.search, { method: req.method, headers: { "content-type": "application/json" }, body: chunks.length ? sent : undefined }, env, CTX);
      let out = Buffer.from(await r.arrayBuffer());
      if ((r.headers.get("content-type") ?? "").includes("json")) {
        out = Buffer.from(String(out).replace(/https:\/\/acc\.r2\.cloudflarestorage\.com\/b\/([^"?]+)\?[^"]*/g, (_, k: string) => `/stand-r2/${decodeURIComponent(k)}`).replace(STOCK_URL, "/stand-stock/$1/"));
      }
      if (u === "/api/quran/rec" && req.method === "POST" && r.ok) {
        const j = JSON.parse(String(out));
        out = Buffer.from(JSON.stringify({ ...j, uploadUrl: `/stand-upload/${j.id}` }));
      }
      if (u === "/api/quran/recs/batch" && r.ok) {
        const j = JSON.parse(String(out));
        out = Buffer.from(JSON.stringify({ ...j, items: j.items.map((x: { id?: string; uploadUrl?: string }) => (x.uploadUrl ? { ...x, uploadUrl: `/stand-upload/${x.id}` } : x)) }));
      }
      return send(res, r.status, r.headers.get("content-type") ?? "application/json", out);
    }
    if (u === "/stand/fonts.css") return send(res, 200, "text/css", fontsCss);
    if (u.startsWith("/stand-stock/")) {
      // Как у стоков: картинка приходит не сразу и лежит в кеше браузера.
      const [, , , q = "", n = ""] = u.split("/");
      await new Promise((r) => setTimeout(r, Number(process.env.STAND_STOCK_MS ?? 0)));
      res.writeHead(200, { "content-type": "image/svg+xml", "cache-control": "public, max-age=86400" });
      return res.end(stockSvg(q, path.basename(n, ".svg")));
    }
    const file = u.startsWith("/stand/fonts/") ? path.join(fontsDir, path.basename(u))
      : u.startsWith("/stand/") ? path.join(here, "page", path.basename(u))
      : u.startsWith("/photos/") && photosDir ? path.join(photosDir, path.basename(u))
      : u.startsWith("/admin/") ? path.join(app, "../admin", u.endsWith("/") ? "index.html" : path.basename(u))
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
