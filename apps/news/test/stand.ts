/**
 * Стенд страницы проверки: настоящий код воркера, база в памяти, вместо сайта с ботом и нейросети заглушки.
 * Запуск: node test/stand.ts, потом http://localhost:8790/ (подпись Telegram подставляется сама).
 */
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import worker from "../src/index.ts";
import { makeD1 } from "./d1.ts";
import { fakeSite } from "./site.ts";
import { getPost } from "../src/db.ts";
import { postSvg } from "../src/card.ts";
import { renderPng } from "../src/render.ts";
import { diskFiles } from "./files.ts";

const { d1, raw } = makeD1();
const env = { DB: d1, SITE: fakeSite().SITE, PUBLIC_URL: "http://localhost:8790" } as never;

const files = diskFiles();
const TYPES: Record<string, string> = { html: "text/html", js: "text/javascript", css: "text/css" };
createServer(async (req, res) => {
  const path = new URL(req.url!, "http://x").pathname;
  if (path === "/warn") { raw.exec("UPDATE posts SET warning = 'нет в источнике: «база и вход будут общими»' WHERE id = 3"); res.end("ok"); return; }
  // Файлы картинки в воркере приезжают со сборкой, здесь читаем их с диска.
  if (path.startsWith("/card/")) { res.writeHead(200, { "content-type": "image/png" }).end(await renderPng(postSvg((await getPost(env, parseInt(path.slice(6))))!), files)); return; }
  if (path.startsWith("/api/")) {
    const body = await new Promise<string>((ok) => { let s = ""; req.on("data", (c) => (s += c)).on("end", () => ok(s)); });
    const r = await worker.fetch!(new Request(`http://localhost:8790${req.url}`, { method: req.method, headers: { "X-Init-Data": String(req.headers["x-init-data"] ?? "") }, body: body || undefined }) as never, env, {} as never);
    res.writeHead(r.status, { "content-type": "application/json" }).end(await r.text());
    return;
  }
  const file = path === "/" ? "index.html" : path.slice(1);
  if (!/^[a-z]+\.(html|js|css)$/.test(file)) { res.writeHead(404).end(); return; }
  let text = readFileSync(new URL(`../public/${file}`, import.meta.url), "utf8");
  if (file === "index.html") text = text.replace(/<script src="https:\/\/telegram[^>]*><\/script>/, `<script>window.Telegram={WebApp:{initData:"77",ready(){},expand(){},isVersionAtLeast(){return true},showConfirm(t,f){f(true)},openTelegramLink(){}}}</script>`);
  res.writeHead(200, { "content-type": TYPES[file.split(".").pop()!]! }).end(text);
}).listen(8790, () => console.log("http://localhost:8790/"));
