// Telegram's web view keeps old JS and CSS (Mi saw the old ayah number sign after a release, 2026-12-12), so the editor's
// files are loaded with a ?v= stamp. Every reference to one module must carry the same stamp: a module imported under two
// addresses runs twice, with two separate states.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const dir = new URL("../apps/worker/public/app/", import.meta.url).pathname;
const files = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? files(p) : /\.(js|html)$/.test(n) ? [p] : []; });

test("subsettings.js, fontstudio.js и fontstudio.css везде с одной меткой ?v=", () => {
  const seen = new Set();
  for (const f of files(dir)) {
    const src = readFileSync(f, "utf8");
    for (const m of src.matchAll(/["'](?:\.\.?\/)+(subsettings\.js|fontstudio\.js|fontstudio\.css)(\?v=\w+)?["']/g)) {
      assert.ok(m[2], `${f}: ${m[1]} без метки ?v=`);
      seen.add(m[2]);
    }
  }
  assert.equal(seen.size, 1, `разные метки: ${[...seen].join(", ")}`);
});
