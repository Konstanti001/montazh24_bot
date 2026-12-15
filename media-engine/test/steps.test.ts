import { test } from "node:test";
import assert from "node:assert/strict";
import { Steps } from "../src/steps.ts";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test("each mark closes the stage since the previous one; time in a wrapped call is its own line", async () => {
  const s = new Steps();
  await wait(30);
  s.mark("first");
  const slow = s.timed("narrator", async (ms: number) => { await wait(ms); return ms; });
  await Promise.all([slow(60), slow(60)]); // at once: counted by wall time, not twice
  await wait(20);
  s.mark("second");
  assert.deepEqual(s.list.map(([n]) => n), ["first", "narrator", "second"]);
  const [, narr] = s.list[1]!;
  const [, rest] = s.list[2]!;
  assert.ok(narr >= 50 && narr < 110, `narrator ${narr}`);
  assert.ok(rest >= 10 && rest < 60, `rest ${rest}`);
  assert.ok(s.list[0]![1] >= 25);
});
