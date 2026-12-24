// Mi 2026-12-19: on entering the Quran page — «Не загрузились шрифты: undefined is not an object (evaluating 'f of S.cat.fonts')».
// A /fonts answer cut off halfway (the phone left the app while it loaded) reads as {} and was kept on the phone, so the
// next visit drew the page from a font list without fonts. Now an empty answer is never kept, a kept copy without the
// list is not used, and a broken answer is asked once more.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

const store = new Map();
globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
globalThis.window = { Telegram: { WebApp: { initDataUnsafe: { user: { id: 7 } } } } };
globalThis.document = { createElement: () => ({}), head: { append() {} } };

const quick = await import("../apps/worker/public/app/quick.js");
const subs = await import("../apps/worker/public/app/subsettings.js");

const CAT = { fonts: [{ id: "Rubik Bold", family: "Rubik", weight: 700, scripts: ["cyr", "lat"] }], base: { font: "Rubik Bold", fx: {}, translation: { fx: {} }, title: {} }, looks: [{ id: "youtube", look: {} }] };
const STYLE = { font: "Rubik Bold" };

beforeEach(() => { store.clear(); subs.S.ready = null; subs.S.cat = null; });

test("quick.js: an empty answer is not kept, and an old empty copy is not given back", () => {
  quick.remember("fonts", {});
  assert.equal(quick.recall("fonts"), null);
  store.set("quick1:7:fonts", JSON.stringify({ at: Date.now(), data: {} }));
  assert.equal(quick.recall("fonts"), null);
  quick.remember("fonts", CAT);
  assert.deepEqual(quick.recall("fonts"), CAT);
});

test("a kept font list without fonts is skipped: the page takes the server's list", async () => {
  store.set("quick1:7:fonts", JSON.stringify({ at: Date.now(), data: { base: {}, looks: [] } }));
  const api = async (path) => (path === "/fonts" ? CAT : path === "/text-style" ? { style: STYLE } : []);
  await subs.initSubStyle(api);
  assert.deepEqual(subs.S.cat, CAT);
  assert.deepEqual(quick.recall("fonts"), CAT);
});

test("a copy kept before the letter widths (Mi 2026-12-24) is skipped: the editor would count the lines unlike the reel", async () => {
  const fresh = { ...CAT, fonts: [{ ...CAT.fonts[0], adv: [0.55, 0.63] }] };
  store.set("quick1:7:fonts", JSON.stringify({ at: Date.now(), data: CAT }));
  await subs.initSubStyle(async (path) => (path === "/fonts" ? fresh : path === "/text-style" ? { style: STYLE } : []));
  assert.deepEqual(subs.S.cat, fresh);
  assert.deepEqual(quick.recall("fonts"), fresh);
});

test("an answer cut off halfway is asked once more and is not kept", async () => {
  let calls = 0;
  const api = async (path) => {
    if (path !== "/fonts") return path === "/text-style" ? { style: STYLE } : [];
    calls++;
    return calls === 1 ? {} : CAT;
  };
  await subs.initSubStyle(api);
  assert.equal(calls, 2);
  assert.deepEqual(subs.S.cat, CAT);
});

test("two broken answers: a clear message instead of «f of S.cat.fonts»", async () => {
  const api = async (path) => (path === "/fonts" ? {} : path === "/text-style" ? { style: STYLE } : []);
  await assert.rejects(subs.initSubStyle(api), /не целиком/);
  assert.equal(quick.recall("fonts"), null);
});
