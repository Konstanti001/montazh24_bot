import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { parseBrandbook, parseTextReelSpec } from "@montazher/shared";
import { probe } from "../src/ffmpeg.ts";
import { autoShotSec, buildMp3, buildSource, photoFilter, shotPlan, voiceText, xfadeOffsets } from "../src/textreel.ts";

const hasFfmpeg = spawnSync("ffmpeg", ["-version"]).status === 0;
const ff = (...a: string[]) => { const r = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...a]); if (r.status !== 0) throw new Error(String(r.stderr)); };

test("shot plan fills the voice exactly, transitions included", () => {
  const { n, d } = shotPlan(20, 4, 0.6);
  assert.equal(n, 6);
  assert.ok(Math.abs(n * d - (n - 1) * 0.6 - 20) < 1e-9);
  assert.deepEqual(xfadeOffsets([4, 4, 4], 0.5), [3.5, 7]);
  assert.equal(shotPlan(2, 4, 0.6).n, 1);
});

test("photo filters only hold numbers and fixed names", () => {
  for (const m of ["zoomin", "zoomout", "pan", "flyin", "fall", "none"]) assert.match(photoFilter(m, 1080, 1920, 4, 3), /\[v\]$/);
});

test("text is voiced piece by piece and turned into a video and an MP3", { skip: !hasFfmpeg, timeout: 300_000 }, async () => {
  const dir = await mkdtemp(join(tmpdir(), "tr-test-"));
  const realFetch = globalThis.fetch;
  try {
    ff("-f", "lavfi", "-i", "sine=f=300:d=1.2", "-c:a", "libmp3lame", join(dir, "tone.mp3"));
    const tone = await readFile(join(dir, "tone.mp3"));
    const calls: string[] = [];
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      const u = String(url);
      const body = JSON.parse(String(init?.body ?? "{}"));
      if (u.includes("api.openai.com")) { calls.push(`openai:${body.voice}:${body.input}`); return new Response(tone); }
      if (u.includes("api.elevenlabs.io")) {
        calls.push(`eleven:${body.text}`);
        const chars = [...body.text as string];
        return Response.json({ audio_base64: tone.toString("base64"), alignment: { characters: chars, character_start_times_seconds: chars.map((_, i) => i * 0.03), character_end_times_seconds: chars.map((_, i) => i * 0.03 + 0.03) } });
      }
      return realFetch(url, init);
    }) as typeof fetch;
    const spec = parseTextReelSpec({
      text: "Пророк сказал: خيركم من تعلم القرآن وعلمه. Это хадис.", voice: { provider: "openai", id: "marin" }, arabicVoice: { provider: "elevenlabs", id: "abc123" },
      visuals: { shotSec: 2, transition: "mix", motion: "mix" },
    });
    const v = await voiceText(dir, spec, {}, { openai: "k", elevenlabs: "k" });
    assert.deepEqual(calls.map((c) => c.split(":")[0]), ["openai", "eleven", "openai"]);
    assert.ok(v.words.length >= 9, String(v.words.length));
    for (let i = 1; i < v.words.length; i++) assert.ok(v.words[i]!.start >= v.words[i - 1]!.start, "words in order");
    assert.ok(v.duration > 3.5 && v.duration < 5, String(v.duration));

    ff("-f", "lavfi", "-i", "testsrc2=s=800x600:d=1", "-frames:v", "1", join(dir, "a.png"));
    ff("-f", "lavfi", "-i", "smptebars=s=600x900:d=1", "-frames:v", "1", join(dir, "b.jpg"));
    ff("-f", "lavfi", "-i", "testsrc=s=640x360:d=3:r=25", "-pix_fmt", "yuv420p", join(dir, "c.mp4"));
    const b = parseBrandbook({ format: "1:1" });
    const total = v.duration + 0.8;
    const out = await buildSource(dir, [{ path: join(dir, "a.png"), type: "image" }, { path: join(dir, "b.jpg"), type: "image" }, { path: join(dir, "c.mp4"), type: "video", duration: 3 }], v.path, total, spec, b);
    const info = await probe(out);
    assert.ok(info.hasAudio && info.hasVideo);
    assert.equal(info.width, 1080);
    assert.ok(Math.abs(info.duration - total) < 0.15, `${info.duration} vs ${total}`);

    // No pictures at all: a plain background, still the right length.
    const bare = await buildSource(dir, [], v.path, total, parseTextReelSpec({ ...spec, visuals: { transition: "cut" } }), b);
    assert.ok(Math.abs((await probe(bare)).duration - total) < 0.15);

    ff("-f", "lavfi", "-i", "sine=f=500:d=10", "-c:a", "libmp3lame", join(dir, "music.mp3"));
    const mp3 = join(dir, "out.mp3");
    await buildMp3(v.path, v.words, total, parseBrandbook({ audio: { music: { trackId: "mine" } } }), join(dir, "music.mp3"), "Хадис", mp3);
    const mi = await probe(mp3);
    assert.ok(mi.hasAudio && !mi.hasVideo && Math.abs(mi.duration - total) < 0.2, String(mi.duration));
  } finally {
    globalThis.fetch = realFetch;
    await rm(dir, { recursive: true, force: true });
  }
});

test("авто-смена кадра: каждый выбранный кадр виден один раз, от 1,5 до 10 с", () => {
  assert.equal(shotPlan(30, autoShotSec(30, 6, 0.6), 0.6).n, 6);
  assert.equal(shotPlan(47.3, autoShotSec(47.3, 11, 0.6), 0.6).n, 11);
  assert.equal(autoShotSec(100, 2, 0.6), 10, "мало кадров: не дольше 10 с, кадры повторятся");
  assert.equal(autoShotSec(10, 40, 0.6), 1.5);
  assert.equal(autoShotSec(10, 0, 0.6), 4);
});
