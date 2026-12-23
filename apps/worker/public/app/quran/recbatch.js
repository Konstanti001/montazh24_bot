// «Своя запись» пачкой (просьба Mi 2026-12-17): много файлов разных чтецов разом. Здесь то, что не рисует экран:
// хэш файла (одинаковые файлы не грузим второй раз, чужой готовый разбор того же файла приходит сразу), группы по
// чтецам, подписи для сводок. Экраны пачки — в ownrec.js.

/** Файлы больше этого не хэшируем: телефон держал бы весь файл в памяти (записи до 20 минут весят десятки МБ). */
export const HASH_MAX = 100 * 1024 * 1024;
const NOT_AUDIO = /\.(jpe?g|png|gif|heic|webp|bmp|pdf|txt|rtf|docx?|xlsx?|pptx?|zip|rar|7z|json|html?|db|ini|lnk)$/i;

/**
 * Длительность записи поверх обложки, как время на превью видео (просьба Mi 2026-12-17): «0:48», «3:05», «1:02:15».
 * Нет длительности (запись ещё не разобрана) — пустая строка, метку не рисуем.
 */
export function fmtDur(sec) {
  const n = Math.round(Number(sec));
  if (!Number.isFinite(n) || n <= 0) return "";
  const h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), s = String(n % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}

/** Похож ли файл на запись (тип телефон даёт не всегда, поэтому и по имени). */
export const isAudioFile = (f) => !NOT_AUDIO.test(f.name || "") && (!f.type || /^(audio|video)\//.test(f.type) || /\.\w{2,5}$/.test(f.name || ""));

/** SHA-256 файла строкой hex; null — большой файл или страница не умеет. */
export async function fileSha(file) {
  if (!file || file.size > HASH_MAX || !globalThis.crypto?.subtle) return null;
  try {
    const d = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
  } catch { return null; }
}

/** Папка файла, если выбрали папку целиком (на компьютере): «Абдуль-Басит/001.mp3» → «Абдуль-Басит». */
export const fileFolder = (f) => String(f.webkitRelativePath || "").split("/").slice(0, -1).join("/");

/** 1 запись, 2 записи, 5 записей. */
export function plural(n, one, few, many) {
  const a = Math.abs(n) % 100, b = a % 10;
  return a > 10 && a < 20 ? many : b === 1 ? one : b >= 2 && b <= 4 ? few : many;
}

/** Ключ группы: одно имя, как бы его ни написали (регистр, пробелы, «ё»). */
export const nameKey = (r) => `${r.name || ""}|${r.nameAr || ""}`.toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ").trim();

/**
 * Записи пачки по чтецам: у кого больше записей — выше, «Без имени» последней. Каждая группа подписывается одним
 * нажатием (Mi 2026-12-17: «у одного чтеца 3 суры — куда его записать»).
 */
export function groupByName(items) {
  const m = new Map();
  for (const r of items) {
    // Не подписанные — по чтецу из файла (Mi 2026-12-23: сам он в подпись не идёт), «Подписать всех» его предложит.
    const file = r.name || r.nameAr || r.marked ? "" : r.fileReader || "";
    const k = r.name || r.nameAr ? nameKey(r) : file ? `file:${nameKey({ name: file })}` : "";
    if (!m.has(k)) m.set(k, { key: k, name: r.name || "", nameAr: r.nameAr || "", ...(file ? { file } : {}), items: [] });
    m.get(k).items.push(r);
  }
  return [...m.values()].sort((a, b) => (!a.key) - (!b.key) || b.items.length - a.items.length || a.name.localeCompare(b.name));
}

/** Что с записью пачки, словами для строки списка. */
export function reviewHint(r, label) {
  if (r.status === "uploading") return "не загружена";
  if (r.status === "queued") return "в очереди";
  if (r.status === "finding") return "слушаю…";
  if (r.status === "cutting") return "режу…";
  if (r.status === "empty") return "не узнана";
  if (r.status === "error") return "ошибка";
  if (r.marked) return "запрещённое медиа";
  if (r.dupOf) return "похожа на повтор";
  return label(r.ranges) + (r.lowConf?.length ? " · проверить" : "");
}

/** Сводка до загрузки: [подпись, число, пояснение] по строкам; пустые строки не показываем. */
export function checkRows(c) {
  return [
    ["Выбрано", c.picked, ""],
    ["Одинаковые файлы", c.same, "убраны"],
    ["Уже были у вас", c.had, "не грузим"],
    ["Не звук или больше 200 МБ", c.skip, ""],
    ["Готовый разбор уже есть", c.ready, "сразу"],
    ["В очередь", c.upload + c.ready, ""],
  ].filter(([, n], i) => i === 0 || i === 5 || n > 0);
}

/**
 * Короткое имя записи в группе: без расширения и без имени чтеца в начале, оно уже в заголовке группы
 * («Мишари Рашид - Аль-Бакара 255.mp3» в группе «Мишари Рашид» → «Аль-Бакара 255»).
 */
export function shortName(r, group = "") {
  let t = String(r.title || r.fileName || "").replace(/\.[a-z0-9]{2,5}$/i, "").replace(/_+/g, " ").trim();
  const g = String(group).trim();
  if (g && t.toLowerCase().startsWith(g.toLowerCase())) {
    const rest = t.slice(g.length).replace(/^[\s\-–—|.:]+/, "").trim();
    if (rest) t = rest;
  }
  return t || "Своя запись";
}

/** Сводка после распознавания: числа плиток (пустые не показываем, кроме «узнаны»). */
export function reviewStats(c) {
  return [
    ["узнаны", c.ready, ""],
    ["похожи на повтор", c.dup, "warn"],
    ["не узнаны", c.empty, "warn"],
    ["ошибки", c.error, "warn"],
    ["в очереди", c.queued + c.uploading, ""],
    ["в работе", c.working, ""],
  ].filter(([, n], i) => i === 0 || n > 0);
}
