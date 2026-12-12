// The look of the logo is drawn in the Mini App (apps/worker/public/app/logostyle.js): the parts without a canvas.
import { test } from "node:test";
import assert from "node:assert/strict";
import { LOGO_SHADOW_PAD, cutPixels, logoBody, logoPlace, logoStyled, visibleBox } from "../apps/worker/public/app/logostyle.js";

/** A 9 × 9 picture: cream background, a dark ring, and the same cream inside the ring. */
function badge() {
  const w = 9, d = new Uint8ClampedArray(w * w * 4);
  for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
    const ring = Math.max(Math.abs(x - 4), Math.abs(y - 4)) === 2;
    d.set(ring ? [20, 60, 40, 255] : [240, 235, 215, 255], (y * w + x) * 4);
  }
  return { d, w, a: (x, y) => d[(y * w + x) * 4 + 3], rgb: (x, y) => [...d.slice((y * w + x) * 4, (y * w + x) * 4 + 3)] };
}

test("«Убрать фон»: only the background joined to the edges goes, the inside of the badge stays", () => {
  const b = badge();
  cutPixels(b.d, b.w, b.w, "bg");
  assert.equal(b.a(0, 0), 0);
  assert.equal(b.a(1, 4), 0);
  assert.equal(b.a(2, 4), 255); // the ring
  assert.equal(b.a(4, 4), 255); // the same colour as the background, but inside
  assert.deepEqual(visibleBox(b.d, b.w, b.w), [2, 2, 5, 5]);
});

test("«Только знак»: everything of the background colour goes, a tint paints the sign", () => {
  const b = badge();
  cutPixels(b.d, b.w, b.w, "mark", "#ffffff");
  assert.equal(b.a(0, 0), 0);
  assert.equal(b.a(4, 4), 0);
  assert.equal(b.a(2, 4), 255);
  assert.deepEqual(b.rgb(2, 4), [255, 255, 255]);
  const own = badge();
  cutPixels(own.d, own.w, own.w, "mark");
  assert.deepEqual(own.rgb(2, 4), [20, 60, 40]);
});

test("a logo that is already transparent keeps its shape; «Как есть» changes nothing", () => {
  const b = badge();
  for (const [x, y] of [[0, 0], [8, 0], [0, 8], [8, 8]]) b.d[(y * b.w + x) * 4 + 3] = 0;
  cutPixels(b.d, b.w, b.w, "bg");
  assert.equal(b.a(1, 1), 255);
  const same = badge(), before = [...same.d];
  cutPixels(same.d, same.w, same.w, "none");
  assert.deepEqual([...same.d], before);
});

test("what is saved: the settings and only a look that is switched on", () => {
  const base = { enabled: true, corner: "topRight", widthPx: 180, opacity: 0.85, has: true, url: "x" };
  assert.deepEqual(logoBody(base), { enabled: true, corner: "topRight", widthPx: 180, opacity: 0.85 });
  assert.deepEqual(logoBody({ ...base, x: 0.5, y: 0.2, cut: "mark", tint: "#ffffff", shape: "circle", plate: "none", frame: "gold", shadow: true }),
    { enabled: true, corner: "topRight", widthPx: 180, opacity: 0.85, x: 0.5, y: 0.2, cut: "mark", tint: "#ffffff", shape: "circle", frame: "gold", shadow: true });
  assert.equal(logoBody({ ...base, cut: "bg", tint: "#ffffff" }).tint, undefined); // a tint belongs to «Только знак»
  assert.equal(logoStyled(base), false);
  assert.equal(logoStyled({ ...base, shadow: true }), true);
});

test("the place in the frame is the one the video uses, the shadow's room included", () => {
  const l = { corner: "bottomRight", widthPx: 200 };
  assert.deepEqual(logoPlace(l, 1080, 1920, 0.5), { x: 1080 - 200 - 48, y: 1920 - 100 - 160, w: 200, h: 100 });
  // with a shadow the picture is wider, the logo itself stays where it was
  const pad = Math.round(200 * LOGO_SHADOW_PAD), s = logoPlace({ ...l, shadow: true }, 1080, 1920, 1);
  assert.equal(s.w, 200 + 2 * pad);
  assert.equal(s.x + pad, 1080 - 200 - 48);
  assert.equal(s.y + s.h - pad, 1920 - 160);
  assert.deepEqual(logoPlace({ ...l, x: 0.5, y: 0.5 }, 1080, 1920, 1), { x: 440, y: 860, w: 200, h: 200 });
});
