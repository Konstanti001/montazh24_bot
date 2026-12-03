import { test } from "node:test";
import assert from "node:assert/strict";
import { isStockUrl, resolveStockSource, sourceOrder, stockHost } from "./stock.ts";
import { parseBrandbook } from "./brandbook.ts";
import { parseTextReelSpec } from "./textreel.ts";

test("stock urls: only Pixabay and Pexels CDNs over https", () => {
  assert.equal(stockHost("https://cdn.pixabay.com/video/a.mp4"), "pixabay");
  assert.equal(stockHost("https://videos.pexels.com/video-files/1/1-hd_1280_720_25fps.mp4"), "pexels");
  assert.equal(stockHost("https://images.pexels.com/photos/1/a.jpeg"), "pexels");
  assert.equal(isStockUrl("http://videos.pexels.com/a.mp4"), false);
  assert.equal(isStockUrl("https://www.pexels.com/video/a-1/"), false);
  assert.equal(isStockUrl("https://videos.pexels.com.evil.example/a.mp4"), false);
  assert.equal(isStockUrl("https://user@videos.pexels.com/a.mp4"), false);
  assert.equal(isStockUrl("https://videos.pexels.com:8443/a.mp4"), false);
  assert.equal(isStockUrl(42), false);
});

test("stock source: the chosen one when its key is set, else the one that has a key", () => {
  const both = { pixabay: true, pexels: true };
  assert.equal(resolveStockSource("pexels", both), "pexels");
  assert.equal(resolveStockSource("both", both), "both");
  assert.equal(resolveStockSource("pexels", { pixabay: true, pexels: false }), "pixabay");
  assert.equal(resolveStockSource("both", { pixabay: false, pexels: true }), "pexels");
  assert.equal(resolveStockSource("pixabay", { pixabay: false, pexels: false }), null);
  assert.deepEqual(sourceOrder("both", 0), ["pixabay", "pexels"]);
  assert.deepEqual(sourceOrder("both", 1), ["pexels", "pixabay"]);
  assert.deepEqual(sourceOrder("pexels", 3), ["pexels"]);
});

test("old styles and specs keep Pixabay; a bad source is refused", () => {
  assert.equal(parseBrandbook({}).extras.brollSource, "pixabay");
  assert.equal(parseBrandbook({ extras: { broll: true, brollSource: "pexels" } }).extras.brollSource, "pexels");
  assert.throws(() => parseBrandbook({ extras: { brollSource: "toString" } }));
  assert.equal(parseTextReelSpec({ text: "Привет", voice: { provider: "openai", id: "alloy" } }).visuals.source, "pixabay");
});
