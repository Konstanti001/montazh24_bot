import type { Word } from "@montazher/shared";

export interface Span {
  start: number;
  end: number;
}

/** Parse `silencedetect` output from ffmpeg stderr. */
export function parseSilences(stderr: string, totalDuration: number): Span[] {
  const out: Span[] = [];
  let open: number | null = null;
  for (const line of stderr.split("\n")) {
    const s = /silence_start: (-?[\d.]+)/.exec(line);
    if (s) open = Math.max(0, Number(s[1]));
    const e = /silence_end: ([\d.]+)/.exec(line);
    if (e && open !== null) {
      out.push({ start: open, end: Number(e[1]) });
      open = null;
    }
  }
  if (open !== null) out.push({ start: open, end: totalDuration });
  return out;
}

/**
 * Pauses found from speech recognition: before the first word, between words and after the last word,
 * when longer than `minPauseSec`. Unlike volume-based detection, street noise or wind does not hide them.
 */
export function wordGaps(words: Word[], duration: number, minPauseSec: number): Span[] {
  const ws = words.filter((w) => w.end > w.start).sort((a, b) => a.start - b.start);
  if (!ws.length) return [];
  const out: Span[] = [];
  let t = 0;
  for (const w of ws) {
    if (w.start - t >= minPauseSec) out.push({ start: t, end: Math.min(w.start, duration) });
    t = Math.max(t, w.end);
  }
  if (duration - t >= minPauseSec) out.push({ start: t, end: duration });
  return out;
}

/**
 * Turn silences into the parts of the video to keep.
 * Each silence shrinks by `padding` on both sides so words are not clipped.
 */
export function keepSegments(silences: Span[], duration: number, paddingSec: number, minKeepSec = 0.15): Span[] {
  const cuts = silences
    .map((s) => ({
      start: s.start <= 0.01 ? 0 : s.start + paddingSec,
      end: s.end >= duration - 0.01 ? duration : s.end - paddingSec,
    }))
    .filter((c) => c.end - c.start > 0.05)
    .sort((a, b) => a.start - b.start);
  const keep: Span[] = [];
  let t = 0;
  for (const c of cuts) {
    if (c.start > t) keep.push({ start: t, end: c.start });
    t = Math.max(t, c.end);
  }
  if (t < duration) keep.push({ start: t, end: duration });
  const filtered = keep.filter((k) => k.end - k.start >= minKeepSec);
  return filtered.length ? filtered : [{ start: 0, end: duration }];
}

/** Move word timings from the source timeline onto the cut timeline; drop words that were cut out. */
export function remapWords(words: Word[], keep: Span[]): Word[] {
  const out: Word[] = [];
  for (const w of words) {
    const mid = (w.start + w.end) / 2;
    let offset = 0;
    for (const k of keep) {
      if (mid >= k.start && mid <= k.end) {
        const s = Math.max(w.start, k.start) - k.start + offset;
        const e = Math.min(w.end, k.end) - k.start + offset;
        // keep the rest of the word (`brk` of the Quran parts: without it the reel showed one word at a time)
        out.push({ ...w, start: round(s), end: round(e) });
        break;
      }
      offset += k.end - k.start;
    }
  }
  return out;
}

export function totalLength(keep: Span[]): number {
  return keep.reduce((a, k) => a + (k.end - k.start), 0);
}

/** Частота кадров ролика: по сетке её кадров режутся и картинка, и звук. */
export const CUT_FPS = 30;

/**
 * Ставит края кусков на сетку кадров ролика. Картинку можно резать только по целым кадрам, и раньше звук резался по своим
 * отрезкам (1024 отсчёта), каждый стык ошибался на свои доли кадра, ошибки копились: на 90 склейках звук уходил от
 * картинки на 0,1 с. Теперь у куска целое число кадров, и звук берётся ровно на ту же длину.
 */
export function snapSpans(keep: Span[], fps = CUT_FPS): Span[] {
  const out: Span[] = [];
  for (const k of [...keep].sort((a, b) => a.start - b.start)) {
    const start = Math.max(0, Math.round(k.start * fps)), end = Math.round(k.end * fps);
    const last = out[out.length - 1];
    if (end <= start) continue;
    if (last && start <= Math.round(last.end * fps)) last.end = Math.max(last.end, end / fps);
    else out.push({ start: start / fps, end: end / fps });
  }
  return out;
}

/**
 * Выражение ffmpeg для `select` и `aselect`: какие кадры остаются. Только числа. Куски уже стоят на сетке кадров
 * (`snapSpans`); кадр картинки и отрезок звука длиной в кадр (`asetnsamples=1600` при 48 кГц) приходят со временем n/30,
 * поэтому границы сдвинуты на полкадра назад: кусок от кадра a до кадра b берёт ровно b − a кадров и столько же звука.
 */
export function selectExpr(keep: Span[], fps = CUT_FPS): string {
  const edge = (sec: number) => ((Math.round(sec * fps) - 0.5) / fps).toFixed(4);
  return keep.map((k) => `between(t,${edge(k.start)},${edge(k.end)})`).join("+");
}

const round = (n: number) => Math.round(n * 1000) / 1000;
