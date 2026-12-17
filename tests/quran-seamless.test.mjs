// Слитное прослушивание аятов (просьба Mi 2026-12-16): куски MP3 звучат как один файл, как дорожка ролика.
// Проверяем расчёты без браузера: служебная тишина MP3, обрезка краёв как в сборке, пауза и стык связанных аятов.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  GAP_SEC, TRIM_DB, KEEP_START, KEEP_END, MIN_KEEP_SEC, JOIN_FADE_SEC,
  mp3Gapless, encoderTrim, edgeTrim, applyFades, nextStart, isRecReciter,
} from "../apps/worker/public/app/quran/seamless.js";

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");

test("пауза между аятами и обрезка краёв те же, что в сборке ролика", () => {
  assert.equal(GAP_SEC, Number(read("packages/shared/src/quran.ts").match(/export const AYAH_GAP_SEC = ([\d.]+);/)[1]));
  const eng = read("media-engine/src/quran.ts");
  assert.match(eng, new RegExp(`edgeTrimFilter\\(thresholdDb = ${TRIM_DB}, keepStart = ${KEEP_START}, keepEnd = ${KEEP_END},`));
  assert.match(eng, new RegExp(`edgeTrimFilter\\(${TRIM_DB}, ${KEEP_START}, ${KEEP_END}, sides\\)`));
  assert.match(eng, new RegExp(`if \\(d > ${MIN_KEEP_SEC}\\) return d;`));
});

function hasFfmpeg() { try { execFileSync("ffmpeg", ["-version"], { stdio: "ignore" }); return true; } catch { return false; } }

test("служебная тишина MP3 из заголовка LAME/Info: остаётся ровно звук", { skip: !hasFfmpeg() && "нет ffmpeg" }, () => {
  const dir = mkdtempSync(join(tmpdir(), "seamless-"));
  try {
    for (const [ac, ar, br] of [["2", "44100", "128k"], ["1", "22050", "64k"], ["1", "48000", "96k"]]) {
      const f = join(dir, `t${ac}${ar}.mp3`);
      // Как режутся наши аяты (align.ts cutArgs): libmp3lame; плюс тег ID3 спереди, как у файлов everyayah.
      execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `sine=f=440:d=1:r=${ar}`, "-ac", ac, "-ar", ar, "-c:a", "libmp3lame", "-b:a", br, "-metadata", "title=test", "-id3v2_version", "3", f]);
      const g = mp3Gapless(readFileSync(f));
      assert.ok(g, f);
      assert.equal(g.rate, Number(ar));
      assert.equal(g.frames * g.spf - g.delay - g.padding, Number(ar), "ровно 1 с звука");
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("без заголовка — ничего не срезаем по нему", () => {
  assert.equal(mp3Gapless(new Uint8Array(100)), null);
  assert.deepEqual(encoderTrim(null, 1000, 48000), [0, 1000]);
});

test("браузер сам срезал служебную тишину (Chrome) или нет (тогда срезаем мы)", () => {
  const g = { rate: 44100, spf: 1152, frames: 40, delay: 576, padding: 1404 }; // 44100 отсчётов звука
  // Уже срезано: длина = звук.
  assert.deepEqual(encoderTrim(g, 44100, 44100), [0, 44100]);
  assert.deepEqual(encoderTrim(g, 48000, 48000), [0, 48000]);
  // Не срезано: все кадры целиком; впереди delay + 529 отсчётов декодера.
  assert.deepEqual(encoderTrim(g, 40 * 1152, 44100), [576 + 529, 576 + 529 + 44100]);
  // То же, но браузер расшифровал и кадр Info (ещё 1152 тишины в начале).
  assert.deepEqual(encoderTrim(g, 41 * 1152, 44100), [1152 + 576 + 529, 1152 + 576 + 529 + 44100]);
  // Частота контекста 48 кГц: отсчёты пересчитываются.
  const [a, z] = encoderTrim(g, Math.round(40 * 1152 * 48000 / 44100), 48000);
  assert.equal(z - a, 48000);
});

test("тихие края обрезаются до 0,05 с / 0,1 с, сторона связки не трогается, короткий кусок целиком", () => {
  const rate = 1000;
  const ch = new Float32Array(2000);
  for (let i = 500; i < 1500; i++) ch[i] = 0.5; // 0,5 с тишины, 1 с звука, 0,5 с тишины
  assert.deepEqual(edgeTrim([ch], rate, 0, 2000), [450, 1600]);
  assert.deepEqual(edgeTrim([ch], rate, 0, 2000, { start: true, end: false }), [450, 2000]);
  assert.deepEqual(edgeTrim([ch], rate, 0, 2000, { start: false, end: true }), [0, 1600]);
  // Тише −50 дБ — это тишина; громче — звук.
  const quiet = new Float32Array(2000).fill(0.002);
  quiet.fill(0.5, 900, 1100);
  assert.deepEqual(edgeTrim([quiet], rate, 0, 2000), [850, 1200]);
  // Остаётся меньше 0,3 с — аят берётся целиком (как trimmedWav).
  const blip = new Float32Array(2000); blip.fill(0.5, 1000, 1050);
  assert.deepEqual(edgeTrim([blip], rate, 0, 2000), [0, 2000]);
  // Громче в одном из каналов — тоже звук.
  const l = new Float32Array(2000), r = new Float32Array(2000); r.fill(0.5, 500, 1500);
  assert.deepEqual(edgeTrim([l, r], rate, 0, 2000), [450, 1600]);
});

test("мягкие края и расписание: пауза 0,7 с, связанные аяты внахлёст на миг", () => {
  const c = new Float32Array(10).fill(1);
  applyFades([c], 4, 4);
  assert.deepEqual(Array.from(c), [0, 0.25, 0.5, 0.75, 1, 1, 0.75, 0.5, 0.25, 0]);
  assert.equal(nextStart(10, false), 10 + GAP_SEC);
  assert.equal(nextStart(10, true), 10 - JOIN_FADE_SEC);
  // Своя запись: пауза самого чтеца в файлах, своей тишины между аятами нет (Mi 2026-12-17).
  assert.equal(nextStart(10, false, 0), 10);
  assert.equal(nextStart(10, true, 0), 10 - JOIN_FADE_SEC);
  // Узнаёт свою запись так же, как packages/shared REC_RECITER_RE; ▶ у чтеца тогда без обрезки и без паузы.
  const re = read("packages/shared/src/own-reciters.ts").match(/export const REC_RECITER_RE = (\/.+\/);/)[1];
  assert.ok(String(isRecReciter).includes(re), re);
  assert.equal(isRecReciter("own.recab12cd34"), true);
  assert.equal(isRecReciter("own.husary"), false);
  assert.match(read("apps/worker/public/app/quran/quran.js"), /isRecReciter\(reciter\) \? \{ url: r\.url, joined, trim: false, gap: 0 \}/);
  assert.ok(JOIN_FADE_SEC <= 0.01, "нахлёст короче 10 мс: на слух шва нет, слова не съедаются");
});

test("«Послушать нарезку» своей записи тоже играет слитно (плеер со шкалой на тех же кусках)", () => {
  const cc = read("apps/worker/public/app/quran/cutcompare.js");
  assert.match(cc, /import \{[^}]*shapePiece[^}]*\} from "\.\/seamless\.js\?v=\w+";/);
  assert.match(cc, /const s = shapePiece\(ctx, o\.audio, o\.g, \{ trim: false, prevJoined, joined \}\);/);
  assert.match(read("apps/worker/public/app/quran/ownrec.js"), /mountCutPlayer\(/);
});

test("метка кеша seamless.js везде одна (Telegram держит старый JS)", () => {
  const files = ["apps/worker/public/app/quran/quran.js", "apps/worker/public/app/quran/cutcompare.js", "apps/worker/public/app/quran/index.html"];
  const stamps = new Set(files.flatMap((f) => [...read(f).matchAll(/seamless\.js(\?v=\w+)/g)].map((m) => m[1])));
  assert.equal(stamps.size, 1, [...stamps].join(", "));
});

test("▶, пауза и стоп без писка: громкость плавно, один звуковой контекст на страницу (Mi 2026-12-16)", async () => {
  const { FADE_MS, SOFT_FADE_MS } = await import("../apps/worker/public/app/quran/seamless.js");
  assert.ok(FADE_MS >= 20 && FADE_MS <= 60, "быстрый фейд перемотки 20–60 мс: щелчка нет, перескок сразу");
  assert.equal(SOFT_FADE_MS, 300, "пауза и ▶ гаснут и поднимаются за 0,3 с, это слышно (Mi 2026-12-17)");
  const js = read("apps/worker/public/app/quran/seamless.js");
  assert.match(js, /src\.connect\(master\);/, "куски идут через общую громкость");
  assert.equal(js.includes("src.connect(ctx.destination)"), false);
  assert.equal(js.includes("ctx.close"), false, "контекст не закрывается и не создаётся заново на каждое нажатие");
  assert.match(js, /pause\(\) \{\n      run\.paused = true;\n      fade\(ctx, master, 0, SOFT_FADE_MS\);/);
  assert.match(js, /fade\(ctx, master, 1, SOFT_FADE_MS\)/, "▶ поднимает звук плавно");
  assert.match(js, /navigator\.audioSession\.type !== "playback"/, "режим звука ставится один раз");
});
