/**
 * Очередь публикаций (Mi 2026-12-22): когда какой ролик выходит и что с ним сделает площадка. Здесь только расчёт, без
 * сети и базы.
 *
 * Полоса («lane») — ряд роликов со своим временем выхода: у каждого треда «Контент-завода» своя, у разовых роликов одна
 * общая. В полосе ролики выходят строго по порядку: неготовый первый держит следующих (план Mi «Так и делаем»,
 * 2026-12-19), а пустое время пропускается. Время, которое владелец поставил ролику сам, полосу не ждёт.
 */

/** YouTube shows a vertical or square video of at most three minutes as a Short (Help 15424877, since 2024-10-15). */
export const SHORTS_MAX_SEC = 180;
/** A reel that was not ready at its time may still go out this long after it; later it takes the next time. */
export const LATE_MS = 2 * 3600_000;

const DAY = 24 * 3600_000;
const minutesOf = (hhmm: string) => { const m = /^(\d{2}):(\d{2})$/.exec(hhmm); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

/** The first `n` times of the lane after `after` (ms). `tz` — minutes east of UTC. */
export function slotsAfter(times: readonly string[], tz: number, after: number, n: number): number[] {
  const mins = [...new Set(times.map(minutesOf).filter((x): x is number => x !== null))].sort((a, b) => a - b);
  const out: number[] = [];
  if (!mins.length) return out;
  const shift = tz * 60_000;
  // Midnight of the owner's day that holds `after`.
  for (let day = Math.floor((after + shift) / DAY) * DAY - shift; out.length < n; day += DAY) {
    for (const m of mins) {
      const t = day + m * 60_000;
      if (t > after && out.length < n) out.push(t);
    }
  }
  return out;
}
/** The last time of the lane that has already come (≤ now). */
export function lastSlot(times: readonly string[], tz: number, now: number): number | null {
  const t = slotsAfter(times, tz, now - DAY - 1, times.length + 1).filter((x) => x <= now);
  return t.length ? t[t.length - 1]! : null;
}

export interface PlanItem {
  id: string;
  /** The time kept from the last count (ms); null: just added. */
  slotAt: number | null;
  /** The owner set the time by hand. */
  pinned: boolean;
}
export interface PlanSlot { slotAt: number; pinned: boolean }

/**
 * The times of a lane's waiting reels, in the order they go out. The first one keeps a time that has just come (it may
 * be on its way or late by at most `LATE_MS`); every other one takes the next free time. With the schedule off
 * (`auto` false) nothing goes out, so all the times are ahead.
 */
export function planLane(items: readonly PlanItem[], times: readonly string[], tz: number, now: number, auto: boolean): Map<string, PlanSlot> {
  const out = new Map<string, PlanSlot>();
  const line: PlanItem[] = [];
  for (const it of items) {
    if (it.pinned && it.slotAt !== null && (it.slotAt > now || (auto && now - it.slotAt <= LATE_MS))) out.set(it.id, { slotAt: it.slotAt, pinned: true });
    else line.push(it);
  }
  const cur = auto ? lastSlot(times, tz, now) : null;
  const ahead = slotsAfter(times, tz, now, line.length);
  let i = 0;
  line.forEach((it, n) => {
    const held = n === 0 && !it.pinned && cur !== null && now - cur <= LATE_MS && it.slotAt !== null && it.slotAt <= cur;
    const at = held ? cur : ahead[i++];
    if (at !== undefined) out.set(it.id, { slotAt: at, pinned: false });
  });
  return out;
}

/** Formats that are not wider than they are tall. */
const TALL = new Set(["9:16", "4:5", "1:1"]);
export const isTall = (format: string | null | undefined): boolean => {
  const f = format || "9:16";
  if (TALL.has(f)) return true;
  const m = /^(\d+):(\d+)$/.exec(f);
  return m ? Number(m[1]) <= Number(m[2]) : true;
};
/** Will YouTube put this reel among Shorts? */
export const isShorts = (sec: number | null | undefined, format: string | null | undefined): boolean => isTall(format) && (sec ?? 0) <= SHORTS_MAX_SEC;

/** What stops a reel on a platform, in the owner's words; null: it fits. Limits checked 2026-12-22. */
export function platformIssue(p: string, r: { sec: number | null; bytes: number | null; format: string | null }): string | null {
  const mb = (r.bytes ?? 0) / 1024 / 1024;
  if (p === "telegram" && mb > 50) return "Файл больше 50 МБ: бот не может отправить его в канал";
  if (p === "instagram") {
    if (mb > 300) return "Файл больше 300 МБ: Instagram его не примет";
    if (r.sec !== null && r.sec < 3) return "Ролик короче 3 секунд: Instagram его не примет";
    if ((r.sec ?? 0) > 15 * 60) return "Ролик длиннее 15 минут: Instagram его не примет";
  }
  return null;
}
