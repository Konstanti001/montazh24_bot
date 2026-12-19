import { test } from "node:test";
import assert from "node:assert/strict";
import { TREND_QUERIES } from "@montazher/shared";
import { fetchTrends, trendReport, ytKey } from "../src/lib/yt-trends.ts";

const now = new Date("2026-12-21T06:00:00Z");

test("the week's search: short videos by views since 7 days ago, then their numbers 50 ids a request", async () => {
  const asked: URL[] = [];
  const fake = (async (url: string) => {
    const u = new URL(url);
    asked.push(u);
    if (u.pathname.endsWith("/search")) {
      const ru = u.searchParams.get("relevanceLanguage") === "ru";
      return new Response(JSON.stringify({ items: ru ? [{ id: { videoId: "r1" } }] : [{ id: { videoId: "w1" } }, { id: { videoId: "w1" } }, { id: {} }] }));
    }
    return new Response(JSON.stringify({ items: u.searchParams.get("id")!.split(",").map((id) => ({
      id, snippet: { title: id === "r1" ? "Kuran" : "Quran", channelTitle: "c", publishedAt: "2026-12-20T00:00:00Z" },
      statistics: { viewCount: "1000", likeCount: "5" }, contentDetails: { duration: "PT25S" },
    })) }));
  }) as typeof fetch;
  const videos = await fetchTrends("k", now, fake);
  const searches = asked.filter((u) => u.pathname.endsWith("/search"));
  assert.equal(searches.length, TREND_QUERIES.length);
  assert.equal(searches[0]!.searchParams.get("videoDuration"), "short");
  assert.equal(searches[0]!.searchParams.get("order"), "viewCount");
  assert.equal(searches[0]!.searchParams.get("publishedAfter"), "2026-12-14T06:00:00.000Z");
  assert.equal(searches[0]!.searchParams.get("key"), "k");
  const lists = asked.filter((u) => u.pathname.endsWith("/videos"));
  assert.equal(lists.length, 1);
  assert.deepEqual(videos.map((x) => [x.id, x.seconds, x.views, x.ru]), [["r1", 25, 1000, true], ["w1", 25, 1000, false]]);
});

test("a refusal from YouTube comes back in plain words, and without a key nothing is asked", async () => {
  const off = (async () => new Response(JSON.stringify({ error: { errors: [{ reason: "accessNotConfigured" }] } }), { status: 403 })) as typeof fetch;
  const [m] = await trendReport({ YOUTUBE_API_KEY: "k" }, off);
  assert.match(m!, /не включён YouTube Data API v3/);
  let called = false;
  const [n] = await trendReport({}, (async () => { called = true; return new Response("{}"); }) as typeof fetch);
  assert.equal(called, false);
  assert.match(n!, /YOUTUBE_API_KEY/);
});

test("the own key wins over the voice key", () => {
  assert.equal(ytKey({ YOUTUBE_API_KEY: " y ", GOOGLE_TTS_API_KEY: "g" }), "y");
  assert.equal(ytKey({ GOOGLE_TTS_API_KEY: "g" }), "g");
});
