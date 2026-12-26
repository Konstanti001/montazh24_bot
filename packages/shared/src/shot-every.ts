/**
 * «Каждые N секунд» (Mi 2026-12-26: «чтобы каждые 10 секунд менялась картинка, чтобы не так часто моргали»): the picture
 * changes by the clock, not with the ayahs. The phone on the page counts the same way
 * (apps/worker/public/app/quran/shotplan.js): change both together, `tests/quran-shot-plan.test.mjs` compares them.
 */

/** Seconds one frame may stay under «Каждые N секунд». */
export const EVERY_MIN = 2, EVERY_MAX = 30, EVERY_DEFAULT = 10;

/** When the frames change in a reel of `total` seconds. A last piece shorter than a third of `every` stays with the frame before it. */
export function everyStarts(total: number, every: number): number[] {
  const step = Math.max(1.5, every), out = [0];
  for (let t = step; total - t >= step / 3 - 1e-6; t += step) out.push(Math.round(t * 1000) / 1000);
  return out;
}

/**
 * The frame of each stretch of time when every frame was found for an ayah or a tafsir sentence: the one of the piece that
 * is heard longest in it. `beatOf`, `beats` and `ids` are the same as in `beatPicks`, `starts` are the stretches. A piece
 * whose frames are used up takes one an earlier piece left over, then its own again; the same frame never stands twice in
 * a row while there is another one. Returns an index into `beatOf`, -1 with no frames.
 */
export function slotPicks(beatOf: readonly (number | undefined)[], beats: readonly number[], ids: readonly (readonly number[])[], starts: readonly number[], total: number): number[] {
  const n = beatOf.length, used = new Set<number>();
  const own = beats.map((_, k) => beatOf.flatMap((x, j) => (x !== undefined && (ids[k] ?? []).includes(x) ? [j] : [])));
  let prev = -1;
  return starts.map((from, i) => {
    if (!n) return -1;
    const to = starts[i + 1] ?? Math.max(total, from);
    const heard = beats.map((b, k) => ({ k, sec: Math.min(to, beats[k + 1] ?? Infinity) - Math.max(from, b) })).filter((x) => x.sec > 0).sort((a, b) => b.sec - a.sec).map((x) => x.k);
    const main = heard[0] ?? 0;
    const fresh = (ks: number[]) => ks.flatMap((k) => own[k] ?? []).find((j) => !used.has(j));
    const before = beats.map((_, k) => k).filter((k) => k < main).reverse(), after = beats.map((_, k) => k).filter((k) => k > main);
    const got = fresh(heard) ?? fresh(before) ?? own[main]?.find((j) => j !== prev) ?? fresh(after) ?? (prev + 1) % n;
    used.add(got);
    return (prev = got);
  });
}
