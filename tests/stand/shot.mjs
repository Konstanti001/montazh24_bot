// Открывает стенд в Chromium (Playwright), выполняет сценарий и делает снимок.
// node tests/stand/shot.mjs <снимок.png> '<json: {style, opts}>' '<css-селектор>' "$(cat tests/stand/gestures.js)"
import { createRequire } from "node:module"; const { chromium } = createRequire("/")("playwright");
const [,, out, o = "{}", sel = ".fs-frame", script = ""] = process.argv;
const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: +process.env.STAND_W || 430, height: +process.env.STAND_H || 900 }, deviceScaleFactor: 2, hasTouch: true });
const errs = [];
p.on("pageerror", (e) => errs.push(String(e)));
await p.goto("http://localhost:8765/?o=" + encodeURIComponent(o));
await p.waitForFunction("window.ready === true", null, { timeout: 15000 }).catch((e) => errs.push("not ready " + e));
await p.waitForTimeout(1500);
if (script) { const r = await p.evaluate(`(async()=>{${script}})()`).catch((e) => errs.push("script: " + e)); if (r !== undefined) console.log("RESULT", JSON.stringify(r)); await p.waitForTimeout(500); }
const el = await p.$(sel);
if (el) await el.screenshot({ path: out }); else { errs.push("no " + sel); await p.screenshot({ path: out }); }
console.log(errs.length ? "ERRORS\n" + errs.join("\n") : "no errors");
await b.close();
