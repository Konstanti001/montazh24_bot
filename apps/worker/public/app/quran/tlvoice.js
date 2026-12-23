// Голос под полоской времени единого экрана (Mi 2026-12-19): чтец и озвучка перевода звучат так, как в ролике.
// Раньше один <audio> менял файл на каждом аяте: iPhone заново открывал файл, и на каждом стыке была микропауза
// 0,1–0,2 с полной тишины (у «Своей записи» стыки должны сходиться встык, как в оригинале). Теперь все куски заранее
// скачиваются, расшифровываются (OfflineAudioContext, звук телефона не трогается) и складываются в ОДНУ запись WAV
// так же, как ролик: служебная тишина MP3 срезана, тихие края режутся как при сборке (кроме «Своей записи» и файлов со
// временем слов), между кусками ровно та пауза, что в расчёте ролика (у «Своей записи» ноль), связанные аяты встык.
// Запись играет обычный <audio>: так звук идёт и на iPhone (Web Audio в Telegram на iPhone молчал — так было и с
// «Послушать нарезку», cutcompare.js, Mi 2026-12-17, и с первым выпуском этой полоски, Mi 2026-12-19).
// Полоска, текст и подсветка идут за звуком.

import { decode, mp3Gapless, encoderTrim, edgeTrim, applyFades, stopFade, riseFade, JOIN_FADE_SEC, EDGE_FADE_SEC } from "./seamless.js?v=20261220sf2";

/** Частота записи полоски (одна дорожка, моно: предпросмотр, а память телефона не бесконечна). */
export const TRACK_RATE = 44100;
/** Сколько файлов качать сразу. */
export const FETCH_AT_ONCE = 4;
/** Разрез внутри файла (предложение и его перевод) сдвигается к самому тихому месту рядом, как сборка режет на паузе. */
export const CUT_SEEK_SEC = 0.4;
/** Мягкий край на разрезе внутри файла. */
export const CUT_FADE_SEC = 0.01;

// ---------- без DOM (проверяется тестом tests/quran-tlvoice.test.mjs) ----------

/**
 * Пауза перед куском `k` в звуке: столько, сколько в расчёте ролика между концом прошлого куска и началом этого
 * (0,7 с между аятами, 0,4 с перед переводом, у «Своей записи» 0). Связанные аяты сходятся внахлёст на миг.
 */
export function gapBefore(list, k) {
  if (k <= 0) return 0;
  const p = list[k - 1], c = list[k];
  if (p.joined) return -JOIN_FADE_SEC;
  return Math.max(0, c.at - (p.at + p.dur));
}

/** Те же куски (полоску пересчитали с тем же звуком — голос не перезапускаем). */
export function sameVoices(a, b) {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((x, i) => x.url === b[i].url && x.at === b[i].at && x.dur === b[i].dur && x.key === b[i].key && !x.tts === !b[i].tts && fadeSig(x) === fadeSig(b[i]));
}
/** «Затихание на стыках» куска (сменили силу или длину — запись собирается заново). */
const fadeSig = (x) => ((x.stop || x.rise) && x.fade ? `${x.fade.db}/${x.fade.sec}/${x.fade.inSec}` : "");

/** С какого куска начинать, если ▶ нажали в момент `t`: первый, который ещё не кончился. −1 — звука дальше нет. */
export function firstFrom(list, t) {
  for (let k = 0; k < list.length; k++) if (list[k].at + list[k].dur > t + 0.01) return k;
  return -1;
}

/**
 * Время полоски по часам звука. `segs` — запланированные куски { start, len, at, dur } (start — момент звука, когда
 * кусок начался бы с нуля), `now` — текущее время звука, `hold` — момент полоски, дальше которого ждать (следующий кусок
 * ещё грузится; null — ждать нечего), `t0`/`t0At` — откуда и когда нажали ▶ (пока ни один кусок не начался).
 * Внутри куска полоска идёт в его масштабе (настоящая длина файла против расчётной), в паузах — по часам.
 */
export function clockAt(segs, now, hold, t0, t0At) {
  let t;
  let s = null;
  for (const x of segs) if (x.start <= now + 1e-6) s = x;
  if (!s) {
    const f = segs[0];
    t = f ? Math.max(t0, f.at - (f.start - now)) : t0 + Math.max(0, now - t0At);
  } else if (now < s.start + s.len) {
    t = s.at + ((now - s.start) / s.len) * s.dur;
  } else {
    t = s.at + s.dur + (now - s.start - s.len);
  }
  return hold === null || hold === undefined ? t : Math.min(t, hold);
}

/** Самое тихое место (по окнам 10 мс) в пределах ±`win` отсчётов от `p`, внутри [lo, hi). */
export function quietNear(chs, rate, p, lo, hi, win) {
  const w = Math.max(1, Math.round(rate * 0.01));
  const a = Math.max(lo, p - win), z = Math.min(hi - w, p + win);
  if (z <= a) return p;
  let best = p, bestE = Infinity;
  for (let i = a; i <= z; i += w) {
    let e = 0;
    for (const c of chs) for (let j = i; j < i + w; j++) e += c[j] * c[j];
    // Ближе к расчётному месту — при равной тишине.
    e *= 1 + Math.abs(i - p) / (win * 8);
    if (e < bestE) { bestE = e; best = i + (w >> 1); }
  }
  return best;
}

/**
 * Какие отсчёты расшифрованного файла звучат для куска: без служебной тишины MP3, доля `cut` (разрез сдвинут к тишине),
 * тихие края обрезаны там, где их режет сборка (`trim`; не на стороне связки и не на разрезе). Возвращает [a, z] и
 * какие края — разрезы (для мягкого входа и выхода).
 */
export function pieceRange(chs, rate, len, g, { trim = true, cut = null, prevJoined = false, joined = false } = {}) {
  const [e0, e1] = encoderTrim(g, len, rate);
  let from = e0, to = e1;
  const f0 = cut ? cut[0] : 0, f1 = cut ? cut[1] : 1;
  const win = Math.round(CUT_SEEK_SEC * rate);
  if (f0 > 0) from = quietNear(chs, rate, Math.round(e0 + f0 * (e1 - e0)), e0, e1, win);
  if (f1 < 1) to = quietNear(chs, rate, Math.round(e0 + f1 * (e1 - e0)), e0, e1, win);
  if (to - from < rate * 0.1) { from = Math.round(e0 + f0 * (e1 - e0)); to = Math.round(e0 + f1 * (e1 - e0)); }
  let a = from, z = to;
  if (trim) [a, z] = edgeTrim(chs, rate, from, to, { start: f0 === 0 && !prevJoined, end: f1 === 1 && !joined });
  return { a, z, cutIn: f0 > 0, cutOut: f1 < 1 };
}

/**
 * Где куски лежат в записи: подряд, с паузами расчёта ролика. `lens[k]` — настоящая длина куска k в секундах (null —
 * не скачался: на его месте пауза по расчёту полоски). Первый кусок стоит на своём `at`, поэтому до него запись =
 * полоска. Возвращает [{ k, start, len, at, dur }] и длину записи.
 */
export function layoutSegs(items, lens) {
  const segs = [];
  let end = null, prev = -1;
  items.forEach((it, k) => {
    const len = lens[k];
    if (!(len > 0)) return;
    let start;
    if (end === null) start = it.at;
    else if (prev === k - 1) start = end + gapBefore(items, k);
    else start = end + Math.max(0, it.at - (items[prev].at + items[prev].dur));
    segs.push({ k, start, len, at: it.at, dur: it.dur });
    end = start + len; prev = k;
  });
  return { segs, total: end === null ? 0 : end + 0.05 };
}

/** Место в записи для момента полоски `t` (обратное к clockAt). */
export function trackPos(segs, t) {
  if (!segs.length) return t;
  let s = null;
  for (const x of segs) if (x.at <= t + 1e-6) s = x;
  if (!s) return Math.max(0, segs[0].start - (segs[0].at - t));
  if (t < s.at + s.dur) return s.start + ((t - s.at) / s.dur) * s.len;
  const i = segs.indexOf(s), next = segs[i + 1];
  const p = s.start + s.len + (t - s.at - s.dur);
  return next ? Math.min(p, next.start) : p;
}

/**
 * Быстрее или медленнее без смены высоты голоса (как atempo в ролике и playbackRate у <audio>): запись режется на
 * окна по 40 мс, окна ставятся встык внахлёст, а место каждого подбирается так, чтобы волны совпали (WSOLA).
 * Простой пересчёт отсчётов поднимал голос («мультяшный» диктор на 1,3×).
 */
export function stretch(x, speed, rate) {
  if (!(speed > 0) || Math.abs(speed - 1) < 0.01 || x.length < rate * 0.1) return x;
  const N = 2 * Math.round(rate * 0.02), H = N / 2, seek = Math.round(rate * 0.01), step = Math.max(1, Math.round(rate / 11025));
  const total = Math.floor(x.length / speed), out = new Float32Array(total + N);
  const win = Float32Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  const at = (i) => (i >= 0 && i < x.length ? x[i] : 0);
  let prev = 0;
  for (let o = 0; o < total; o += H) {
    let a = Math.round(o * speed);
    if (o) {
      // Естественное продолжение прошлого окна: ищем рядом с нужным местом самое похожее.
      const want = prev + H, mid = a;
      const score = (p, st) => { let c = 0, e = 1e-9; for (let i = 0; i < H; i += st) { const v = at(p + i); c += v * at(want + i); e += v * v; } return c / Math.sqrt(e); };
      let best = -Infinity;
      for (let p = mid - seek; p <= mid + seek; p += step) { const c = score(p, step * 2); if (c > best) { best = c; a = p; } }
      const near = a; best = -Infinity;
      for (let p = near - step; p <= near + step; p++) { const c = score(p, step); if (c > best) { best = c; a = p; } }
    }
    for (let i = 0; i < N; i++) out[o + i] += at(a + i) * (o === 0 && i < H ? 1 : win[i]);
    prev = a;
  }
  return out.slice(0, total);
}

/** Куски одной записи (моно) → 16-бит WAV. */
export function wavMono(ch, rate) {
  const n = ch.length, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
  const w = (o, t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  w(0, "RIFF"); v.setUint32(4, 36 + n * 2, true); w(8, "WAVE"); w(12, "fmt "); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true);
  v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, "data"); v.setUint32(40, n * 2, true);
  const out = new Int16Array(buf, 44, n);
  for (let i = 0; i < n; i++) { const x = Math.max(-1, Math.min(1, ch[i])); out[i] = x < 0 ? x * 0x8000 : x * 0x7fff; }
  return buf;
}

// ---------- проигрыватель ----------

/** 0,1 с тишины: ею <audio> «будится» прямо в нажатии (iPhone потом даёт ему играть без нового нажатия). */
let SILENCE = "";
const silence = () => (SILENCE ||= URL.createObjectURL(new Blob([wavMono(new Float32Array(800), 8000)], { type: "audio/wav" })));

/**
 * Голос полоски. `list()` — куски (`/quran/timeline` → audio): { url, at, dur, trim, joined, cut, tts, key }.
 * `narration()` — озвучка «Диктора» ({ parts: [{ url, pause, key }], rate } или null), её просят только на ▶.
 * `fetcher(url)` — как скачать файл не из нашего хранилища (через наш адрес: у чужих CDN нет разрешения CORS).
 */
export function timelineVoice({ list, narration = async () => null, fetcher = (u) => fetch(u) }) {
  const el = new Audio();
  el.preload = "auto";
  el.playsInline = true;
  let track = null; // { items, segs, total, url }
  let building = null; // { items, promise }
  let run = null; // { t0, live, dead }

  const OAC = typeof window !== "undefined" ? window.OfflineAudioContext || window.webkitOfflineAudioContext : null;
  const ours = (u) => /^(blob:|\/)/.test(u) || /\.r2\.cloudflarestorage\.com\//.test(u);
  async function bytesOf(url) {
    const r = ours(url) ? await fetch(url) : await fetcher(url);
    if (!r.ok) throw new Error(String(r.status));
    return r.arrayBuffer();
  }
  async function decoded(ctx, url) {
    const bytes = await bytesOf(url);
    const g = mp3Gapless(new Uint8Array(bytes.slice(0, 8192)));
    const audio = await decode(ctx, bytes);
    return { audio, g };
  }
  const mono = (audio) => {
    const n = audio.numberOfChannels;
    if (n === 1) return [audio.getChannelData(0)];
    const out = new Float32Array(audio.length);
    for (let c = 0; c < n; c++) { const d = audio.getChannelData(c); for (let i = 0; i < out.length; i++) out[i] += d[i] / n; }
    return [out];
  };

  /** Звук куска, как он звучит в ролике (Float32, частота TRACK_RATE). */
  async function piece(ctx, item, prevJoined, nar) {
    const joined = Boolean(item.joined);
    if (item.tts) {
      const n = await nar;
      const parts = n?.by.get(item.key);
      if (!parts?.length) throw new Error("no narration");
      const got = await Promise.all(parts.map((p) => decoded(ctx, p.url)));
      const rate = TRACK_RATE;
      // Скорость «Диктора» (rate) — как у «Прослушать перевод» и в ролике: быстрее, но тем же голосом. Считается по
      // предложению, с передышкой между ними: минута тафсира одним куском подвешивала бы страницу на полсекунды.
      const speed = Number(parts[0].rate) || n.rate || 1, bits = [];
      for (let i = 0; i < got.length; i++) {
        const x = got[i], chs = mono(x.audio);
        const { a, z } = pieceRange(chs, rate, x.audio.length, x.g, { trim: true });
        if (i) await new Promise((r) => setTimeout(r));
        bits.push({ d: stretch(chs[0].subarray(a, z), speed, rate), pause: i < got.length - 1 ? Math.round(((Number(parts[i].pause) || 0) * rate) / speed) : 0 });
      }
      const out = new Float32Array(bits.reduce((x, b) => x + b.d.length + b.pause, 0));
      let o = 0; for (const b of bits) { out.set(b.d, o); o += b.d.length + b.pause; }
      applyFades([out], Math.round(EDGE_FADE_SEC * rate), Math.round(EDGE_FADE_SEC * rate));
      return out;
    }
    const { audio, g } = await decoded(ctx, item.url);
    const chs = mono(audio);
    const r = pieceRange(chs, audio.sampleRate, audio.length, g, { trim: item.trim !== false, cut: item.cut || null, prevJoined, joined });
    const out = chs[0].slice(r.a, r.z);
    const rate = audio.sampleRate;
    const fin = r.cutIn ? CUT_FADE_SEC : prevJoined ? JOIN_FADE_SEC : EDGE_FADE_SEC;
    const fout = r.cutOut ? CUT_FADE_SEC : joined ? JOIN_FADE_SEC : EDGE_FADE_SEC;
    applyFades([out], Math.round(fin * rate), Math.round(fout * rate));
    // «Затихание на стыках» (Mi 2026-12-20): конец аята, где чтец остановился, затихает, а начало после паузы входит, как в ролике.
    if (item.stop && item.fade && !joined && !r.cutOut) stopFade([out], rate, item.fade);
    if (item.rise && item.fade && !prevJoined && !r.cutIn) riseFade([out], rate, item.fade);
    return out;
  }

  /** Собрать запись всех кусков (один раз на набор кусков; перемотка потом мгновенная). */
  async function build(items) {
    const ctx = new OAC(1, 1, TRACK_RATE);
    const nar = items.some((x) => x.tts) ? Promise.resolve().then(narration).then((r) => {
      const by = new Map();
      for (const p of r?.parts || []) { if (!by.has(p.key)) by.set(p.key, []); by.get(p.key).push(p); }
      return { by, rate: Number(r?.rate) || 1 };
    }).catch(() => null) : null;
    const outs = new Array(items.length).fill(null);
    let next = 0;
    const worker = async () => {
      for (let k = next++; k < items.length; k = next++) {
        try { outs[k] = await piece(ctx, items[k], k > 0 && Boolean(items[k - 1].joined), nar); } catch { outs[k] = null; }
      }
    };
    await Promise.all(Array.from({ length: Math.min(FETCH_AT_ONCE, items.length) }, worker));
    // Связанный кусок, у которого пропал сосед, всё равно встаёт встык: это не хуже паузы.
    const { segs, total } = layoutSegs(items, outs.map((o) => (o ? o.length / TRACK_RATE : null)));
    if (!segs.length) return { items, segs, total: 0, url: null };
    const mix = new Float32Array(Math.ceil(total * TRACK_RATE));
    for (const sg of segs) {
      const d = outs[sg.k], at = Math.round(sg.start * TRACK_RATE), m = Math.min(d.length, mix.length - at);
      for (let i = 0; i < m; i++) mix[at + i] += d[i];
    }
    return { items, segs, total, url: URL.createObjectURL(new Blob([wavMono(mix, TRACK_RATE)], { type: "audio/wav" })) };
  }
  function ensure(items) {
    if (track && sameVoices(track.items, items)) return Promise.resolve(track);
    if (building && sameVoices(building.items, items)) return building.promise;
    const promise = build(items).then((tr) => {
      if (building?.promise === promise) building = null;
      if (track?.url && track.url !== tr.url) URL.revokeObjectURL(track.url);
      track = tr;
      return tr;
    });
    promise.catch(() => { if (building?.promise === promise) building = null; });
    building = { items, promise };
    return promise;
  }

  function startEl(me, t) {
    if (!track?.url) { me.dead = true; return; }
    const pos = trackPos(track.segs, t);
    if (el.getAttribute("src") !== track.url) {
      el.src = track.url;
      // iPhone забывает место, заданное до загрузки файла: ставим его ещё раз, когда файл открылся.
      el.addEventListener("loadedmetadata", () => { if (run === me && Math.abs(el.currentTime - pos) > 0.3) { try { el.currentTime = pos; } catch { /* ещё не открыт */ } } }, { once: true });
    }
    try { el.currentTime = pos; } catch { /* файл ещё не открыт: место встанет после загрузки */ }
    me.from = pos;
    me.live = true;
    el.play().catch(() => { if (run === me) me.dead = true; });
  }

  /** Играть с момента полоски `t0`. Вызывать из нажатия (iPhone пускает звук только так). false — звука нет. */
  function play(t0) {
    stop();
    const items = list() || [];
    if (firstFrom(items, t0) < 0) return false;
    const me = run = { t0, live: false, dead: false, from: 0 };
    if (track && sameVoices(track.items, items)) { startEl(me, t0); return true; }
    // Записи ещё нет: <audio> «будим» в самом нажатии, а играть он начнёт сам, когда всё скачается (полоска ждёт).
    el.src = silence();
    el.play().then(() => { if (run === me && !me.live) el.pause(); }, () => {});
    ensure(items).then(() => { if (run === me && sameVoices(items, list())) startEl(me, me.t0); }, () => { if (run === me) me.dead = true; });
    return true;
  }

  /** Время полоски по звуку; null — голос не ведёт время (нет звука, кончился): полоску ведут часы. */
  function time() {
    const me = run;
    if (!me || me.dead) return null;
    if (!me.live) return me.t0; // запись собирается: полоска ждёт
    if (el.ended) return null;
    // Пока <audio> не встал на нужное место (iPhone ставит его после загрузки), держим момент нажатия.
    const now = el.currentTime;
    if (Math.abs(now - me.from) > 1 && now < me.from) return me.t0;
    return clockAt(track.segs, now, null, me.t0, 0);
  }

  function stop() {
    run = null;
    if (!el.paused) el.pause();
  }
  /** Собрать запись заранее (страница открылась, звук ещё не нажимали): первый ▶ тогда звучит сразу. Диктора заранее не зовём, только готовое (`ready`). */
  const warm = () => { const items = list() || []; if (items.length && !items.some((x) => x.tts && !x.ready)) ensure(items).catch(() => {}); };
  return { play, stop, time, warm };
}
