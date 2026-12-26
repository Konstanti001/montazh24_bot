// Подписи и QR-код как слои редактора (Mi 2026-12-26: «чтобы любой слой можно было выделить… и настроить»). Настоящими
// касаниями на каждой подписи вида: нажали — рамка на буквах, потянули — подпись идёт ровно за пальцем, шарик меняет размер,
// все ползунки панели «Текст» ведутся гуляющим пальцем, панель не шире себя.
// Стенд Корана поднимает сам, свежий: правки прошлого прогона остались бы в виде.
//   node tests/stand/layers.mjs [папка для снимков]      STAND_W=320 STAND_H=568 — узкий экран
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
const { chromium } = createRequire("/")("playwright");

const OUT = process.argv[2] || "", W = Number(process.env.STAND_W || 390), H = Number(process.env.STAND_H || 844);
const PORT = 8700 + (process.pid % 60), stand = spawn(process.execPath, [new URL("./quran.ts", import.meta.url).pathname, String(PORT)], { stdio: ["ignore", "pipe", "ignore"] });
process.on("exit", () => stand.kill("SIGKILL"));
await new Promise((ok, no) => { stand.stdout.on("data", (d) => String(d).includes("localhost") && ok()); stand.on("exit", () => no(new Error("стенд не поднялся"))); });
const browser = await chromium.launch(), ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: true, isMobile: true });
const p = await ctx.newPage(), errors = [], bad = [], wait = (ms) => p.waitForTimeout(ms);
p.on("pageerror", (e) => errors.push(String(e)));
const cdp = await ctx.newCDPSession(p), touch = (type, pts) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y]) => ({ x, y })) });
const drag = async (x, y, dx, dy, shake = 0) => {
  await touch("touchStart", [[x, y]]);
  for (let i = 1; i <= 10; i++) { await touch("touchMove", [[x + (dx * i) / 10, y + (dy * i) / 10 + (i % 2 ? shake : -shake)]]); await wait(12); }
  await touch("touchEnd", []); await wait(120);
};
const shot = async (name) => { if (OUT) await p.screenshot({ path: `${OUT}/${name}.png` }); };

await p.goto(`http://localhost:${PORT}/app/quran/`);
await p.waitForFunction(() => document.querySelector("#deck .ph.on .txt")?.children.length && document.querySelector("#edBtn"));
await wait(800);
await p.evaluate((names) => { for (const b of document.querySelectorAll("#chips button")) if (names.includes(b.innerText.trim()) && !b.classList.contains("on")) b.click(); }, ["Заголовок", "Тема", "Чтец", "QR-код"]);
await wait(600);
await p.evaluate(() => document.querySelector("#edBtn").click());
await p.waitForSelector(".fs-stage .txt"); await wait(900);

/** Где слой на экране и где рамка; `mid` — середина букв. */
const at = (k) => p.evaluate((k) => {
  const el = [...document.querySelectorAll(k === "qr" ? ".fs-stage .qrl .pk-qr" : `.fs-stage [data-k="${k}"]`)].filter((e) => e.offsetWidth).at(-1);
  if (!el) return null;
  // Строка подписи во всю ширину кадра, поэтому меряем сами буквы.
  const g = document.createRange(); g.selectNodeContents(el);
  const r = (k === "qr" ? el : g).getBoundingClientRect(), c = document.querySelector('[data-fs="cap"]'), f = c.getBoundingClientRect();
  return { mid: [r.x + r.width / 2, r.y + r.height / 2], w: r.width, h: r.height, frame: c.offsetWidth ? [f.x, f.y, f.right, f.bottom] : null, sub: document.querySelector('[data-fs="sub"]').textContent };
}, k);
const press = async (x, y) => { await touch("touchStart", [[x, y]]); await wait(40); await touch("touchEnd", []); await wait(300); };

for (const k of ["topic", "label", "rec", "qr"]) {
  let a = await at(k);
  if (!a) { bad.push([k, "нет в кадре"]); continue; }
  // Нажимаем у левого края букв: в середине может лежать кнопка «Настроить» соседнего слоя.
  const x = a.mid[0] - a.w * 0.3, y = a.mid[1];
  await press(x, y); a = await at(k);
  if (!a.frame || a.frame[0] > a.mid[0] || a.frame[2] < a.mid[0] || a.frame[1] > y || a.frame[3] < y) bad.push([k, "рамка не на слое", a.frame]);
  await shot(`${k}-frame`);
  const by = k === "rec" ? -40 : 40; // чтец стоит у низа кадра, ниже ему некуда
  await drag(x, y, 0, by);
  const b = await at(k), dy = b.mid[1] - a.mid[1];
  if (Math.abs(dy - by) > 3.5) bad.push([k, "не за пальцем", Math.round(dy * 10) / 10]);
  const ball = await p.evaluate(() => { const e = document.querySelector(".fs-cap .fs-h.size"), r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
  await drag(ball[0], ball[1], 22, 10);
  const c = await at(k);
  if (c.w <= b.w && c.h <= b.h) bad.push([k, "шарик не меняет размер", [b.w, c.w]]);
}

let n = 0;
await p.evaluate(() => document.querySelector('[data-tab="text"]').click()); await wait(350);
for (const k of ["topic", "label", "rec", "num", "qr"]) {
  await p.evaluate((k) => document.querySelector(`[data-ls="${k}"]`).click(), k); await wait(150);
  for (const t of ["text", "outline", "box", "shadow"]) {
    if (!(await p.evaluate((t) => { const e = document.querySelector(`[data-lt="${t}"]`); if (!e.offsetWidth) return false; e.click(); return true; }, t))) continue;
    await p.evaluate((t) => { const e = document.querySelector(`[data-t="${t}"]`); if (e?.offsetWidth && !e.checked) e.click(); }, t === "box" ? "fx.box" : "qr.shOn"); await wait(80);
    const wide = await p.evaluate(() => { const b = document.querySelector(".fs-body"); return b.scrollWidth - b.clientWidth; });
    if (wide > 0) bad.push([k, t, "панель шире себя", wide]);
    const keys = await p.evaluate(() => [...document.querySelectorAll('[data-pane="text"] input[type=range]')].filter((e) => e.offsetWidth).map((e) => e.dataset.r));
    for (const r of keys) {
      const q = `[data-pane="text"] input[data-r="${r}"]`;
      const s = await p.evaluate((q) => { const e = document.querySelector(q); e.scrollIntoView({ block: "center" }); const b = e.getBoundingClientRect(); return { x: b.x, y: b.y + b.height / 2, w: b.width, f: (e.value - e.min) / (e.max - e.min), v: e.value }; }, q);
      const from = s.x + 14 + (s.w - 28) * s.f, to = s.f > 0.5 ? s.x + s.w * 0.12 : s.x + s.w * 0.9;
      await drag(from, s.y, to - from, 0, 6); n++;
      const e = await p.evaluate((q) => [document.querySelector(q).value, document.querySelector(".fs-body").scrollLeft], q);
      if (e[0] === s.v) bad.push([k, t, r, "не ведётся", s.v]);
      if (e[1]) bad.push([k, t, r, "панель уехала вбок", e[1]]);
    }
    await shot(`${k}-${t}`);
  }
}
console.log("ползунков", n, "плохо", JSON.stringify(bad), "ошибки", JSON.stringify(errors));
await browser.close();
process.exit(bad.length || errors.length ? 1 : 0);
