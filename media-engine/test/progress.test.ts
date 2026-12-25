// Ход сборки ролика (Mi 2026-12-24: «пока ролик собирается, нужно сделать линию прогресса»): линия на странице треда ползёт по
// настоящей работе сборщика, поэтому вести идут только вперёд и не чаще положенного.
import { test } from "node:test";
import assert from "node:assert/strict";
import { Progress, reelShares, videoShares } from "../src/progress.ts";
import { run } from "../src/ffmpeg.ts";

test("этапы делят линию на доли; внутри этапа доля заполняется работой, назад линия не идёт", () => {
  const got: number[] = [], p = new Progress((x) => got.push(x), 0);
  p.stage(0.2); p.part(0.5); p.part(0.25); p.part(1);
  p.stage(0.6); p.part(0.5); p.part(7); p.part(NaN);
  p.stage(1); p.part(1);
  assert.deepEqual(got, [0.1, 0.2, 0.4, 0.6, 1]);
});

test("этап пропустили на середине (одна картинка на весь ролик): линия всё равно доходит до его конца", () => {
  const got: number[] = [], p = new Progress((x) => got.push(x), 0);
  p.stage(0.2); p.stage(0.6); p.stage(0.5); p.stage(1); p.part(1);
  assert.deepEqual(got, [0.2, 0.6, 1]);
});

test("вести не чаще раза в `every`: на долгом этапе их немного, и последняя не старее срока", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1_000_000 });
  const got: number[] = [], p = new Progress((x) => got.push(x), 3000);
  p.stage(1);
  for (let i = 1; i <= 100; i++) { p.part(i / 100); t.mock.timers.tick(100); }
  assert.deepEqual(got, [0.01, 0.31, 0.61, 0.91]);
});

test("доли этапов идут по порядку и оставляют место на отправку файла; озвучка голосом занимает больше готового чтения", () => {
  for (const narrated of [false, true]) {
    const s = reelShares(narrated), order = [s.voice, s.media, s.picture, s.final];
    assert.deepEqual(order, [...order].sort((a, b) => a - b)); assert.ok(s.voice > 0 && s.final < 1);
  }
  assert.ok(reelShares(true).voice > reelShares(false).voice);
});

test("FFmpeg сам говорит, сколько секунд ролика уже готово; без слушателя команда прежняя", async () => {
  const got: number[] = [];
  const r = await run("echo", ["out_time_us=1500000\nframe=3\nout_time_us=N/A\nout_time_us=2000000"], { onTime: (sec) => got.push(sec) });
  assert.deepEqual([got.at(-1), r.code, r.stdout], [2, 0, ""], "сами вести в памяти не копятся");
  assert.equal((await run("echo", ["а"])).stdout.trim(), "а");
});

test("монтаж видео: доли этапов идут по порядку, выключенный этап места не занимает, на отправку место остаётся", () => {
  const all = videoShares({ download: true, copy: true, speech: true, mask: true, motion: true });
  assert.ok(0 < all.get && all.get < all.speech && all.speech < all.prep && all.prep < all.motion && all.motion < all.render && all.render < 1);
  const plain = videoShares({ download: true, copy: false, speech: false, mask: false, motion: false });
  assert.equal(plain.get, plain.speech); // ни копии, ни распознавания
  assert.equal(plain.prep, plain.motion); // графики нет
  assert.ok(plain.render > 0.85 && plain.render < 1);
  // Пересборка из своего файла («Текст в Reels» отдаёт готовый исходник): скачивать нечего.
  assert.equal(videoShares({ download: false, copy: false, speech: false, mask: false, motion: false }).get, 0);
});
