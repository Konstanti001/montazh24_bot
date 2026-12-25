/**
 * How much of one build is really done, 0…1, for the line on the thread's page (Mi 2026-12-24: «пока ролик собирается, нужно
 * сделать линию прогресса»). Each stage has its share of the whole, by the time stages take in real builds; inside a stage the
 * share fills with the work done: files downloaded, seconds of the reel FFmpeg has written. It only goes forward, and the news
 * of it leaves not more often than once in `every` ms.
 */
export class Progress {
  private readonly send: (done: number) => void;
  private readonly every: number;
  private from = 0;
  private to = 0;
  private sent = 0;
  private sentAt = 0;

  constructor(send: (done: number) => void, every = 3000) {
    this.send = send;
    this.every = every;
  }

  /** The next stage begins, the one before it is done; this one ends at `to` of the whole build. */
  stage(to: number): void {
    this.from = this.to;
    this.to = Math.min(1, Math.max(this.from, to));
    this.part(0);
  }

  /** `x` of the current stage is done, 0…1. */
  part(x: number): void {
    const done = Math.round((this.from + (this.to - this.from) * Math.min(1, Math.max(0, x || 0))) * 1000) / 1000;
    if (done <= this.sent || Date.now() - this.sentAt < this.every) return;
    this.sent = done;
    this.sentAt = Date.now();
    this.send(done);
  }
}

/**
 * Where the stages of a reel made of a voice and pictures end (`processTextJob`), by the time they take: a reel of 20 s on
 * 2026-12-24 took 2 s for the recitation, 34 s for the picture and 15 s for the last pass. A narrator reading by a voice service
 * (a text, a translation, a tafsir) takes far longer than cutting the ready recitation: `narrated`.
 */
export function reelShares(narrated: boolean): { voice: number; media: number; picture: number; final: number } {
  const voice = narrated ? 0.25 : 0.04, at = (x: number) => voice + (1 - voice) * x;
  return { voice, media: at(0.04), picture: at(0.68), final: at(0.97) };
}

/**
 * Где кончаются этапы монтажа видео («Видео → Reels», `processJob`) на линии сборки, по тому, что включено в стиле.
 * Веса по замерам 2026-12-25 на 40 секундах видео с телефона: рабочая копия и распознавание речи идут одновременно,
 * маска человека для фона и моушн-графика рисуются долго, финальный монтаж занимает основное время.
 */
export function videoShares(on: { download: boolean; copy: boolean; speech: boolean; mask: boolean; motion: boolean }): { get: number; speech: number; prep: number; motion: number; render: number } {
  const w = [on.download ? 1 : 0, Math.max(on.copy ? 3 : 0, on.speech ? 2 : 0), 1 + (on.mask ? 4 : 0), on.motion ? 6 : 0, 8, 1];
  const total = w.reduce((a, x) => a + x, 0);
  let sum = 0;
  const [get, speech, prep, motion, render] = w.slice(0, 5).map((x) => Math.round(((sum += x) / total) * 1000) / 1000) as [number, number, number, number, number];
  return { get, speech, prep, motion, render };
}
