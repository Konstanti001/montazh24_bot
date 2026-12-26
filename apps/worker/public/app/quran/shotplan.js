// «Смена кадров» на телефоне страницы (Mi 2026-12-26: «каждые 10 секунд… чтобы не так часто моргали»): какой кадр и в какую
// секунду встанет в ролике. Числа те же, что в сборке: everyStarts и slotPicks из packages/shared/src/shot-every.ts,
// autoShotSec, naturalDurations и lastDurations из media-engine/src/textreel.ts (без нахлёста переходов). Меняем вместе,
// сверяет tests/quran-shot-plan.test.mjs. «С каждым аятом» сюда не приходит: там кадр меняет аят.
const MIN_SHOT = 1.5;
/** Сколько в ролике держится фото, стоящее среди видео. */
const PHOTO_SEC = 4;

export function everyStarts(total, every) {
  const step = Math.max(MIN_SHOT, every), out = [0];
  for (let t = step; total - t >= step / 3 - 1e-6; t += step) out.push(Math.round(t * 1000) / 1000);
  return out;
}
/** Кадр каждого отрезка, когда кадры найдены под аяты: `beatOf[j]` — к какому аяту кадр j, `beats` — начала аятов. */
export function slotPicks(beatOf, beats, starts, total) {
  const n = beatOf.length, used = new Set();
  const own = beats.map((_, k) => beatOf.flatMap((x, j) => (x === k ? [j] : [])));
  let prev = -1;
  return starts.map((from, i) => {
    if (!n) return -1;
    const to = starts[i + 1] ?? Math.max(total, from);
    const heard = beats.map((b, k) => ({ k, sec: Math.min(to, beats[k + 1] ?? Infinity) - Math.max(from, b) })).filter((x) => x.sec > 0).sort((a, b) => b.sec - a.sec).map((x) => x.k);
    const main = heard[0] ?? 0, fresh = (ks) => ks.flatMap((k) => own[k] ?? []).find((j) => !used.has(j));
    const before = beats.map((_, k) => k).filter((k) => k < main).reverse(), after = beats.map((_, k) => k).filter((k) => k > main);
    const got = fresh(heard) ?? fresh(before) ?? own[main]?.find((j) => j !== prev) ?? fresh(after) ?? (prev + 1) % n;
    used.add(got);
    return (prev = got);
  });
}
/** Длины видео, стоящих подряд: короче ролика — все растут поровну, длиннее — срезается хвост (`last`) или самые длинные. */
function ownLengths(lens, total, last) {
  const L = lens.map((x) => Math.max(MIN_SHOT, x)), sum = L.reduce((a, b) => a + b, 0);
  if (sum <= total) return L.map((x) => (x * total) / sum);
  if (last) {
    const out = []; let left = total;
    for (const x of L) { if (left < MIN_SHOT && out.length) { out[out.length - 1] += left; break; } out.push(Math.min(x, left)); left -= x; if (left <= 0) break; }
    return out;
  }
  let n = L.length;
  while (n > 1 && n * MIN_SHOT > total) n--;
  const use = L.slice(0, n), all = use.reduce((a, b) => a + b, 0);
  if (all <= total) return use.map((x) => (x * total) / all);
  let rest = total, left = n, cap = 0;
  for (const x of [...use].sort((a, b) => a - b)) { if (x * left <= rest) { rest -= x; left--; } else { cap = rest / left; break; } }
  return use.map((x) => Math.min(x, cap || x));
}
/**
 * Кадры ролика по времени: [{ t0, k }], k — номер кадра в `shots`. `shots`: { beat?, clip?, dur? }: к какому аяту найден, видео
 * ли это и сколько в нём секунд. `beats` — начала аятов.
 */
export function shotPlan({ fit, sec, total, beats, shots, stretch = true }) {
  const n = shots.length;
  if (!n) return [];
  if (fit === "every") {
    const starts = everyStarts(total, sec);
    const picks = shots.some((s) => s.beat >= 0) ? slotPicks(shots.map((s) => s.beat), beats, starts, total) : starts.map((_, i) => i % n);
    return starts.map((t0, i) => ({ t0, k: picks[i] }));
  }
  let durs;
  if ((fit === "last" || fit === "length") && shots.some((s) => s.dur > 0.3)) durs = ownLengths(shots.map((s) => (s.dur > 0.3 ? s.dur : PHOTO_SEC)), total, fit === "last");
  else {
    // Одни видео могут растянуться на своё место, поэтому 10 с на кадр им не предел.
    const one = Math.min(stretch && shots.every((s) => s.clip) ? Infinity : 10, Math.max(MIN_SHOT, total / n)), m = Math.max(1, Math.ceil(total / one - 1e-6));
    durs = Array.from({ length: m }, () => total / m);
  }
  let at = 0;
  return durs.map((d, i) => { const t0 = at; at += d; return { t0, k: i % n }; });
}
