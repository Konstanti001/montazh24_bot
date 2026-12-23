// «Послушать нарезку» со шкалой времени (просьба Mi 2026-12-16): пауза, «сначала», ползунок, за который можно взяться и
// оттянуть назад, стрелки на 2 секунды назад и вперёд. Для тестировщика (админы) под нарезкой вторая шкала — оригинал
// загруженной записи: видно, где вырезаны повторы и паузы, где склейки, и оба места можно послушать.
// Нарезка звучит так же, как в ролике: файлы аятов встык, без нашей обрезки краёв и без паузы 0,7 с, между
// несвязанными аятами слышна пауза самого чтеца (она в файлах, Mi 2026-12-17), связанные без шва. Все аяты скачиваются и расшифровываются сразу (так известна длина нарезки, её волна
// и куда перескакивать) и складываются в один WAV, который играет обычный <audio>, как и оригинал. Через Web Audio
// на iPhone нарезка молчала, а оригинал в <audio> звучал (Mi 2026-12-17): теперь обе шкалы играют одинаково.
import { GAP_SEC, decode, mp3Gapless, nextStart, shapePiece } from "./seamless.js?v=20261220sf2";

/** На сколько секунд прыгают стрелки (Mi: «2 секунды вперёд, 2 назад», без подписи на кнопке). */
export const SKIP_SEC = 2;
/** Волна оригинала: расшифровка с такой частотой (хватает для рисунка, телефону легко); файл больше — без волны. */
const WAVE_RATE = 11025;
const WAVE_MAX_BYTES = 60 * 1024 * 1024;
/** Сколько столбиков волны считаем заранее (рисунок берёт из них по ширине экрана). */
const BINS = 1200;

// ---------- без DOM (проверяется тестом tests/quran-cut-compare.test.mjs) ----------
// Кусок нарезки: { at, dur } — где он на дорожке, с; fa — с какой секунды файла аята он начинается (после обрезки
// тихого края); parts — куски оригинала в файле аята, shift — сдвиг на каждой склейке внутри файла (тишина на месте
// повтора или минус кроссфейд), как их режет контейнер.

/** Секунда файла аята → секунда оригинала; null — тишина, вставленная на склейке или в конце (вдох). */
export function fileToSrc(parts, shift, f) {
  let acc = 0;
  for (const [x, y] of parts) {
    if (f < acc - 1e-6) return null;
    if (f <= acc + (y - x) + 1e-6) return x + Math.max(0, f - acc);
    acc += y - x + shift;
  }
  return null;
}

/** Секунда оригинала → секунда файла аята; null — этот момент в файл не попал. */
export function srcToFile(parts, shift, t) {
  let acc = 0;
  for (const [x, y] of parts) {
    if (t >= x && t <= y) return acc + (t - x);
    acc += y - x + shift;
  }
  return null;
}

/**
 * Где куски лежат на дорожке: первый с нуля, дальше встык у связанных (как seamless.js). Между остальными своя
 * запись своей тишины не вставляет (`gap` 0, как ролик, ayahGapFor): пауза чтеца уже в файлах (Mi 2026-12-17).
 */
export function layoutPieces(items, gap = 0) {
  let cursor = 0;
  return items.map((p, i) => {
    const at = cursor;
    cursor = nextStart(at + p.dur, Boolean(p.joined) && i + 1 < items.length, gap);
    return { ...p, at };
  });
}

export const totalOf = (pieces) => (pieces.length ? Math.max(...pieces.map((p) => p.at + p.dur)) : 0);

/** Секунда нарезки → секунда оригинала; null — пауза между аятами или вставленная тишина. */
export function resultToSrc(pieces, T) {
  for (const p of pieces) {
    if (T >= p.at && T < p.at + p.dur) return fileToSrc(p.parts, p.shift, p.fa + (T - p.at));
  }
  return null;
}

/** Секунда оригинала → секунда нарезки; null — это место вырезано. */
export function srcToResult(pieces, t) {
  for (const p of pieces) {
    const f = srcToFile(p.parts, p.shift, t);
    if (f !== null && f >= p.fa - 1e-6 && f <= p.fa + p.dur + 1e-6) return p.at + Math.max(0, f - p.fa);
  }
  return null;
}

/** Что из оригинала звучит в нарезке: отрезки [от, до], по порядку, слитые. */
export function keptSpans(pieces) {
  const out = [];
  for (const p of pieces) {
    let acc = 0;
    for (const [x, y] of p.parts) {
      const lo = Math.max(acc, p.fa), hi = Math.min(acc + (y - x), p.fa + p.dur);
      if (hi > lo) out.push([x + (lo - acc), x + (hi - acc)]);
      acc += y - x + p.shift;
    }
  }
  out.sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const s of out) {
    const last = merged[merged.length - 1];
    if (last && s[0] <= last[1] + 0.002) last[1] = Math.max(last[1], s[1]);
    else merged.push([...s]);
  }
  return merged;
}

/**
 * Что вырезано из оригинала длиной `duration`: { from, to, kind }, kind "repeat" — перечитанное (между кусками одного
 * аята), "gap" — паузы между аятами, тихие края, аузу и всё, что не аят.
 */
export function cutSpans(duration, pieces, kept = keptSpans(pieces)) {
  const holes = [];
  let t = 0;
  for (const [x, y] of kept) {
    if (x - t > 0.01) holes.push([t, x]);
    t = Math.max(t, y);
  }
  if (duration - t > 0.01) holes.push([t, duration]);
  const inRepeat = (m) => pieces.some((p) => p.parts.some((q, k) => k + 1 < p.parts.length && m >= q[1] && m <= p.parts[k + 1][0]));
  return holes.map(([from, to]) => ({ from, to, kind: inRepeat((from + to) / 2) ? "repeat" : "gap" }));
}

/** Где в нарезке склейки на месте вырезанных повторов (середина кроссфейда или вставленной тишины), с. */
export function repeatJoins(pieces) {
  const out = [];
  for (const p of pieces) {
    let acc = 0;
    p.parts.forEach(([x, y], k) => {
      acc += y - x;
      if (k + 1 < p.parts.length) {
        const T = p.at + acc + p.shift / 2 - p.fa;
        if (T > p.at && T < p.at + p.dur) out.push(T);
        acc += p.shift;
      }
    });
  }
  return out;
}

/** 75,3 → «1:15,3». */
export function clock(t) {
  const d = Math.max(0, Math.round((Number(t) || 0) * 10));
  const m = Math.floor(d / 600), s = Math.floor((d % 600) / 10);
  return `${m}:${String(s).padStart(2, "0")},${d % 10}`;
}

/** Громкость по столбикам: самый громкий отсчёт в каждой из `bins` долей отрезка [0, total] (с шагом, чтобы быстро). */
export function addPeaks(peaks, total, chs, rate, at = 0) {
  if (!(total > 0)) return peaks;
  const n = chs[0]?.length ?? 0, bins = peaks.length;
  const step = Math.max(1, Math.floor(rate / 2000));
  for (let i = 0; i < n; i += step) {
    const b = Math.floor(((at + i / rate) / total) * bins);
    if (b < 0 || b >= bins) continue;
    let v = 0;
    for (const c of chs) { const a = Math.abs(c[i]); if (a > v) v = a; }
    if (v > peaks[b]) peaks[b] = v;
  }
  return peaks;
}

/**
 * Куски на дорожке → каналы одной записи длиной `total` с частотой `rate` (у связанных кусков нахлёст складывается,
 * как в Web Audio). Одноканальный кусок в двухканальной записи звучит в обоих каналах.
 */
export function mixPieces(pieces, total, rate, channels) {
  const n = Math.max(1, Math.ceil(total * rate));
  const out = Array.from({ length: channels }, () => new Float32Array(n));
  for (const p of pieces) {
    const at = Math.round(p.at * rate);
    const k = p.chs.length;
    for (let c = 0; c < channels; c++) {
      const src = p.chs[Math.min(c, k - 1)], dst = out[c];
      const m = Math.min(src.length, n - at);
      for (let i = 0; i < m; i++) dst[at + i] += src[i];
    }
  }
  return out;
}

/** Каналы → WAV 16 бит (то, что iPhone играет в <audio> и перематывает без задержки). */
export function wavBytes(chs, rate) {
  const ch = chs.length, n = chs[0].length;
  const buf = new ArrayBuffer(44 + n * ch * 2), v = new DataView(buf);
  const s = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  s(0, "RIFF"); v.setUint32(4, 36 + n * ch * 2, true); s(8, "WAVE"); s(12, "fmt "); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, rate, true); v.setUint32(28, rate * ch * 2, true);
  v.setUint16(32, ch * 2, true); v.setUint16(34, 16, true); s(36, "data"); v.setUint32(40, n * ch * 2, true);
  const out = new Int16Array(buf, 44, n * ch);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < ch; c++) {
      const x = Math.max(-1, Math.min(1, chs[c][i]));
      out[i * ch + c] = x < 0 ? x * 0x8000 : x * 0x7fff;
    }
  }
  return buf;
}

// ---------- сверка (Mi 2026-12-17): тот ли это аят ----------

/**
 * Какое слово звучит в секунде нарезки `T`: [номер куска, номер слова от 0] или null (пауза, вдох, у аята нет времени
 * слов). У куска `segs` — время слов в его файле, как его записал контейнер: [номер слова от 1, начало мс, конец мс].
 */
export function wordAt(pieces, T) {
  if (T === null || !Number.isFinite(T)) return null;
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (T < p.at || T >= p.at + p.dur) continue;
    const ms = (p.fa + (T - p.at)) * 1000;
    let hit = null;
    for (const s of p.segs || []) if (ms >= s[1] && ms < s[2]) hit = s; // слова встык: берём последнее начавшееся
    if (hit) return [i, hit[0] - 1];
  }
  return null;
}

/** С какой секунды нарезки начинается слово `k` (от 0) куска `i`; без времени слов — начало аята. */
export function wordStart(pieces, i, k) {
  const p = pieces[i];
  if (!p) return 0;
  const s = (p.segs || []).find((x) => x[0] === k + 1);
  const t = s ? p.at + s[1] / 1000 - p.fa : p.at;
  return Math.min(p.at + Math.max(0, p.dur - 0.05), Math.max(p.at, t));
}

/** «9:128», «9:129», «2:1» → [{ surah: 9, from: 128, to: 129 }, { surah: 2, from: 1, to: 1 }] (соседние аяты вместе). */
export function keysToRanges(keys) {
  const out = [];
  for (const k of keys) {
    const [s, a] = String(k).split(":").map(Number);
    const last = out[out.length - 1];
    if (last && last.surah === s && a === last.to + 1) last.to = a;
    else out.push({ surah: s, from: a, to: a });
  }
  return out;
}

/** 128 → «١٢٨» (номер аята в арабском тексте). */
export const arabicDigits = (n) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[d]);

/**
 * Чтецы для сверки: обычные (не свои записи) и свои чтецы, у которых нарезаны все нужные суры. Первым выбран
 * прошлый выбор для сверки, потом чтец шага 1, потом Мишари.
 */
export function verifyReciters(list, surahsNeeded, prev, step1) {
  const ok = (list || []).filter((r) => r && r.id && !r.rec && (!r.own || surahsNeeded.every((s) => (r.surahs || []).includes(s))));
  const pick = [prev, step1, "ar.alafasy"].find((id) => id && ok.some((r) => r.id === id)) ?? ok[0]?.id ?? "";
  return { list: ok, pick };
}

// ---------- плеер ----------

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const svg = (path, cls = "cc-ic") => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
const ICON_PLAY = svg('<path d="M8.5 5.8v12.4a.8.8 0 0 0 1.2.7l9.9-6.2a.8.8 0 0 0 0-1.4L9.7 5.1a.8.8 0 0 0-1.2.7z"/>', "cc-ic cc-fill");
const ICON_PAUSE = svg('<rect x="6.5" y="5" width="4" height="14" rx="1.2"/><rect x="13.5" y="5" width="4" height="14" rx="1.2"/>', "cc-ic cc-fill");
// Стрелки по кругу, как «назад/вперёд» в «Подкастах» iOS, только без цифры (Mi: «писать не нужно, насколько»).
const ICON_BACK = svg('<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M6.7 2.8v3.9h3.9"/>');
const ICON_FWD = svg('<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M17.3 2.8v3.9h-3.9"/>');
const ICON_START = svg('<path d="M6.5 5.5v13"/><path d="M18 6.3v11.4a.6.6 0 0 1-.9.5L9.4 12.5a.6.6 0 0 1 0-1l7.7-5.7a.6.6 0 0 1 .9.5z"/>');

// Строка сверки: значки того же набора, что ▶ у чтеца в шаге 1, волна и наушники (контур 24×24, штрих 1.6).
const ICON_RPLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 4.8v14.4a.8.8 0 0 0 1.2.7l11.3-7.2a.8.8 0 0 0 0-1.4L8.7 4.1a.8.8 0 0 0-1.2.7z"/></svg>';
const ICON_RPAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4.5" width="4" height="15" rx="1.4"/><rect x="14" y="4.5" width="4" height="15" rx="1.4"/></svg>';
const ICON_NOTE = svg('<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>', "cv-ic");
const ICON_BOOK = svg('<path d="M12 6.6C10.2 5.3 7.6 4.7 4 4.9v13.3c3.6-.2 6.2.4 8 1.8 1.8-1.4 4.4-2 8-1.8V4.9c-3.6-.2-6.2.4-8 1.7z"/><path d="M12 6.6V20"/>', "cv-ic");
const ICON_DOWN = svg('<path d="M6 9.5l6 6 6-6"/>', "cv-chev");
const VERIFY_KEY = "cc-verify";

const haptic = () => globalThis.Telegram?.WebApp?.HapticFeedback?.selectionChanged?.();
const reduced = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Плеер нарезки в `host` (группа шторки). Вызывать из нажатия: iPhone пускает звук только так.
 * `api(path)` — запросы страницы; `rec` — запись; `toast(text)`. Возвращает { stop() }.
 */
export function mountCutPlayer(host, { api, rec, toast, surahs = [], reciters = [], reciter = "" }) {
  // Расшифровка без звукового контекста страницы (OfflineAudioContext): звук телефона не перестраивается, писка нет.
  const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const ctx = new OAC(2, 1, 44100);
  // Оба проигрывателя создаются и «будятся» прямо в нажатии: iPhone даёт играть только элементу, который уже играл
  // по нажатию, а нарезка начнётся сама через пару секунд, когда всё скачается.
  const media = { cut: wake(new Audio()), src: wake(new Audio()), ref: wake(new Audio()) };

  const box = el("div", "cc");
  host.append(box);
  const wait = el("div", "cc-wait");
  const waitT = el("span", "cc-wait-t", "Готовлю шкалу…");
  const bar = el("div", "or-bar cc-bar");
  const fill = el("i");
  bar.append(fill);
  wait.append(waitT, bar);
  box.append(wait);

  let dead = false;
  const S = {
    pieces: [], total: 0, cut: null, src: null, srcDur: 0, kept: [], holes: [], joins: [],
    lane: "cut", playing: false, pos: { cut: 0, src: 0 },
    url: null, dragging: null, raf: 0, playN: 0,
  };
  const lanes = {};

  (async () => {
    try {
      const data = await api(`/quran/rec/${rec.id}/compare`);
      if (dead) return;
      const list = data.ayahs || [];
      if (!list.length) throw new Error("В записи нет аятов.");
      let done = 0;
      const tick = () => { waitT.textContent = `Готовлю шкалу… ${done} из ${list.length}`; fill.style.width = `${Math.max(3, (done / list.length) * 100)}%`; };
      tick();
      // По три файла сразу: быстрее, но телефон не захлёбывается.
      const out = new Array(list.length);
      let next = 0;
      const worker = async () => {
        while (!dead && next < list.length) {
          const i = next++;
          const x = list[i];
          try {
            const r = await fetch(x.url);
            if (!r.ok) throw new Error(String(r.status));
            const bytes = await r.arrayBuffer();
            const g = mp3Gapless(new Uint8Array(bytes.slice(0, 8192)));
            out[i] = { x, audio: await decode(ctx, bytes), g };
          } catch { out[i] = null; }
          done++; tick();
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      if (dead) return;
      const items = [];
      out.forEach((o, i) => {
        if (!o) return;
        const prevJoined = Boolean(items.length && items[items.length - 1].joined && list[i - 1] === items[items.length - 1].x);
        const joined = Boolean(o.x.joined) && i + 1 < list.length && Boolean(out[i + 1]);
        const s = shapePiece(ctx, o.audio, o.g, { trim: false, prevJoined, joined });
        const chs = Array.from({ length: s.buf.numberOfChannels }, (_, c) => s.buf.getChannelData(c));
        items.push({ x: o.x, key: o.x.key, chs, rate: s.rate, dur: s.buf.duration, fa: (s.a - s.e0) / s.rate, parts: o.x.parts, shift: o.x.shift || 0, joined, segs: o.x.segs || [] });
      });
      if (!items.length) throw new Error("Не получилось загрузить аяты.");
      if (items.length < list.length) toast("Часть аятов не загрузилась.");
      S.pieces = layoutPieces(items);
      S.total = totalOf(S.pieces);
      S.cut = new Float32Array(BINS);
      for (const p of S.pieces) addPeaks(S.cut, S.total, p.chs, p.rate, p.at);
      // Вся нарезка одним файлом в <audio>.
      const rate = S.pieces[0].rate, channels = Math.max(...S.pieces.map((p) => p.chs.length));
      S.url = URL.createObjectURL(new Blob([wavBytes(mixPieces(S.pieces, S.total, rate, channels), rate)], { type: "audio/wav" }));
      for (const p of S.pieces) p.chs = null; // память телефона: дальше нужен только файл
      S.joins = repeatJoins(S.pieces);
      if (data.src) {
        S.srcDur = Number(data.duration) || 0;
        S.kept = keptSpans(S.pieces);
        S.holes = cutSpans(S.srcDur, S.pieces, S.kept);
      }
      build(data);
      play();
      if (data.src) loadWave(data);
    } catch (e) {
      if (dead) return;
      waitT.textContent = /[а-яё]/i.test(e?.message ?? "") ? e.message : "Не получилось подготовить нарезку.";
      bar.remove();
    }
  })();

  // ---------- вид ----------
  function lane(id, title) {
    const L = el("div", `cc-lane cc-lane-${id}`);
    const h = el("button", "cc-lh");
    h.type = "button";
    const name = el("span", "cc-ln", title);
    const time = el("span", "cc-lt");
    h.append(name, time);
    const track = el("div", "cc-track");
    track.setAttribute("role", "slider");
    track.setAttribute("aria-label", title);
    track.tabIndex = 0;
    const cv = el("canvas");
    const head = el("i", "cc-head");
    const ghost = el("i", "cc-ghost");
    track.append(cv, ghost, head);
    const marks = el("div", "cc-marks");
    L.append(h, track, marks);
    box.append(L);
    const o = { L, h, time, track, cv, head, ghost, marks, id };
    h.onclick = () => { haptic(); pickLane(id, true); };
    wireTrack(o);
    lanes[id] = o;
    return o;
  }

  function build(data) {
    wait.remove();
    lane("cut", "Нарезка");
    media.cut.src = S.url;
    for (const id of ["cut", "src"]) {
      const a = media[id];
      a.onended = () => { if (S.lane === id && S.playing) { S.pos[id] = id === "cut" ? S.total : S.srcDur; setPlaying(false); paint(true); } };
      a.onerror = () => { if (S.lane === id && S.playing) { setPlaying(false); toast(id === "cut" ? "Нарезка не играет в этом браузере." : "Оригинал не играет в этом браузере."); } };
    }
    if (data.src) {
      lane("src", "Оригинал");
      const a = media.src;
      a.src = data.src;
      a.onloadedmetadata = () => { if (Number.isFinite(a.duration) && a.duration > 0) { S.srcDur = a.duration; S.holes = cutSpans(S.srcDur, S.pieces, S.kept); paint(true); } };
      const sum = el("p", "cc-sum");
      const cutSec = (k) => S.holes.filter((x) => !k || x.kind === k).reduce((n, x) => n + x.to - x.from, 0);
      const rep = cutSec("repeat");
      sum.innerHTML = `Убрано ${clock(cutSec())}${rep > 0.05 ? ` · <i class="cc-dot"></i>повторы ${clock(rep)}` : ""}`;
      box.append(sum);
    } else box.classList.add("one");
    buildVerify();
    // Ряд кнопок: «сначала», 2 с назад, играть/пауза, 2 с вперёд (пустое место справа держит ▶ по центру).
    const ctl = el("div", "cc-ctl");
    const btn = (icon, label, cls, fn) => { const b = el("button", `cc-b ${cls}`); b.type = "button"; b.innerHTML = icon; b.setAttribute("aria-label", label); b.onclick = () => { haptic(); fn(); }; ctl.append(b); return b; };
    btn(ICON_START, "Сначала", "cc-start", () => seek(0));
    btn(ICON_BACK, "Назад на 2 секунды", "cc-skip", () => seek(S.pos[S.lane] - SKIP_SEC));
    S.playBtn = btn(ICON_PLAY, "Играть", "cc-play", () => (S.playing ? pause() : play()));
    btn(ICON_FWD, "Вперёд на 2 секунды", "cc-skip", () => seek(S.pos[S.lane] + SKIP_SEC));
    ctl.append(el("span", "cc-b cc-sp"));
    box.append(ctl);
    marksOfCut();
    paint(true);
    new ResizeObserver(() => { marksOfCut(); paint(true); }).observe(box);
  }

  function marksOfCut() {
    const m = lanes.cut.marks;
    m.innerHTML = "";
    const w = lanes.cut.track.clientWidth || 300;
    let lastX = -99;
    for (const p of S.pieces) {
      const x = (p.at / S.total) * w;
      if (x - lastX < 26) continue; // номера не наползают друг на друга
      const s = el("span", "cc-num", p.key.split(":")[1]);
      s.style.left = `${(p.at / S.total) * 100}%`;
      m.append(s);
      lastX = x;
    }
    for (const T of S.joins) {
      const d = el("i", "cc-dot cc-jdot");
      d.style.left = `${(T / S.total) * 100}%`;
      m.append(d);
    }
  }

  async function loadWave(data) {
    if (!(data.bytes > 0 && data.bytes <= WAVE_MAX_BYTES)) return;
    try {
      const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      let off = null;
      for (const r of [WAVE_RATE, 22050, 44100]) { try { off = new OAC(1, r, r); break; } catch { /* частота не подходит */ } }
      if (!off) return;
      const r = await fetch(data.src);
      if (!r.ok) return;
      const audio = await decode(off, await r.arrayBuffer());
      if (dead) return;
      const dur = S.srcDur || audio.duration;
      S.src = addPeaks(new Float32Array(BINS), dur, Array.from({ length: audio.numberOfChannels }, (_, c) => audio.getChannelData(c)), audio.sampleRate);
      if (!S.srcDur) { S.srcDur = audio.duration; S.holes = cutSpans(S.srcDur, S.pieces, S.kept); }
      paint(true);
    } catch { /* без волны: шкала с вырезанными местами всё равно видна */ }
  }

  // ---------- рисунок ----------
  const css = (n) => getComputedStyle(box).getPropertyValue(n).trim();
  let colors = null;
  function drawLane(o, peaks, total, pos, active) {
    const cv = o.cv, w = o.track.clientWidth, h = o.track.clientHeight;
    if (!w || !h || !(total > 0)) return;
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const g = cv.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    colors ??= { gold: css("--accent") || "#C5A059", ink: "rgba(235,235,245,.58)", dim: "rgba(235,235,245,.2)", red: "rgba(255,107,94,.16)", sep: "rgba(255,255,255,.28)" };
    const tx = (t) => (t / total) * w;
    const isSrc = o.id === "src";
    if (isSrc) {
      for (const hole of S.holes) {
        if (hole.kind !== "repeat") continue;
        g.fillStyle = colors.red;
        g.fillRect(tx(hole.from), 0, Math.max(1, tx(hole.to) - tx(hole.from)), h);
      }
    }
    // Столбики 2 px через 1 px, как волна в «Диктофоне» iOS; середина по высоте.
    const BAR = 2, GAP = 1, n = Math.floor((w + GAP) / (BAR + GAP));
    let max = 0.02;
    if (peaks) for (const v of peaks) if (v > max) max = v;
    const playedX = active ? tx(pos) : -1;
    for (let i = 0; i < n; i++) {
      const x = i * (BAR + GAP);
      const t0 = (x / w) * total, t1 = ((x + BAR) / w) * total;
      let v = 0;
      if (peaks) {
        const b0 = Math.floor((t0 / total) * peaks.length), b1 = Math.max(b0 + 1, Math.ceil((t1 / total) * peaks.length));
        for (let b = b0; b < b1 && b < peaks.length; b++) if (peaks[b] > v) v = peaks[b];
      }
      const bh = Math.max(2, Math.pow(v / max, 0.7) * (h - 6));
      const cut = isSrc && S.holes.some((x2) => (t0 + t1) / 2 >= x2.from && (t0 + t1) / 2 <= x2.to);
      g.fillStyle = cut ? colors.dim : x + BAR <= playedX ? colors.gold : colors.ink;
      g.globalAlpha = cut && x + BAR <= playedX ? 0.7 : 1;
      const r = BAR / 2;
      const y = (h - bh) / 2;
      g.beginPath();
      if (g.roundRect) g.roundRect(x, y, BAR, bh, r); else g.rect(x, y, BAR, bh);
      g.fill();
      g.globalAlpha = 1;
    }
    if (!isSrc) {
      // Границы аятов тонкой линией (у связанных её нет: там нет и паузы).
      g.fillStyle = colors.sep;
      S.pieces.forEach((p, i) => { if (i && !S.pieces[i - 1].joined) g.fillRect(Math.round(tx(p.at)) - 0.5, 4, 1, h - 8); });
    }
  }

  function placeLine(node, t, total) {
    if (t === null || !(total > 0)) { node.style.opacity = "0"; return; }
    node.style.opacity = "";
    node.style.transform = `translateX(${((Math.min(total, Math.max(0, t)) / total) * (node.parentElement.clientWidth || 0)).toFixed(1)}px)`;
  }

  let lastPaint = { cut: -1, src: -1, lane: "" };
  function paint(force = false) {
    if (dead || !lanes.cut) return;
    const pos = current();
    const other = S.lane === "cut" ? (lanes.src ? resultToSrc(S.pieces, pos) : null) : srcToResult(S.pieces, pos);
    const cutPos = S.lane === "cut" ? pos : other, srcPos = S.lane === "src" ? pos : other;
    // Волна перерисовывается, только когда золото сдвинулось на столбик (3 px), иначе только линии.
    const step = (total, w) => (total / Math.max(1, w)) * 3;
    const moved = (id, p, total, w) => force || lastPaint.lane !== S.lane || (p !== null && Math.abs(p - lastPaint[id]) >= step(total, w));
    for (const [id, o, peaks, total, p] of [["cut", lanes.cut, S.cut, S.total, cutPos], ["src", lanes.src, S.src, S.srcDur, srcPos]]) {
      if (!o) continue;
      const active = S.lane === id;
      o.L.classList.toggle("on", active);
      if (moved(id, active ? p : -2, total, o.track.clientWidth)) { drawLane(o, peaks, total, p ?? 0, active); lastPaint[id] = active ? p : -2; }
      placeLine(active ? o.head : o.ghost, p, total);
      (active ? o.ghost : o.head).style.opacity = "0";
      o.time.textContent = p === null ? `вырезано · ${clock(total)}` : `${clock(p)} / ${clock(total)}`;
      o.track.setAttribute("aria-valuetext", o.time.textContent);
    }
    lastPaint.lane = S.lane;
    light(cutPos);
  }

  function loop() {
    cancelAnimationFrame(S.raf);
    if (dead) return;
    paint();
    if (S.playing || S.dragging) S.raf = requestAnimationFrame(loop);
  }

  // ---------- звук ----------
  // Обе шкалы — обычные <audio>: нарезка из собранного WAV, оригинал по ссылке хранилища (R2 отдаёт Range).
  function wake(a) {
    a.preload = "auto";
    a.playsInline = true;
    a.src = SILENCE;
    const p = a.play();
    if (p?.then) p.then(() => a.pause(), () => {});
    return a;
  }
  function current() {
    if (S.dragging) return S.pos[S.lane];
    return S.playing ? media[S.lane].currentTime : S.pos[S.lane];
  }
  function setPlaying(on) {
    S.playing = on;
    if (!on) { S.playN++; media.cut.pause(); media.src.pause(); }
    if (S.playBtn) { S.playBtn.innerHTML = on ? ICON_PAUSE : ICON_PLAY; S.playBtn.setAttribute("aria-label", on ? "Пауза" : "Играть"); }
    paintVerify();
    loop();
  }
  function play() {
    if (dead || !lanes.cut || !lanes[S.lane]) return;
    refPause(); // звучит что-то одно: нарезка или чтец для сверки
    const total = S.lane === "cut" ? S.total : S.srcDur;
    if (S.pos[S.lane] >= total - 0.05) S.pos[S.lane] = 0; // дослушали до конца: ▶ начинает сначала
    const a = media[S.lane];
    try { a.currentTime = S.pos[S.lane]; } catch { /* ещё не знает длину: начнёт с нуля */ }
    // Отказ прежнего play() (его прервала пауза или перемотка) приходит позже: не гасим им новое проигрывание.
    const n = S.playN;
    const p = a.play();
    p?.catch?.((e) => { if (n === S.playN && e?.name !== "AbortError") setPlaying(false); });
    setPlaying(true);
  }
  function pause() {
    S.pos[S.lane] = current();
    setPlaying(false);
    paint(true);
  }
  function seek(t) {
    const total = S.lane === "cut" ? S.total : S.srcDur;
    const was = S.playing;
    if (was) { S.pos[S.lane] = current(); setPlaying(false); }
    S.pos[S.lane] = Math.min(total, Math.max(0, t));
    if (was && S.pos[S.lane] < total) play(); else paint(true);
  }
  /** Перейти на другую шкалу. `follow`: с того же места (если оно есть в другой записи). */
  function pickLane(id, follow) {
    if (!lanes[id] || S.lane === id) return;
    const was = S.playing;
    const pos = current();
    if (was) setPlaying(false);
    S.pos[S.lane] = pos;
    if (follow) {
      const t = id === "src" ? resultToSrc(S.pieces, pos) : srcToResult(S.pieces, pos);
      if (t !== null) S.pos[id] = t;
    }
    S.lane = id;
    if (was) play(); else paint(true);
  }

  // Палец на шкале: сразу туда, тянуть — двигать; пока тянем, звук молчит, отпустили — играет дальше с нового места.
  function wireTrack(o) {
    const total = () => (o.id === "cut" ? S.total : S.srcDur);
    const at = (e) => { const r = o.track.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / Math.max(1, r.width))) * total(); };
    let id = null, was = false;
    o.track.addEventListener("pointerdown", (e) => {
      if (!total()) return;
      id = e.pointerId;
      try { o.track.setPointerCapture(id); } catch { /* старый браузер */ }
      was = S.playing;
        if (S.playing) { S.pos[S.lane] = current(); setPlaying(false); }
        S.lane = o.id;
      S.dragging = o.id;
      o.L.classList.add("drag");
      S.pos[o.id] = at(e);
      haptic();
      loop();
      e.preventDefault();
    });
    o.track.addEventListener("pointermove", (e) => { if (e.pointerId === id) S.pos[o.id] = at(e); });
    const end = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      S.dragging = null;
      o.L.classList.remove("drag");
        if (was && S.pos[o.id] < total()) play(); else paint(true);
      };
    o.track.addEventListener("pointerup", end);
    o.track.addEventListener("pointercancel", end);
    o.track.addEventListener("touchmove", (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false });
    o.track.addEventListener("keydown", (e) => {
      const d = e.key === "ArrowRight" ? SKIP_SEC : e.key === "ArrowLeft" ? -SKIP_SEC : 0;
      if (!d) return;
      e.preventDefault();
      if (S.lane !== o.id) pickLane(o.id, true);
      seek(S.pos[o.id] + d);
    });
  }

  // ---------- строка сверки (Mi 2026-12-17) ----------
  // Как строка чтеца в шаге «Аяты и чтец»: ▶/❚❚ в начале, чтец выпадающим списком, в конце два режима.
  // Нота: тот же отрывок читает известный чтец (▶ как магнитофон: пауза, продолжение, в конце снова ▶).
  // Книга: под строкой раскрывается арабский текст найденных аятов, звучащее в нарезке слово подсвечено по времени
  // слов, нажатое слово — нарезка играет с него. ▶ строки в этом режиме играет саму нарезку.
  const V = { mode: "note", list: [], reciter: "", keys: [], label: "", spans: [], lit: null, litKey: "" };
  const R = { state: "idle", i: 0, n: 0, loaded: -1, urls: new Map(), failed: false };
  const saved = (() => { try { return JSON.parse(localStorage.getItem(VERIFY_KEY) || "{}"); } catch { return {}; } })();
  const save = () => { try { localStorage.setItem(VERIFY_KEY, JSON.stringify({ mode: V.mode, reciter: V.reciter })); } catch { /* приватный режим */ } };

  function buildVerify() {
    V.keys = S.pieces.map((p) => p.key);
    const ranges = keysToRanges(V.keys);
    V.label = ranges.map((r) => `${surahs[r.surah - 1]?.name ?? r.surah} ${r.from}${r.to > r.from ? `–${r.to}` : ""}`).join(" · ");
    const need = [...new Set(ranges.map((r) => r.surah))];
    const v = verifyReciters(typeof reciters === "function" ? reciters() : reciters, need, saved.reciter, typeof reciter === "function" ? reciter() : reciter);
    V.list = v.list; V.reciter = v.pick;
    V.mode = saved.mode === "book" || !V.list.length ? "book" : "note";
    const hasText = S.pieces.some((p) => p.x?.words?.length);

    const wrap = el("div", "cv");
    const line = el("div", "cv-line");
    const btn = el("button", "rc-play cv-play");
    btn.type = "button";
    btn.onclick = () => { haptic(); rowPlay(); };
    const field = el("label", "cv-field");
    const name = el("span", "cv-name");
    const now = el("span", "cv-now");
    const sel = el("select", "cv-sel");
    sel.setAttribute("aria-label", "Чтец для сверки");
    for (const r of V.list) { const o = el("option", null, r.title); o.value = r.id; sel.append(o); }
    sel.value = V.reciter;
    sel.onchange = () => { haptic(); refStop(); V.reciter = sel.value; save(); paintVerify(); };
    field.append(name, now);
    field.insertAdjacentHTML("beforeend", ICON_DOWN);
    field.append(sel);
    const seg = el("div", "cv-seg");
    seg.setAttribute("role", "radiogroup");
    seg.setAttribute("aria-label", "Сверить");
    const segBtn = (m, icon, label) => {
      const b = el("button", "cv-sb");
      b.type = "button";
      b.dataset.m = m;
      b.innerHTML = icon;
      b.setAttribute("role", "radio");
      b.setAttribute("aria-label", label);
      b.disabled = m === "note" ? !V.list.length : !hasText;
      b.onclick = () => { if (V.mode === m) return; haptic(); setMode(m); };
      seg.append(b);
      return b;
    };
    segBtn("note", ICON_NOTE, "Послушать чтеца");
    segBtn("book", ICON_BOOK, "Текст аятов");
    line.append(btn, field, seg);

    // Гармошка с текстом: высота раскрывается через grid-template-rows 0fr → 1fr (без пересчёта высоты в JS).
    const acc = el("div", "cv-acc");
    const inner = el("div", "cv-in");
    const text = el("div", "cv-text");
    text.dir = "rtl";
    text.lang = "ar";
    let prev = null;
    S.pieces.forEach((p, i) => {
      const [s, a] = p.key.split(":").map(Number);
      // Несколько отрывков: перед каждым мелкая строка «Сура 1–7», чтобы было видно, где кончился один и начался другой.
      if (ranges.length > 1 && !(prev && prev[0] === s && prev[1] + 1 === a)) {
        const r = ranges.find((x) => x.surah === s && a >= x.from && a <= x.to);
        const h = el("span", "cv-h", `${surahs[s - 1]?.name ?? s} ${r.from}${r.to > r.from ? `–${r.to}` : ""}`);
        h.dir = "ltr";
        text.append(h);
      }
      prev = [s, a];
      V.spans[i] = (p.x?.words || []).map((w, k) => {
        const sp = el("span", "cv-w", w);
        sp.dataset.i = String(i);
        sp.dataset.k = String(k);
        text.append(sp, " ");
        return sp;
      });
      // Номер аята знаком мусхафа: шрифт KFGQPC сам рисует узор вокруг арабских цифр (как «Знак номера» в шаге 3).
      text.append(el("span", "cv-n", arabicDigits(a)), " ");
    });
    text.onclick = (e) => {
      const sp = e.target.closest?.(".cv-w");
      if (!sp) return;
      haptic();
      playCutFrom(wordStart(S.pieces, Number(sp.dataset.i), Number(sp.dataset.k)));
    };
    inner.append(text);
    acc.append(inner);
    wrap.append(line, acc);
    box.append(wrap);
    Object.assign(V, { wrap, btn, name, now, sel, field, seg, text, acc });
    media.ref.onended = () => { if (R.state === "playing") refGo(R.i + 1); };
    media.ref.onerror = () => { if (R.state === "playing" && R.loaded === R.i) refSkip(R.i); };
    setMode(V.mode, true);
  }

  function setMode(m, first = false) {
    V.mode = m;
    if (!first) save();
    if (m === "book") refStop();
    V.wrap.classList.toggle("book", m === "book");
    for (const b of V.seg.children) b.setAttribute("aria-checked", String(b.dataset.m === m));
    V.acc.setAttribute("aria-hidden", String(m !== "book"));
    V.litKey = "";
    paintVerify();
    if (m === "book") light(current0());
  }

  /** Где сейчас нарезка (секунда), даже если играет оригинал. */
  function current0() {
    const pos = current();
    return S.lane === "cut" ? pos : srcToResult(S.pieces, pos);
  }

  function paintVerify() {
    if (!V.btn) return;
    const book = V.mode === "book";
    const on = book ? S.playing : R.state === "playing";
    V.btn.innerHTML = on ? ICON_RPAUSE : ICON_RPLAY;
    V.btn.classList.toggle("on", book ? S.playing : R.state !== "idle");
    V.btn.setAttribute("aria-pressed", String(on));
    V.btn.setAttribute("aria-label", on ? "Пауза" : book ? "Играть нарезку" : R.state === "paused" ? "Продолжить" : "Послушать чтеца");
    const r = V.list.find((x) => x.id === V.reciter);
    V.name.textContent = book ? V.label : r?.title ?? "Нет чтеца для сверки";
    // Какой аят сейчас читает чтец: видно, с каким местом нарезки сравнивать.
    const k = !book && R.state !== "idle" ? V.keys[R.i] : null;
    V.now.textContent = k ? (V.keys.some((x) => x.split(":")[0] !== k.split(":")[0]) ? k : k.split(":")[1]) : "";
  }

  /** ▶ строки: в режиме «нота» — чтец для сверки, в режиме «книга» — сама нарезка. */
  function rowPlay() {
    if (V.mode === "book") { if (S.playing) pause(); else playCutFrom(null); return; }
    if (!V.reciter) return;
    if (R.state === "playing") { refPause(); return; }
    if (S.playing) pause();
    if (R.state === "paused") { refResume(); return; }
    // Будим проигрыватель прямо в нажатии: файл аята придёт через мгновение, а iPhone пускает звук только так.
    try { media.ref.src = SILENCE; media.ref.play()?.catch?.(() => {}); } catch { /* старый браузер */ }
    R.failed = false;
    R.state = "playing";
    refGo(0);
  }

  /** Нарезка с секунды `t` (null — с того места, где стоит); оригинал, если играл, замолкает. */
  function playCutFrom(t) {
    if (S.playing && S.lane === "cut" && t !== null) { seek(t); return; }
    if (S.playing) pause();
    if (S.lane !== "cut") pickLane("cut", true);
    if (t !== null) S.pos.cut = t;
    play();
  }

  function refUrl(key) {
    const k = `${V.reciter}|${key}`;
    if (!R.urls.has(k)) {
      const p = api(`/quran/recitation?reciter=${encodeURIComponent(V.reciter)}&key=${encodeURIComponent(key)}`).then((r) => r.url);
      p.catch(() => R.urls.delete(k));
      R.urls.set(k, p);
    }
    return R.urls.get(k);
  }
  async function refGo(i) {
    const n = ++R.n;
    R.i = i;
    R.loaded = -1;
    if (i >= V.keys.length) { R.state = "idle"; R.i = 0; paintVerify(); return; }
    paintVerify();
    let url;
    try { url = await refUrl(V.keys[i]); } catch { if (n === R.n && R.state === "playing") refSkip(i); return; }
    if (dead || n !== R.n || R.state !== "playing") return;
    if (i + 1 < V.keys.length) refUrl(V.keys[i + 1]).catch(() => {}); // следующий аят заранее: без паузы на загрузку
    const a = media.ref;
    a.src = url;
    R.loaded = i;
    const p = a.play();
    p?.catch?.((e) => { if (n === R.n && R.state === "playing" && e?.name !== "AbortError") { refStop(); toast("Чтец не играет в этом браузере."); } });
  }
  function refSkip(i) {
    if (!R.failed) { R.failed = true; toast(`Аят ${V.keys[i]} у этого чтеца не загрузился: пропускаю его.`); }
    refGo(i + 1);
  }
  function refPause() {
    if (R.state !== "playing") return;
    R.state = "paused";
    media.ref.pause();
    paintVerify();
  }
  function refResume() {
    R.state = "playing";
    if (R.loaded === R.i) { media.ref.play()?.catch?.(() => {}); paintVerify(); } else refGo(R.i);
  }
  function refStop() {
    R.n++;
    R.state = "idle";
    R.i = 0;
    R.loaded = -1;
    media.ref.pause();
    paintVerify();
  }

  /** Подсветка звучащего слова в тексте (только когда текст открыт). */
  function light(T) {
    if (V.mode !== "book" || !V.text) return;
    const hit = wordAt(S.pieces, T);
    const key = hit ? hit.join(":") : "";
    if (key === V.litKey) return;
    V.litKey = key;
    V.lit?.classList.remove("on");
    V.lit = hit ? V.spans[hit[0]]?.[hit[1]] ?? null : null;
    if (!V.lit) return;
    V.lit.classList.add("on");
    // Слово ушло за край окошка с текстом: прокручиваем только окошко (шторка стоит на месте).
    const c = V.text, cr = c.getBoundingClientRect(), r = V.lit.getBoundingClientRect();
    if (r.top < cr.top + 4 || r.bottom > cr.bottom - 4) c.scrollTo({ top: c.scrollTop + (r.top - cr.top) - cr.height / 3, behavior: reduced() ? "auto" : "smooth" });
  }

  if (reduced()) box.classList.add("still");
  return {
    stop() {
      if (dead) return;
      dead = true;
      cancelAnimationFrame(S.raf);
      R.n++;
      for (const a of [media.cut, media.src, media.ref]) { a.pause(); a.removeAttribute("src"); a.load?.(); }
      if (S.url) URL.revokeObjectURL(S.url);
      box.remove();
    },
  };
}

export { GAP_SEC };

/** 0,1 с тишины WAV: ею проигрыватель «будится» в нажатии. */
const SILENCE = typeof URL !== "undefined" && typeof Blob !== "undefined" && URL.createObjectURL
  ? URL.createObjectURL(new Blob([wavBytes([new Float32Array(800)], 8000)], { type: "audio/wav" })) : "";
