// Голос под полоской времени единого экрана (Mi 2026-12-19): чтец и озвучка перевода звучат так, как в ролике.
// Раньше один <audio> менял файл на каждом аяте: iPhone заново открывал файл, и на каждом стыке была микропауза
// 0,1–0,2 с полной тишины (у «Своей записи» стыки должны сходиться встык, как в оригинале). Теперь куски раскладываются
// через Web Audio с точностью до отсчёта (как «Послушать» у чтеца, seamless.js): служебная тишина MP3 срезается,
// тихие края режутся как при сборке (кроме «Своей записи» и файлов со временем слов), между кусками ровно та пауза,
// что в расчёте ролика (у «Своей записи» ноль), связанные аяты встык. Полоска, текст и подсветка идут за звуком.

import {
  audioContext, idle, fade, unmuteWebAudio, decode, mp3Gapless, encoderTrim, edgeTrim, applyFades,
  JOIN_FADE_SEC, EDGE_FADE_SEC, FADE_MS, SOFT_FADE_MS,
} from "./seamless.js?v=20261217f";

/** Сколько секунд звука держать запланированными вперёд (дальше не качаем: длинный выбор не съедает память). */
export const AHEAD_SEC = 20;
/** Сколько расшифрованных файлов держать в памяти телефона (Аль-Фатиха с переводом — 14 кусков). */
export const KEEP_FILES = 16;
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
  return a.every((x, i) => x.url === b[i].url && x.at === b[i].at && x.dur === b[i].dur && x.key === b[i].key && !x.tts === !b[i].tts);
}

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

// ---------- проигрыватель ----------

/**
 * Голос полоски. `list()` — куски (`/quran/timeline` → audio): { url, at, dur, trim, joined, cut, tts, key }.
 * `narration()` — озвучка «Диктора» ({ parts: [{ url, pause, key }], rate } или null), её просят только на ▶.
 * `el` — <audio> для тишины против переключателя «Бесшумно» на старых iPhone.
 */
export function timelineVoice({ list, narration = async () => null, el = null }) {
  const files = new Map(); // url → Promise<{ audio, g }>
  let nar = null; // Promise<Map key → { parts, rate }>
  let run = null;

  function file(url) {
    if (!files.has(url)) {
      const ctx = audioContext(); idle(); // контекст для расшифровки; сон не мешает decodeAudioData
      const ac = typeof AbortController === "function" ? new AbortController() : null;
      const timer = setTimeout(() => ac?.abort(), 20000);
      const p = fetch(url, ac ? { signal: ac.signal } : undefined).then(async (r) => {
        if (!r.ok) throw new Error(String(r.status));
        const bytes = await r.arrayBuffer();
        const g = mp3Gapless(new Uint8Array(bytes.slice(0, 8192)));
        return { audio: await decode(ctx, bytes), g };
      }).finally(() => clearTimeout(timer));
      p.catch(() => files.delete(url));
      files.set(url, p);
      // Память телефона: старые файлы уходят первыми (Map хранит порядок добавления).
      while (files.size > KEEP_FILES) files.delete(files.keys().next().value);
    }
    return files.get(url);
  }
  function narr() {
    if (!nar) {
      nar = Promise.resolve().then(narration).then((r) => {
        const by = new Map();
        for (const p of r?.parts || []) { if (!by.has(p.key)) by.set(p.key, []); by.get(p.key).push(p); }
        return { by, rate: Number(r?.rate) || 1 };
      });
      nar.catch(() => { nar = null; });
    }
    return nar;
  }

  /** Буфер куска, как он звучит в ролике, и с какой скоростью его играть. */
  async function shape(ctx, item, prevJoined) {
    const joined = Boolean(item.joined);
    if (item.tts) {
      const n = await narr();
      const parts = n.by.get(item.key);
      if (!parts?.length) throw new Error("no narration");
      const got = await Promise.all(parts.map((p) => file(p.url)));
      const rate = got[0].audio.sampleRate, chN = Math.max(...got.map((x) => x.audio.numberOfChannels));
      const pieces = got.map((x, i) => {
        const chs = Array.from({ length: x.audio.numberOfChannels }, (_, c) => x.audio.getChannelData(c));
        const { a, z } = pieceRange(chs, rate, x.audio.length, x.g, { trim: true });
        return { chs, a, z, pause: i < got.length - 1 ? Math.round((Number(parts[i].pause) || 0) * rate) : 0 };
      });
      const total = pieces.reduce((s, p) => s + (p.z - p.a) + p.pause, 0);
      const buf = ctx.createBuffer(chN, Math.max(1, total), rate);
      for (let c = 0; c < chN; c++) {
        const out = buf.getChannelData(c); let o = 0;
        for (const p of pieces) { out.set(p.chs[Math.min(c, p.chs.length - 1)].subarray(p.a, p.z), o); o += p.z - p.a + p.pause; }
      }
      applyFades(Array.from({ length: chN }, (_, c) => buf.getChannelData(c)), Math.round(EDGE_FADE_SEC * rate), Math.round(EDGE_FADE_SEC * rate));
      return { buf, speed: n.rate };
    }
    const { audio, g } = await file(item.url);
    const rate = audio.sampleRate;
    const chs = Array.from({ length: audio.numberOfChannels }, (_, c) => audio.getChannelData(c));
    const r = pieceRange(chs, rate, audio.length, g, { trim: item.trim !== false, cut: item.cut || null, prevJoined, joined });
    const buf = ctx.createBuffer(chs.length, Math.max(1, r.z - r.a), rate);
    const out = chs.map((c, k) => { buf.getChannelData(k).set(c.subarray(r.a, r.z)); return buf.getChannelData(k); });
    const fin = r.cutIn ? CUT_FADE_SEC : prevJoined ? JOIN_FADE_SEC : EDGE_FADE_SEC;
    const fout = r.cutOut ? CUT_FADE_SEC : joined ? JOIN_FADE_SEC : EDGE_FADE_SEC;
    applyFades(out, Math.round(fin * rate), Math.round(fout * rate));
    return { buf, speed: 1 };
  }

  /** Играть с момента полоски `t0`. Вызывать из нажатия (iPhone пускает звук только так). false — звука нет. */
  function play(t0, { soft = true } = {}) {
    stop(false);
    const items = list() || [];
    const k0 = firstFrom(items, t0);
    if (k0 < 0) return false;
    const ctx = audioContext();
    const keep = unmuteWebAudio(el);
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    fade(ctx, master, 1, soft ? SOFT_FADE_MS : FADE_MS);
    const me = run = { items, ctx, master, keep, segs: [], sources: [], stopped: false, t0, t0At: ctx.currentTime + 0.06, hold: items[k0].at };
    nar = null; // озвучку «Диктора» страница помнит сама (по выбору), здесь спрашиваем её заново на каждый ▶
    if (items.some((x) => x.tts)) narr();
    (async () => {
      let end = null, prevJoined = false, prevIdx = -1;
      for (let k = k0; k < items.length; k++) {
        if (me.stopped) return;
        const item = items[k];
        me.hold = Math.max(t0, item.at);
        for (let j = k + 1; j <= k + 2 && j < items.length; j++) if (items[j].url) file(items[j].url).catch(() => {});
        while (!me.stopped && end !== null && end - ctx.currentTime > AHEAD_SEC) await new Promise((r) => setTimeout(r, 300));
        let shaped;
        try { shaped = await shape(ctx, item, prevJoined && prevIdx === k - 1); } catch { prevJoined = false; continue; }
        if (me.stopped) return;
        const len = shaped.buf.duration / shaped.speed;
        let start, offset = 0;
        if (end === null) {
          if (t0 > item.at) { offset = Math.min(len - 0.01, ((t0 - item.at) / item.dur) * len); start = Math.max(me.t0At, ctx.currentTime + 0.03); }
          else start = me.t0At + (item.at - t0);
        } else {
          // Прошлый кусок не пропал — пауза как в ролике; пропал — пауза до этого куска по расчёту полоски.
          const p = items[prevIdx];
          start = end + (prevIdx === k - 1 ? gapBefore(items, k) : Math.max(0, item.at - (p.at + p.dur)));
        }
        // Сеть не успела: кусок встаёт, как только готов (полоска ждала его на `hold`).
        if (start < ctx.currentTime + 0.03) start = ctx.currentTime + 0.03;
        const src = ctx.createBufferSource();
        src.buffer = shaped.buf;
        if (shaped.speed !== 1) src.playbackRate.value = shaped.speed;
        src.connect(master);
        src.start(start, offset * shaped.speed);
        me.sources.push(src);
        src.onended = () => { me.sources = me.sources.filter((s) => s !== src); };
        me.segs.push({ start: start - offset, len, at: item.at, dur: item.dur });
        if (me.segs.length > 64) me.segs.shift();
        end = start - offset + len;
        prevJoined = Boolean(item.joined); prevIdx = k;
      }
      if (!me.stopped) me.hold = null;
    })();
    return true;
  }

  /** Время полоски по звуку; null — голос не играет. */
  function time() {
    if (!run || run.stopped) return null;
    return clockAt(run.segs, run.ctx.currentTime, run.hold, run.t0, run.t0At);
  }

  function stop(soft = true) {
    const me = run;
    if (!me || me.stopped) return;
    me.stopped = true;
    run = null;
    const ms = soft ? SOFT_FADE_MS : FADE_MS;
    fade(me.ctx, me.master, 0, ms);
    setTimeout(() => {
      for (const s of me.sources) { try { s.stop(); } catch { /* уже кончился */ } }
      me.master.disconnect();
      idle();
    }, ms + 30);
    if (me.keep) { me.keep.pause(); me.keep.removeAttribute("src"); me.keep.load?.(); }
  }
  return { play, stop, time };
}
