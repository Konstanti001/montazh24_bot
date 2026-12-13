import { test } from "node:test";
import assert from "node:assert/strict";
import { moreButtonData, searchSounds, soundQuery } from "../src/lib/sounds.ts";

test("Russian theme words become English Freesound queries, other words stay", () => {
  assert.equal(soundQuery("Дождь"), "rain ambience");
  assert.equal(soundQuery("костёр"), "campfire");
  assert.equal(soundQuery("rain roof"), "rain roof");
  assert.equal(soundQuery("<b>море</b>!"), "b ocean waves");
});

test("the «more» button fits Telegram's 64-byte limit and keeps no colons", () => {
  const d = moreButtonData("a:b ".repeat(30), 12);
  assert.ok(new TextEncoder().encode(d).length <= 64);
  assert.equal(d.split(":").length, 3);
  assert.equal(moreButtonData("rain", 2), "sx:rain:2");
});

test("search asks only for CC0 sounds and returns previews", async () => {
  let asked = "";
  let auth = "";
  const fake = (async (url: string, init: RequestInit) => {
    asked = url; auth = (init.headers as Record<string, string>).Authorization;
    return new Response(JSON.stringify({ count: 42, results: [
      { id: 1, name: "Rain on roof.wav", username: "u", duration: 12.5, url: "https://freesound.org/s/1/", previews: { "preview-hq-mp3": "https://cdn.freesound.org/previews/0/1_2-hq.mp3" } },
      { id: 2, name: "no preview", username: "u", duration: 3, url: "https://freesound.org/s/2/" },
    ] }));
  }) as typeof fetch;
  const r = await searchSounds({ FREESOUND_API_KEY: "k" }, "rain", 2, fake);
  const u = new URL(asked);
  assert.equal(u.searchParams.get("filter"), 'license:"Creative Commons 0" duration:[1 TO 180]');
  assert.equal(u.searchParams.get("page"), "2");
  assert.equal(auth, "Token k");
  assert.equal(r.total, 42);
  assert.deepEqual(r.sounds.map((s) => s.name), ["Rain on roof"]);
});

test("without a key the search says so", async () => {
  await assert.rejects(() => searchSounds({}, "rain"), /no_freesound_key/);
});
