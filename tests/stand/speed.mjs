// Замер быстродействия Mini App (Mi 2026-12-23: «нам нужен ориентир… сравни, какие цифры у нас на медленном процессоре»).
// Нормы и что делать, если не укладываемся, — `.claude/rules/speed.md`.
//   NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt node tests/stand/speed.mjs [ключи]
//   --only=home,quran,tap,swipe,…  только эти замеры        --cpu=6    во сколько раз медленнее процессор (6 — слабый Android)
//   --size=480x1066@1.5            экран телефона: так выглядит недорогой Android с HD-экраном (обычный — 384x832@2.8125)
//   --net=4g|slow4g                сеть                     --class=LOW|AVERAGE|HIGH  класс телефона в User-Agent Telegram
//   --photos=<папка>               свои фото видов (pNN.jpg и миниатюры tNN.jpg; иначе их нарисует ffmpeg)
//   --runs=3                       сколько раз открывать (берётся середина)            --json=<файл>  записать числа
//   --profile=<папка>              записать работу скриптов (.cpuprofile) каждого замера
//   --serve                        только стенд, без замеров: для движка iPhone (`webkit.py`)
//   --film=<папка>                 кадры экрана за время открытия (что человек видит, пока ждёт)
//   --base=<папка app>             мерить другую копию страниц (например, прошлую версию из git worktree)
// Что устроено как в жизни: статика отдаётся по HTTP/2 со сжатием, ETag и max-age=0 (как Cloudflare), у каждого сайта
// (наш, telegram.org, шрифты Google) своё соединение, задержка и скорость сети держатся на уровне TCP, поэтому считаются
// и установка соединения, и TLS. Страницы, API и данные — настоящие, со стенда `quran.ts`.
import http2 from "node:http2";
import http from "node:http";
import net from "node:net";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { execFileSync, spawn } from "node:child_process";

const here = path.dirname(new URL(import.meta.url).pathname);
const arg = (n, d) => { const a = process.argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
const only = arg("only", "").split(",").filter(Boolean);
const CPU = Number(arg("cpu", "6")), CLASS = arg("class", "LOW"), OUT = arg("json", "");
const APP = path.resolve(arg("base", path.join(here, "../../apps/worker/public/app")));
// Сеть: 4g — обычный мобильный интернет 2026 года (P75 у Алекса Рассела), slow4g — как мерит Lighthouse.
const NET = { "4g": { rtt: 100, mbps: 9 }, slow4g: { rtt: 150, mbps: 1.6 } }[arg("net", "4g")];
const RUNS = Number(arg("runs", "3"));
const [VW, VH, DPR] = arg("size", "384x832@2.8125").split(/[x@]/).map(Number);
const cache = path.join(os.tmpdir(), "speed-stand"); fs.mkdirSync(cache, { recursive: true });
/** Фото видов размером и весом как со стока (1080×1620, около 150 КБ, и миниатюра 280×420): рисует ffmpeg, один раз. */
function madePhotos() {
  const dir = path.join(cache, "photos"); fs.mkdirSync(dir, { recursive: true });
  for (let i = 0; i < 15; i++) {
    const n = String(i).padStart(2, "0"), hue = i * 24;
    for (const [k, w, h, q] of [["p", 1080, 1620, 6], ["t", 280, 420, 5]]) {
      const f = path.join(dir, `${k}${n}.jpg`); if (fs.existsSync(f)) continue;
      execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `gradients=s=${w}x${h}:c0=0x203040:c1=0x907050:seed=${i + 1}:n=2:d=1`, "-vf", `hue=h=${hue},noise=alls=${k === "p" ? 14 : 8}:allf=u`, "-frames:v", "1", "-q:v", String(q), f]);
    }
  }
  return dir;
}
const PHOTOS = arg("photos", "") || madePhotos();

// ---------- стенды с настоящим API ----------
const API = 18766, PUB = 18767;
for (const p of [API, PUB]) if (await fetch(`http://localhost:${p}/`).then(() => true, () => false)) { console.error(`Порт ${p} занят стендом от прошлого запуска: закройте его.`); process.exit(1); }
const kids = [
  spawn("node", [path.join(here, "quran.ts"), String(API), PHOTOS], { env: { ...process.env, STAND_MY_STYLES: "1" }, stdio: ["ignore", "ignore", process.env.DBG ? "inherit" : "ignore"] }),
  spawn("node", [path.join(here, "publish.ts"), String(PUB)], { stdio: ["ignore", "ignore", process.env.DBG ? "inherit" : "ignore"] }),
];
// Стенд от прошлого запуска помнит выбранный вид и аяты: числа были бы не с начала. Поэтому каждый запуск начинает с чистого.
const stop = () => kids.forEach((k) => k.kill("SIGKILL"));
process.on("exit", stop); for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => process.exit(1));
const up = async (port, p) => { for (let i = 0; i < 150; i++) { try { const r = await fetch(`http://localhost:${port}${p}`); if (r.status < 500) return; } catch { /* ещё не поднялся */ } await new Promise((r) => setTimeout(r, 200)); } throw new Error(`стенд ${port} не поднялся`); };
await Promise.all([up(API, "/api/quran/config"), up(PUB, "/api/publish")]);

// ---------- наш сервер вместо Cloudflare, telegram.org и шрифтов Google ----------
const HOSTS = { "app.test": "127.0.0.2", "telegram.org": "127.0.0.3", "fonts.googleapis.com": "127.0.0.4", "fonts.gstatic.com": "127.0.0.5", "stock.test": "127.0.0.6" };
const crt = path.join(cache, "c.pem"), keyf = path.join(cache, "k.pem");
if (!fs.existsSync(crt)) execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "3650", "-subj", "/CN=app.test", "-addext", `subjectAltName=${Object.keys(HOSTS).map((h) => `DNS:${h}`).join(",")}`, "-keyout", keyf, "-out", crt], { stdio: "ignore" });
const spki = crypto.createHash("sha256").update(new crypto.X509Certificate(fs.readFileSync(crt)).publicKey.export({ type: "spki", format: "der" })).digest("base64");
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".otf": "font/otf", ".ttf": "font/ttf", ".mp3": "audio/mpeg" };
const packed = new Map();
const pack = (type, body) => { if (!/text|json|javascript|svg|otf|ttf/.test(type)) return null; const k = crypto.createHash("md5").update(body).digest("hex"); if (!packed.has(k)) packed.set(k, zlib.brotliCompressSync(body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } })); return packed.get(k); };
// Скрипт Telegram: такого же веса (около 100 КБ, со сжатием 20), с тем же ответом, что нужен страницам.
const UA_TG = `Telegram-Android/12.4.1 (Samsung SM-A155F; Android 15; SDK 35; ${CLASS})`;
const TG_JS = `(function(){var W={initData:"user=%7B%22id%22%3A100%7D&hash=x",initDataUnsafe:{user:{id:100,first_name:"Стенд"}},platform:"android",version:"9.1",colorScheme:"dark",themeParams:{},isFullscreen:true,viewportHeight:innerHeight,viewportStableHeight:innerHeight,
isVersionAtLeast:function(){return true},BackButton:{show(){},hide(){},onClick(){},offClick(){}},MainButton:{show(){},hide(){},onClick(){},setText(){}},HapticFeedback:{impactOccurred(){},selectionChanged(){},notificationOccurred(){}},showAlert(m,f){f&&f()},showConfirm(m,f){f&&f(true)}};
["ready","expand","close","requestFullscreen","disableVerticalSwipes","enableVerticalSwipes","setHeaderColor","setBackgroundColor","setBottomBarColor","enableClosingConfirmation","disableClosingConfirmation","onEvent","offEvent","openLink","openTelegramLink"].forEach(function(n){W[n]=function(){}});
window.Telegram={WebApp:W};document.documentElement.style.setProperty("--tg-safe-area-inset-top","28px");document.documentElement.style.setProperty("--tg-content-safe-area-inset-top","46px");document.documentElement.style.setProperty("--tg-safe-area-inset-bottom","16px");})();
${Array.from({ length: 1400 }, (_, i) => `function t${crypto.createHash("md5").update(String(i)).digest("hex").slice(0, 10)}(a,b){return a+b*${i}}`).join("\n")}`;
async function google(host, url) {
  const f = path.join(cache, crypto.createHash("md5").update(host + url).digest("hex"));
  if (!fs.existsSync(f)) {
    const r = await fetch(`https://${host}${url}`, { headers: { "user-agent": "Mozilla/5.0 (Linux; Android 15; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36" } });
    if (!r.ok) throw new Error(`${host}${url}: ${r.status}`);
    fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); fs.writeFileSync(`${f}.t`, r.headers.get("content-type") ?? "");
  }
  return { body: fs.readFileSync(f), type: fs.readFileSync(`${f}.t`, "utf8") };
}
const ME = { id: 100, firstName: "Стенд", quota: { left: null, unlimited: true }, isAdmin: true, broll: true, stockSources: ["pexels"], voices: true, videoReels: true, textReels: true, quran: true, factory: true, publish: true, qr: true };
const PROJECTS = Array.from({ length: 24 }, (_, i) => ({ id: `p${i}`, kind: "quran", no: String(i + 1).padStart(3, "0"), title: `Ан-Наба ${i + 1}–${i + 5}`, createdAt: 1.7981e12 - i * 864e5, versions: 1, keepUntil: 1.8e12, sourceOk: false, last: { at: 1.7981e12 - i * 864e5, status: "done", format: "9:16", durationSec: 74 } }));
// Лента постов «Контент-завода»: тот же экран, но карточка — пост (24 поста, как отдаёт сервер).
const POST = (i) => ({ id: `s${i + 1}`, n: i + 1, surah: 78, from: i + 1, to: i + 1, title: `Ан-Наба ${i + 1}`, state: "review", text: "О чём они расспрашивают друг друга? О великой вести, о которой они спорят.", edited: false, parts: [], poster: null, picked: [], error: "", wish: "", pool: false, stale: false, caption: "", theme: null, lib: null, jobId: null });
const FEED = { cycle: { id: "stand", name: "Джуз Амма", status: "on", settings: { read: false, once: null, pick: false }, counts: { ready: 0, review: 24, voiced: 0, preparing: 0 }, hasTemplate: true }, template: { look: "chapter" }, posts: Array.from({ length: 24 }, (_, i) => POST(i)) };
const log = { bytes: 0, reqs: 0 };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const upstream = (port, req, chunks) => new Promise((ok, no) => {
  const r = http.request({ host: "localhost", port, path: req.url, method: req.method, headers: { "content-type": "application/json" } }, (res) => { const out = []; res.on("data", (c) => out.push(c)); res.on("end", () => ok({ code: res.statusCode, type: res.headers["content-type"] ?? "application/json", body: Buffer.concat(out) })); });
  r.on("error", no); r.end(Buffer.concat(chunks));
});
const front = http2.createSecureServer({ key: fs.readFileSync(keyf), cert: fs.readFileSync(crt), allowHTTP1: true }, async (req, res) => {
  const host = String(req.headers[":authority"] ?? req.headers.host).split(":")[0];
  const send = (code, type, body, cc, etag) => {
    if (etag && req.headers["if-none-match"] === etag) { res.writeHead(304, { etag, "cache-control": cc }); return res.end(); }
    const br = pack(type, body), h = { "content-type": type, "cache-control": cc, "access-control-allow-origin": "*", "timing-allow-origin": "*", ...(etag ? { etag } : {}), ...(br ? { "content-encoding": "br" } : {}) };
    log.reqs++; log.bytes += (br ?? body).length;
    res.writeHead(code, h); res.end(br ?? body);
  };
  try {
    const u = new URL(req.url, "https://x");
    if (host === "telegram.org") return send(200, "text/javascript", Buffer.from(TG_JS), "max-age=86400");
    if (host.startsWith("fonts.")) { const g = await google(host, req.url); return send(200, g.type, g.body, "public, max-age=86400"); }
    if (host === "stock.test") { const f = path.join(PHOTOS, path.basename(u.pathname)); return fs.existsSync(f) ? send(200, "image/jpeg", fs.readFileSync(f), "max-age=31536000") : send(404, "text/plain", Buffer.from("нет"), "no-store"); }
    if (u.pathname.startsWith("/api/") || u.pathname.startsWith("/stand") || u.pathname.startsWith("/photos/")) {
      const chunks = []; for await (const c of req) chunks.push(c);
      // Ответ Worker с D1: около 80 мс на сервере.
      await wait(80);
      const p = u.pathname.slice(4);
      if (p === "/me") return send(200, "application/json", Buffer.from(JSON.stringify(ME)), "no-store");
      if (p === "/projects") return send(200, "application/json", Buffer.from(JSON.stringify(PROJECTS)), "no-store");
      if (p === "/presets" || p === "/brandbooks" || p === "/music") return send(200, "application/json", Buffer.from("[]"), "no-store");
      if (p === "/factory/cycles/stand/feed") return send(200, "application/json", Buffer.from(JSON.stringify(FEED)), "no-store");
      const r = await upstream(p.startsWith("/publish") ? PUB : API, req, chunks);
      // Фото видов — с чужого сайта (сток), полное и миниатюра разными файлами, как у Pexels.
      if (PHOTOS && /look-(bgs|shots)/.test(p)) r.body = Buffer.from(String(r.body).replace(/"url":"\/photos\/[pt](\d+)\.jpg","thumb":"\/photos\/[pt]\d+\.jpg"/g, (_, n) => `"url":"https://stock.test/p${n}.jpg","thumb":"https://stock.test/t${n}.jpg"`));
      return send(r.code, r.type, r.body, "no-store");
    }
    const f = u.pathname.startsWith("/app/") ? path.join(APP, path.normalize(decodeURIComponent(u.pathname.slice(5))).replace(/^(\.\.[/\\])+/, ""), u.pathname.endsWith("/") ? "index.html" : "") : "";
    if (!f || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return send(404, "text/plain", Buffer.from("нет"), "no-store");
    const body = fs.readFileSync(f);
    const rules = fs.existsSync(path.join(APP, "../_headers")) ? headerRule(u.pathname) : null;
    send(200, TYPES[path.extname(f)] ?? "application/octet-stream", body, rules ?? "public, max-age=0, must-revalidate", `"${crypto.createHash("md5").update(body).digest("hex")}"`);
  } catch (e) { console.error(req.url, e.message); try { send(500, "text/plain", Buffer.from(String(e)), "no-store"); } catch { /* уже ответили */ } }
});
/** Cache-Control из `public/_headers`, как его читает Cloudflare: путь со звёздочкой в конце, следующей строкой заголовок. */
function headerRule(p) {
  let on = false, cc = null;
  for (const line of fs.readFileSync(path.join(APP, "../_headers"), "utf8").split("\n")) {
    if (/^\S/.test(line) && !line.startsWith("#")) on = new RegExp(`^${line.trim().replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`).test(p);
    else if (on && /cache-control:/i.test(line)) cc = line.split(/:\s*/)[1].trim();
  }
  return cc;
}
await new Promise((r) => front.listen(0, "127.0.0.1", r));
// Сеть телефона: каждый байт идёт через линию с задержкой и общей скоростью; новое соединение стоит ещё круг (SYN).
const net0 = { free: 0, on: true };
const PORT = 18443;
for (const ip of Object.values(HOSTS)) {
  net.createServer((c) => {
    const s = net.connect(front.address().port, "127.0.0.1"); s.setNoDelay(true); c.setNoDelay(true);
    const born = performance.now(), half = NET.rtt / 2;
    const pipe = (from, to, down) => {
      // Куски уходят строго по очереди: своя очередь и один будильник на направление.
      const q = []; let timer = null;
      const run = () => {
        timer = null;
        while (q.length && q[0].at <= performance.now() + 0.2) { const x = q.shift(); if (x.end) to.end(); else if (!to.destroyed) to.write(x.b); }
        if (q.length) timer = setTimeout(run, Math.max(0, q[0].at - performance.now()));
      };
      const put = (x) => { x.at = Math.max(x.at, q.at(-1)?.at ?? 0); q.push(x); if (!timer) timer = setTimeout(run, Math.max(0, x.at - performance.now())); };
      from.on("data", (b) => {
        const now = performance.now(); let at = now;
        if (net0.on) {
          at = Math.max(now, born + (down ? 0 : NET.rtt));
          if (down) { net0.free = Math.max(net0.free, now) + (b.length * 8) / (NET.mbps * 1000); at = Math.max(at, net0.free); }
          at += half;
        }
        put({ at, b });
      });
      from.on("end", () => put({ at: performance.now(), end: true }));
      from.on("error", () => to.destroy());
    };
    pipe(c, s, false); pipe(s, c, true);
  }).listen(PORT, ip);
}

// Те же страницы и сеть для другого браузера: `webkit.py` (движок iPhone) ходит сюда как через прокси.
if (process.argv.includes("--serve")) {
  const px = http.createServer((_, res) => res.destroy());
  px.on("connect", (req, c) => {
    const ip = HOSTS[req.url.split(":")[0]]; if (!ip) return c.destroy();
    const to = net.connect(PORT, ip, () => { c.write("HTTP/1.1 200 OK\r\n\r\n"); c.pipe(to); to.pipe(c); });
    c.on("error", () => to.destroy()); to.on("error", () => c.destroy());
  });
  await new Promise((r) => px.listen(18444, "127.0.0.1", r));
  console.log("готово"); await new Promise(() => {});
}

// ---------- телефон ----------
const { chromium } = createRequire(import.meta.url)("playwright");
const env = { ...process.env }; for (const k of ["HTTPS_PROXY", "HTTP_PROXY", "https_proxy", "http_proxy", "ALL_PROXY", "all_proxy"]) delete env[k];
const browser = await chromium.launch({ channel: "chromium", env, args: ["--no-proxy-server", `--ignore-certificate-errors-spki-list=${spki}`, `--host-resolver-rules=${Object.entries(HOSTS).map(([h, ip]) => `MAP ${h}:443 ${ip}:${PORT}`).join(",")}`,
  "--use-gl=angle", "--use-angle=swiftshader", "--use-vulkan=swiftshader", "--enable-features=Vulkan", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--enable-gpu-rasterization", "--disable-features=PaintHolding,HttpsUpgrades,LocalNetworkAccessChecks"] });
const phone = () => browser.newContext({ viewport: { width: VW, height: VH }, deviceScaleFactor: DPR || 1, isMobile: true, hasTouch: true, locale: "ru-RU",
  userAgent: `Mozilla/5.0 (Linux; Android 15; K) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/141.0.0.0 Mobile Safari/537.36 ${UA_TG}` });
const WATCH = () => {
  const m = window.__m = { long: [], shifts: [], cls: 0, lcp: 0, fcp: 0 };
  const po = (type, fn) => { try { new PerformanceObserver((l) => l.getEntries().forEach(fn)).observe({ type, buffered: true }); } catch { /* нет такого */ } };
  po("longtask", (e) => m.long.push([e.startTime, e.duration]));
  po("layout-shift", (e) => { if (!e.hadRecentInput) { m.cls += e.value; m.shifts.push(`  сдвиг ${Math.round(e.startTime)} мс ${e.value.toFixed(3)}: ${e.sources.map((x) => `${x.node?.id || x.node?.className || x.node?.nodeName} ${x.previousRect.y | 0}→${x.currentRect.y | 0}, высота ${x.previousRect.height | 0}→${x.currentRect.height | 0}`).join("; ")}`); } });
  po("largest-contentful-paint", (e) => { m.lcp = e.startTime; });
  po("paint", (e) => { if (e.name === "first-contentful-paint") m.fcp = e.startTime; });
};
/** Когда страница готова: то, ради чего её открыли, на месте и нажимается. */
const READY = {
  home: () => { const t = document.querySelector("#tileQuran"); return t && !t.classList.contains("soon"); },
  quran: () => { const c = document.querySelector("#deck .ph.on"); return c && c.querySelector(".txt")?.children.length > 0 && c.querySelector(".shot.on canvas")?._key && document.querySelector("#sum")?.textContent; },
  feed: () => { const c = document.querySelector("#deck .ph.on"); return c && document.querySelector("#fzLock") && c.querySelector(".txt")?.children.length > 0 && c.querySelector(".shot.on canvas")?._key; },
  factory: () => document.querySelector("main button, main .cy-card, main article, main a") && !document.querySelector("main .load, main .spinner"),
  topics: () => document.querySelector("#sTopic")?.options.length > 0 && document.querySelector("#tNote")?.textContent,
  publish: () => document.querySelectorAll("main button").length > 1,
  library: () => document.querySelectorAll("main button, main article").length > 3,
};
const URLS = { feed: "/app/quran/?cycle=stand", home: "/app/", quran: "/app/quran/", factory: "/app/factory/", topics: "/app/factory/?s=topics", publish: "/app/publish/", library: "/app/library/" };
const med = (a) => a.slice().sort((x, y) => x - y)[Math.floor(a.length / 2)];
const r0 = (x) => Math.round(x);
async function slow(page, rate = CPU) { const s = await page.context().newCDPSession(page); await s.send("Emulation.setCPUThrottlingRate", { rate }); return s; }
async function until(page, name, from) {
  await page.waitForFunction(READY[name], null, { polling: "raf", timeout: 60000 });
  return page.evaluate((f) => performance.now() - (f ?? 0), from);
}
async function numbers(page, ready) {
  await page.waitForTimeout(2500);
  // Лестница загрузки: что, когда спросили, когда пришло, мс от открытия; и длинные задачи.
  if (process.env.DBG) console.error((await page.evaluate((ready) => [...performance.getEntriesByType("resource").filter((e) => e.startTime < ready + 200).map((e) => `  ${Math.round(e.startTime)}–${Math.round(e.responseEnd)} ${e.name.replace(/^https?:\/\//, "").slice(0, 70)} ${Math.round(e.encodedBodySize / 1024)} КБ`), ...window.__m.shifts, ...window.__m.long.map(([t, d]) => `  занято ${Math.round(t)}–${Math.round(t + d)}`)], ready)).join("\n"));
  return page.evaluate((ready) => { const m = window.__m; return { fcp: m.fcp, lcp: m.lcp, cls: +m.cls.toFixed(3), ready, tbt: m.long.reduce((s, [, d]) => s + Math.max(0, d - 50), 0), longest: Math.max(0, ...m.long.map((x) => x[1])), nodes: document.querySelectorAll("*").length }; }, ready);
}
/** Открытие страницы: первый раз (пустая память телефона) и повторно (всё уже скачано), новая вкладка каждый раз, как в Telegram. */
async function load(name) {
  const cold = [], warm = [];
  for (let i = 0; i < RUNS; i++) {
    const ctx = await phone();
    for (const [n, list] of [["cold", cold], ["warm", warm]]) {
      const page = await ctx.newPage(); await page.addInitScript(WATCH); await slow(page);
      if (process.env.DBG) { page.on("console", (m) => console.error("  консоль:", m.text())); page.on("pageerror", (e) => console.error("  ошибка:", e.message)); page.on("requestfailed", (r) => console.error("  не пришло:", r.url(), r.failure()?.errorText)); }
      log.bytes = 0; log.reqs = 0;
      const prof = arg("profile", "") && await page.context().newCDPSession(page);
      if (prof) { await prof.send("Profiler.enable"); await prof.send("Profiler.setSamplingInterval", { interval: 500 }); await prof.send("Profiler.start"); }
      const film = arg("film", "") && await page.context().newCDPSession(page);
      if (film) { let t0 = 0; film.on("Page.screencastFrame", (e) => { t0 ||= e.metadata.timestamp; fs.writeFileSync(path.join(arg("film", ""), `${name}-${n}-${String(Math.round((e.metadata.timestamp - t0) * 1000)).padStart(5, "0")}.jpg`), Buffer.from(e.data, "base64")); film.send("Page.screencastFrameAck", { sessionId: e.sessionId }).catch(() => {}); }); await film.send("Page.startScreencast", { format: "jpeg", quality: 60, maxWidth: 384, maxHeight: 832 }); }
      await page.goto(`https://app.test${URLS[name]}`, { waitUntil: "commit" });
      const ready = await until(page, name);
      list.push({ ...(await numbers(page, ready)), kb: log.bytes / 1024, reqs: log.reqs });
      if (prof) fs.writeFileSync(path.join(arg("profile", ""), `${name}-${n}.cpuprofile`), JSON.stringify((await prof.send("Profiler.stop")).profile));
      if (n === "warm" && i === 0 && arg("shots", "")) await page.screenshot({ path: path.join(arg("shots", ""), `${name}.png`) });
      await page.close();
    }
    await ctx.close();
  }
  const row = (l) => Object.fromEntries(Object.keys(l[0]).map((k) => [k, k === "cls" ? med(l.map((x) => x[k])) : r0(med(l.map((x) => x[k])))]));
  return { cold: row(cold), warm: row(warm) };
}

// ---------- плавность: запись работы браузера за действие ----------
const CATS = ["toplevel", "devtools.timeline", "disabled-by-default-devtools.timeline", "cc", "viz", "benchmark", "gpu", "blink.user_timing"];
/** Разбор записи: сколько работал главный поток и на что, сколько рисовали плитки и видеочип, сколько кадров пропало. */
function digest(trace, ms) {
  const names = new Map(); for (const e of trace) if (e.name === "thread_name") names.set(`${e.pid}:${e.tid}`, e.args.name);
  const th = (e) => names.get(`${e.pid}:${e.tid}`) ?? "";
  const out = { main: 0, js: 0, style: 0, layout: 0, paint: 0, raster: 0, gpu: 0, long: 0, longest: 0, layouts: 0 };
  const mains = trace.filter((e) => e.ph === "X" && th(e) === "CrRendererMain");
  // Главный поток страницы — тот, где есть кадры; служебные страницы браузера не считаем.
  const by = new Map(); for (const e of mains) by.set(e.pid, (by.get(e.pid) ?? 0) + (e.dur ?? 0));
  const pid = [...by].sort((a, b) => b[1] - a[1])[0]?.[0];
  const sum = (n) => mains.filter((e) => e.pid === pid && e.name === n).reduce((s, e) => s + e.dur / 1000, 0);
  for (const e of mains) if (e.pid === pid && e.name === "RunTask") { const d = e.dur / 1000; out.main += d; if (d > 50) { out.long += d - 50; } out.longest = Math.max(out.longest, d); }
  out.js = ["FunctionCall", "EvaluateScript", "FireAnimationFrame", "TimerFire", "RunMicrotasks"].map(sum).reduce((a, b) => Math.max(a, b), 0);
  out.style = sum("UpdateLayoutTree"); out.layout = sum("Layout"); out.layouts = mains.filter((e) => e.pid === pid && e.name === "Layout").length;
  out.paint = sum("PrePaint") + sum("Paint") + sum("Layerize") + sum("Commit");
  for (const e of trace) if (e.ph === "X") {
    if (e.name === "RasterTask") out.raster += e.dur / 1000;
    if (th(e) === "CrGpuMain" && e.name === "RunTask" || th(e) === "VizCompositorThread" && e.name === "RunTask") out.gpu += e.dur / 1000;
  }
  return Object.fromEntries(Object.entries({ ...out, ms }).map(([k, v]) => [k, r0(v)]));
}
async function record(page, act, after = 400) {
  // Кадры глазами человека: сколько миллисекунд прошло между кадрами экрана за время действия.
  await page.evaluate(() => { const f = window.__f = []; let last = performance.now(), on = true; window.__fstop = () => { on = false; return f; }; (function t(n) { if (!on) return; f.push(n - last); last = n; requestAnimationFrame(t); })(last); });
  const prof = arg("profile", "") && await page.context().newCDPSession(page);
  if (prof) { await prof.send("Profiler.enable"); await prof.send("Profiler.setSamplingInterval", { interval: 500 }); await prof.send("Profiler.start"); }
  await browser.startTracing(page, { categories: CATS });
  const t0 = Date.now(); await act(); await page.waitForTimeout(after); const ms = Date.now() - t0;
  const f = (await page.evaluate(() => window.__fstop())).slice(1);
  const buf = await browser.stopTracing();
  if (prof) fs.writeFileSync(path.join(arg("profile", ""), `${running}.cpuprofile`), JSON.stringify((await prof.send("Profiler.stop")).profile));
  if (arg("trace", "")) fs.writeFileSync(path.join(arg("trace", ""), `t${Date.now()}.json`), buf);
  const d = digest(JSON.parse(buf).traceEvents, ms);
  const bad = f.filter((x) => x > 25);
  return { ...d, slow: bad.length, worst: r0(Math.max(...f)), hitch: r0((bad.reduce((s, x) => s + x - 16.7, 0) / ms) * 1000) };
}
const swipe = async (cdp, x, y, dx, dy, ms = 160) => {
  const n = Math.max(4, Math.round(ms / 16));
  const at = (t) => [{ x: x + dx * t, y: y + dy * t, id: 1, radiusX: 8, radiusY: 8, force: 1 }];
  await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0) });
  for (let i = 1; i <= n; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(i / n) }); await wait(ms / n); }
  await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
};
async function opened(name) {
  net0.on = false;
  const ctx = await phone(), page = await ctx.newPage(); await page.addInitScript(WATCH);
  await page.goto(`https://app.test${URLS[name]}`); await until(page, name); await page.waitForTimeout(3500);
  // Опыт: что подешевеет, если убрать эффект (`--css="#app .chips{mask-image:none}"`).
  if (arg("css", "")) await page.addStyleTag({ content: arg("css", "") });
  const cdp = await slow(page); await page.waitForTimeout(500);
  return { ctx, page, cdp, done: async () => { await ctx.close(); net0.on = true; } };
}
/** Слои страницы: сколько их и сколько видеопамяти они просят (ширина × высота × плотность² × 4 байта). */
async function layers(page) {
  const s = await page.context().newCDPSession(page); let last = [];
  s.on("LayerTree.layerTreeDidChange", (e) => { if (e.layers) last = e.layers; });
  await s.send("DOM.enable"); await s.send("LayerTree.enable"); await page.evaluate(() => { document.body.style.outline = "1px solid transparent"; }); await page.waitForTimeout(600);
  const d = last.filter((l) => l.drawsContent);
  if (process.env.DBG) for (const l of d) { const why = await s.send("LayerTree.compositingReasons", { layerId: l.layerId }).catch(() => ({})); const n = l.backendNodeId ? await s.send("DOM.describeNode", { backendNodeId: l.backendNodeId }).catch(() => null) : null; console.error(`  слой ${Math.round(l.width)}×${Math.round(l.height)} ${n ? `${n.node.localName}.${(n.node.attributes || []).join(" ").slice(0, 60)}` : ""} ${(why.compositingReasonIds || []).join(",")}`); }
  await s.detach();
  return { layers: d.length, mb: r0(d.reduce((a, l) => a + l.width * l.height * 2.8125 ** 2 * 4, 0) / 1048576) };
}
const T = {
  home: () => load("home"), quran: () => load("quran"), feed: () => load("feed"), factory: () => load("factory"), topics: () => load("topics"), publish: () => load("publish"), library: () => load("library"),
  /** Нажатие на плитку «Коран → Reels»: от касания до готового экрана Корана (страницы уже открывали). */
  async tap() {
    const first = [], again = [];
    for (let i = 0; i < RUNS; i++) {
      const ctx = await phone();
      for (const list of [first, again]) {
        const page = await ctx.newPage(); await page.addInitScript(WATCH); await slow(page);
        await page.goto(`https://app.test/app/`); await until(page, "home"); await page.waitForTimeout(3000);
        const t0 = Date.now(); await page.tap("#tileQuran", { noWaitAfter: true });
        await page.waitForURL("**/quran/**", { waitUntil: "commit" });
        await page.waitForFunction(READY.quran, null, { polling: "raf", timeout: 60000 }); list.push(Date.now() - t0);
        await page.waitForTimeout(1500); await page.close();
      }
      await ctx.close();
    }
    return { first: med(first), again: med(again) };
  },
  async homeIdle() { const p = await opened("home"); const r = { ...(await record(p.page, () => wait(4000), 0)), ...(await layers(p.page)) }; await p.done(); return r; },
  async homeScroll() { const p = await opened("home"); const r = await record(p.page, async () => { for (let i = 0; i < 3; i++) { await swipe(p.cdp, 190, 420, 60, i % 2 ? 140 : -140); await wait(250); } }); await p.done(); return r; },
  async projects() { const p = await opened("home"); await p.page.tap("#allProjects"); await wait(700); const r = await record(p.page, async () => { for (let i = 0; i < 4; i++) { await swipe(p.cdp, 190, 640, 0, -420); await wait(350); } }); await p.done(); return r; },
  async quranIdle() { const p = await opened("quran"); const r = { ...(await record(p.page, () => wait(4000), 0)), ...(await layers(p.page)) }; await p.done(); return r; },
  /** Листать карусель видов: пять свайпов подряд. */
  async swipe() { const p = await opened("quran"); const r = await record(p.page, async () => { for (let i = 0; i < 5; i++) { await swipe(p.cdp, 300, 400, -230, 6); await wait(650); } }, 700); await p.done(); return r; },
  /** Ролик играет: текст меняется, слово подсвечивается, камера едет. */
  async play() { const p = await opened("quran"); const r = await record(p.page, async () => { await p.page.tap(".cr-play"); await wait(6000); }, 0); await p.done(); return r; },
  /** Плашка «Текст» открылась и закрылась. */
  async plate() { const p = await opened("quran"); const r = await record(p.page, async () => { for (let i = 0; i < 2; i++) { await p.page.tap("#words button >> nth=0"); await wait(900); } }); await p.done(); return r; },
  /** Плашку «Фон» с миниатюрами листают вбок. */
  async bg() { const p = await opened("quran"); await p.page.tap("#words button >> nth=1"); await wait(1500); const r = await record(p.page, async () => { for (let i = 0; i < 3; i++) { await swipe(p.cdp, 320, 690, -250, 0); await wait(400); } }); await p.done(); return r; },
  /** Барабан аятов: открыть, прокрутить колесо, закрыть. */
  async drum() { const p = await opened("quran"); const r = await record(p.page, async () => { await p.page.tap("#hdr"); await wait(900); for (let i = 0; i < 3; i++) { await swipe(p.cdp, 90, 300, 0, -110); await wait(500); } }); await p.done(); return r; },
  /** Клавиатура выехала и ушла (окно меняет высоту шагами). */
  async keyboard() { const p = await opened("quran"); const r = await record(p.page, async () => { for (const h of [760, 680, 600, 540, 600, 680, 760, VH]) { await p.page.setViewportSize({ width: VW, height: h }); await wait(60); } }); await p.done(); return r; },
  /** Снимки «Reels Коран» в разных состояниях (`--only=look --shots=папка`): сверить вид до и после правки. Скорость не меряется. */
  async look() {
    const dir = arg("shots", ""); if (!dir || !only.includes("look")) return "нужен --only=look --shots=папка";
    const p = await opened("quran"), { page, cdp } = p, at = [];
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
    const snap = async (name) => { await page.waitForTimeout(600); await page.screenshot({ path: path.join(dir, `${name}.png`), scale: "css" }); at.push(`${name}: ${await page.evaluate(() => document.querySelector("#deck .ph.on")?.dataset.id)}`); };
    await snap("01-open");
    // Палец лежит на телефоне: Android подсвечивает нажатое прямоугольником, если подсветка не снята (Mi 2026-12-24: «появляются углы»).
    const at0 = [{ x: VW / 2, y: VH * 0.4 }];
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at0 }); await wait(250);
    await page.screenshot({ path: path.join(dir, "01-press.png"), scale: "css" });
    await cdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
    for (let i = 0; i < 20; i++) { await swipe(cdp, 300, 400, -230, 6); await snap(`02-swipe-${String(i + 1).padStart(2, "0")}`); }
    for (let i = 0; i < 4; i++) { await swipe(cdp, 100, 400, 230, 6); await wait(500); }
    await snap("03-back");
    await page.tap(".cr-play"); await wait(2500); await page.tap(".cr-play"); await snap("05-play");
    await page.tap("#words button >> nth=0"); await snap("06-text");
    await page.tap("#words button >> nth=1"); await snap("07-bg");
    await page.tap("#words button >> nth=1"); await wait(600);
    await page.tap("#hdr"); await wait(600); await snap("08-drum");
    await page.tap(".drum .done"); await wait(700); await snap("09-after-drum");
    for (const [i, f] of ["4:5", "1:1", "16:9"].entries()) { await page.tap(".cr-f"); await wait(400); await page.tap(`.menu button >> nth=${i + 1}`); await wait(600); await snap(`10-${f.replace(":", "x")}`); }
    await p.done(); return at.join(", ");
  },
  async feedSwipe() { const p = await opened("feed"); const r = await record(p.page, async () => { for (let i = 0; i < 5; i++) { await swipe(p.cdp, 300, 400, -230, 6); await wait(650); } }, 700); if (arg("shots", "")) await p.page.screenshot({ path: path.join(arg("shots", ""), "feed-swipe.png") }); await p.done(); return r; },
  async factoryScroll() { const p = await opened("factory"); const r = { ...(await record(p.page, async () => { for (let i = 0; i < 4; i++) { await swipe(p.cdp, 190, 640, 0, i % 2 ? 420 : -420); await wait(350); } })), ...(await layers(p.page)) }; await p.done(); return r; },
  async publishScroll() { const p = await opened("publish"); const r = { ...(await record(p.page, async () => { for (let i = 0; i < 4; i++) { await swipe(p.cdp, 190, 640, 0, i % 2 ? 420 : -420); await wait(350); } })), ...(await layers(p.page)) }; await p.done(); return r; },
};
// Наши нормы (откуда каждая — `.claude/rules/speed.md`): мс на этом стенде, процессор медленнее в 6 раз, сеть 4g.
const OPEN = (cold, warm, longest = 200) => ({ "cold.ready": cold, "cold.lcp": 2500, "cold.cls": 0.1, "warm.ready": warm, "warm.longest": longest });
const NORMS = {
  home: OPEN(1500, 1000), quran: OPEN(2500, 1500, 700), feed: OPEN(3000, 2000, 800), factory: OPEN(1500, 1000), topics: OPEN(1500, 1000), publish: OPEN(1500, 1000), library: OPEN(1500, 1000),
  tap: { first: 2000, again: 1700 }, homeIdle: { main: 500, layouts: 0, layers: 40 }, quranIdle: { main: 500, layouts: 0, layers: 40 },
  homeScroll: { longest: 50 }, projects: { longest: 50 }, factoryScroll: { longest: 50 }, publishScroll: { longest: 50 }, feedSwipe: { longest: 150, long: 350 }, bg: { longest: 50 },
  swipe: { longest: 100, long: 100 }, play: { longest: 100, long: 50 }, plate: { longest: 100 }, drum: { longest: 100 }, keyboard: { longest: 200 },
};
const over = (name, r) => Object.entries((CPU === 6 && NORMS[name]) || {}).flatMap(([k, max]) => { const v = k.split(".").reduce((o, x) => o?.[x], r); return v > max ? [`${k} ${v}, норма ${max}`] : []; });
const res = {};
let running = "";
for (const [name, fn] of Object.entries(T)) {
  if (only.length && !only.includes(name)) continue;
  running = name;
  try { res[name] = await fn(); } catch (e) { res[name] = { error: e.message.split("\n")[0] }; net0.on = true; }
  console.log(name.padEnd(14), JSON.stringify(res[name]));
  for (const x of over(name, res[name])) console.log("  выше нормы:", x);
}
if (OUT) fs.writeFileSync(OUT, JSON.stringify(res, null, 1));
await browser.close(); stop(); process.exit(0);
