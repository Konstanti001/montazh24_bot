// Mini App opens to the whole window and is never pulled down by a swipe (owner's decision 2026-12-11).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { initTelegramWindow } from "../apps/worker/public/app/tgwindow.js";

function fakeTg(platform, version = "8.0") {
  const calls = [];
  const tg = { platform, isFullscreen: false, isVersionAtLeast: (v) => Number(version) >= Number(v) };
  for (const m of ["ready", "expand", "disableVerticalSwipes", "enableVerticalSwipes", "requestFullscreen"]) tg[m] = () => calls.push(m);
  return { tg, calls };
}

test("on a phone the app expands, goes full screen and turns the swipe-down off", () => {
  for (const p of ["ios", "android"]) {
    const { tg, calls } = fakeTg(p);
    initTelegramWindow(tg);
    assert.deepEqual(calls, ["ready", "expand", "disableVerticalSwipes", "requestFullscreen"]);
  }
});

test("on a computer or an old Telegram there is no full screen, but the swipe stays off", () => {
  const desk = fakeTg("tdesktop"); initTelegramWindow(desk.tg);
  assert.ok(!desk.calls.includes("requestFullscreen") && desk.calls.includes("disableVerticalSwipes"));
  const old = fakeTg("ios", "7.0"); initTelegramWindow(old.tg);
  assert.ok(!old.calls.includes("requestFullscreen"));
  assert.doesNotThrow(() => initTelegramWindow(undefined));
});

test("no screen turns the swipe-down back on, and every page uses the shared window setup", () => {
  const dir = "apps/worker/public/app";
  const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? files(join(d, e.name)) : [join(d, e.name)]);
  for (const f of files(dir).filter((f) => f.endsWith(".js"))) {
    assert.ok(!/enableVerticalSwipes\?*\.?\(/.test(readFileSync(f, "utf8")), `${f} re-enables the swipe`);
  }
  for (const f of ["app.js", "text/text.js", "quran/quran.js"]) assert.match(readFileSync(join(dir, f), "utf8"), /initTelegramWindow\(tg\)/);
});
