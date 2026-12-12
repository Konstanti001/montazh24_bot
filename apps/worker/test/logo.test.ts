import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { BrandbookError, parseBrandbook, parseLogoPrefs } from "@montazher/shared";
import { applyLogo, deleteLogo, getLogoPrefs, logoInfo, logoUpload, saveLogoPrefs } from "../src/lib/logo.ts";

function makeEnv() {
  const db = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of readdirSync(dir).sort()) db.exec(readFileSync(new URL(f, dir), "utf8"));
  db.prepare(`INSERT INTO users (id, period_start, credits, created_at) VALUES (1, 0, 3, 0)`).run();
  const stmt = (sql: string, args: unknown[] = []) => ({
    bind: (...a: unknown[]) => stmt(sql, a),
    async first() { return db.prepare(sql).get(...(args as never[])) ?? null; },
    async run() { db.prepare(sql).run(...(args as never[])); return {}; },
  });
  const store = new Set<string>();
  const BUCKET = { head: async (k: string) => (store.has(k) ? {} : null), delete: async (k: string) => { store.delete(k); } };
  const env = { DB: { prepare: (s: string) => stmt(s) }, BUCKET, R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET_NAME: "b" } as never;
  return { env, store };
}

test("logo settings: off by default, saved, checked against the limits", async () => {
  const { env } = makeEnv();
  // never set: off, at the standard place (the middle of the top, small)
  assert.deepEqual(await getLogoPrefs(env, 1), { enabled: false, corner: "topRight", opacity: 0.9, widthPx: 120, x: 0.5, y: 0.11 });
  await saveLogoPrefs(env, 1, { enabled: true, corner: "bottomLeft", widthPx: 260, opacity: 0.6 });
  assert.deepEqual(await getLogoPrefs(env, 1), { enabled: true, corner: "bottomLeft", opacity: 0.6, widthPx: 260 });
  await assert.rejects(saveLogoPrefs(env, 1, { widthPx: 5000 }), BrandbookError);
  await assert.rejects(saveLogoPrefs(env, 1, { corner: "middle" }), BrandbookError);
  // a broken saved value never breaks a render
  assert.equal(parseLogoPrefs({ corner: 1 }).corner, "topRight");
});

test("every job takes the saved logo: on only when switched on and uploaded", async () => {
  const { env, store } = makeEnv();
  const b = parseBrandbook({ overlay: { logo: { enabled: true } } }); // an old job that asked for the logo
  assert.equal(await applyLogo(env, 1, b), undefined); // nothing uploaded, nothing switched on
  assert.equal(b.overlay.logo.enabled, false);

  store.add("users/1/logo");
  await saveLogoPrefs(env, 1, { enabled: true, corner: "topLeft", widthPx: 120 });
  const b2 = parseBrandbook({});
  const url = await applyLogo(env, 1, b2);
  assert.match(url!, /users\/1\/logo/);
  assert.deepEqual(b2.overlay.logo, { enabled: true, corner: "topLeft", opacity: 0.85, widthPx: 120 });
  assert.equal((await logoInfo(env, 1)).has, true);

  await saveLogoPrefs(env, 1, { enabled: false, corner: "topLeft", widthPx: 120 });
  assert.equal(await applyLogo(env, 1, b2), undefined);
  assert.equal(b2.overlay.logo.enabled, false);

  // deleting the logo switches it off and keeps where it stood
  await saveLogoPrefs(env, 1, { enabled: true, corner: "bottomRight" });
  const after = await deleteLogo(env, 1);
  assert.equal(after.enabled, false);
  assert.equal(after.corner, "bottomRight");
  assert.equal((await logoInfo(env, 1)).has, false);
});

test("the look of the logo: saved with the settings; the original is kept beside the picture for the video", async () => {
  const { env, store } = makeEnv();
  const look = { cut: "mark", tint: "#ffffff", shape: "circle", plate: "glass", frame: "gold", shadow: true } as const;
  await saveLogoPrefs(env, 1, { enabled: true, ...look });
  assert.deepEqual(await getLogoPrefs(env, 1), { enabled: true, corner: "topRight", opacity: 0.85, widthPx: 180, ...look });
  await assert.rejects(saveLogoPrefs(env, 1, { shape: "star" }), BrandbookError);
  await assert.rejects(saveLogoPrefs(env, 1, { tint: "red" }), BrandbookError);

  store.add("users/1/logo"); store.add("users/1/logo-src");
  assert.equal((await logoInfo(env, 1)).hasSrc, true);
  assert.match(await logoUpload(env, 1, "src"), /users\/1\/logo-src/);
  assert.match(await logoUpload(env, 1, "styled"), /users\/1\/logo\?/);
  assert.equal(store.has("users/1/logo-src"), true);
  // a plain upload is a new logo from an older Mini App: the old original no longer fits it
  assert.match(await logoUpload(env, 1, undefined), /users\/1\/logo\?/);
  assert.equal(store.has("users/1/logo-src"), false);
  // the job gets the look with the settings
  const b = parseBrandbook({});
  await applyLogo(env, 1, b);
  assert.equal(b.overlay.logo.shadow, true);
  store.add("users/1/logo-src");
  await deleteLogo(env, 1);
  assert.equal(store.has("users/1/logo-src"), false);
});

test("«Сбросить настройки»: логотип возвращается на стандартное место, картинка, вид и выключатель остаются", async () => {
  const { env } = makeEnv();
  const { resetLogoPlace } = await import("../src/lib/logo.ts");
  // nothing saved yet: nothing to write, the standard place as it is
  assert.equal((await resetLogoPlace(env, 1)).y, 0.11);
  await saveLogoPrefs(env, 1, { enabled: true, corner: "bottomLeft", widthPx: 260, opacity: 0.6, cut: "bg", shadow: true });
  assert.deepEqual(await resetLogoPlace(env, 1), { enabled: true, corner: "topRight", opacity: 0.9, widthPx: 120, x: 0.5, y: 0.11, cut: "bg", shadow: true });
  assert.deepEqual(await getLogoPrefs(env, 1), { enabled: true, corner: "topRight", opacity: 0.9, widthPx: 120, x: 0.5, y: 0.11, cut: "bg", shadow: true });
});
