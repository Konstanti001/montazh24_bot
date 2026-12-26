// «Подбор кадров по смыслу» и «Что в кадре» в плашке «Фон» (Mi 2026-12-24): переключатель у вкладки «Со стоков», свой у
// раздела и у каждого треда; готовые темы одним нажатием вместо окошка «Свой запрос»; замена отдельных кадров ряда.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mountSwap } from "../apps/worker/public/app/quran/frameswap.js";

const app = new URL("../apps/worker/public/app/", import.meta.url);
const read = (p) => readFileSync(new URL(p, app), "utf8");
const js = read("quran/quran.js"), screen = read("quran/screen.js"), css = read("quran/screen.css");
const cut = (src, a, b) => { const i = src.indexOf(a); assert.ok(i >= 0, a); return src.slice(i, src.indexOf(b, i + a.length)); };

test("переключатель стоит во вкладке «Со стоков» и больше нигде: общей галочки в «Настройки → Стоки» нет", () => {
  const stock = cut(screen, 'if (S.bgSrc === "stock") {', 'add(`<div class="pcol">');
  assert.match(stock, /if \(H\.canMean\(\)\) add\(`<div class="pr"><span>Подбор кадров по смыслу<\/span>.*role="switch"/);
  assert.equal(read("prefsheet.js").includes("Автоподбор"), false);
  assert.match(js, /const canMean = \(\) => Boolean\(S\.cfg\?\.owner && S\.cfg\.stock\);/, "пока только у владельца");
});

test("выбор уходит вместе с видом: у раздела свой, у каждого треда свой", () => {
  assert.match(cut(js, "function collectPrefs()", "\n}"), /byMeaning: S\.meaning,/);
  assert.match(cut(js, "function applyPrefs(p, fromLink)", "\n}"), /S\.meaning = typeof p\.byMeaning === "boolean" \? p\.byMeaning : undefined;/);
  // Из шаблона треда убирается только содержимое поста; переключатель и тема остаются в нём.
  const post = /const POST_KEYS = (\[[^\]]*\]);/.exec(read("quran/factory.js"));
  assert.deepEqual(JSON.parse(post[1]).filter((k) => ["byMeaning", "query", "fit"].includes(k)), []);
});

/** Правила «включён / действует» и смены выбранных кадров — те же строки, что в странице, на подставном состоянии. */
function rules(state, query = "") {
  const src = ["canMean", "meanOn", "byMeaning"].map((n) => new RegExp(`const ${n} = .*`).exec(js)[0]).join("\n") + "\n" + cut(js, "function setMeaning(on)", "\n}") + "\n}";
  const S = { cfg: { owner: true, stock: true, autoPick: true }, picked: [], pickedWas: null, meaning: undefined, themes: new Set(), ...state };
  const nop = () => {}, $ = () => ({ value: query });
  return { S, ...new Function("S", "$", "haptic", "renderFrames", "keepChoice", "summary", `${src}\nreturn { meanOn, byMeaning, setMeaning };`)(S, $, nop, nop, nop, nop) };
}

test("пока переключатель не трогали, он включён, если ничего другого не выбрано; нажатый — главный", () => {
  assert.equal(rules({}).meanOn(), true);
  assert.equal(rules({}, "Небо").meanOn(), false, "сохранённый запрос");
  assert.equal(rules({ meaning: true }, "Небо").meanOn(), true, "сохранённый запрос подбору не мешает");
  assert.equal(rules({ meaning: false }).meanOn(), false);
  assert.equal(rules({ cfg: { owner: true, stock: true, autoPick: false } }).meanOn(), false, "прежняя общая галочка была снята");
  assert.equal(rules({ meaning: true, cfg: { owner: false, stock: true, autoPick: false } }).meanOn(), false, "не владелец");
});

test("выбранные нажатием кадры сильнее подбора; включили его — они уступают, выключили — возвращаются", () => {
  const r = rules({ meaning: true, picked: [{ url: "a" }] });
  assert.deepEqual([r.meanOn(), r.byMeaning()], [true, false]);
  r.setMeaning(true);
  assert.deepEqual([r.byMeaning(), r.S.picked.length], [true, 0]);
  r.setMeaning(false);
  assert.deepEqual([r.byMeaning(), r.S.picked.map((x) => x.url)], [false, ["a"]]);
});

test("кадры по смыслу идут в порядке аятов, а как они меняются, выбирает человек (Mi 2026-12-26: «сейчас только один» режим)", () => {
  const body = cut(js, "function renderBody(tpl)", "\n}");
  assert.match(body, /shuffle: !mean && \$\("shuffle"\)\.checked/);
  assert.match(body, /fit: \$\("fit"\)\.value \|\| "ayah"/);
  for (const x of ['data-go="shots"', 'data-cyc="fit"']) { assert.ok(screen.includes(x), x); assert.doesNotMatch(screen, new RegExp(`dimmed" : ""\\}" ${x}`), x); }
});

test("«Что в кадре»: темы даёт сервер, тема выключает подбор, ищется без закрывающего экран окна", () => {
  const sheet = cut(screen, "function openTopics()", "\n  }");
  assert.match(sheet, /H\.topics\(\)/);
  assert.match(sheet, /data-topic=/);
  assert.match(sheet, /type="search"/);
  assert.match(cut(js, "function pickTopic(q)", "\n}"), /S\.meaning = false;/);
  assert.equal(cut(js, "async function loadTopic(more)", "\n}").includes("showBusy"), false);
  // Поле не меньше 16 px: иначе iPhone приближает страницу; под палец 44 px.
  const field = /#app \.tq input \{([^}]*)\}/.exec(css)[1];
  assert.ok(Number(/font-size: (\d+)px/.exec(field)[1]) >= 16 && /height: 44px/.test(field));
});

// ---------- замена отдельных кадров (Mi 2026-12-24: «поставил галочки… и потом в конце кнопочку „Обновить“») ----------
/** Узел страницы: ровно то, чем пользуется ряд. */
class El {
  constructor(tag, cls = "", html = "") { Object.assign(this, { tag, className: cls, innerHTML: html, textContent: html, dataset: {}, attrs: {}, kids: [], isConnected: true, offsetLeft: 0 }); }
  classList = { toggle: (c, on) => { const l = new Set(this.className.split(" ")); (on ?? !l.has(c)) ? l.add(c) : l.delete(c); this.className = [...l].join(" "); }, add: (c) => this.classList.toggle(c, true), contains: (c) => this.className.split(" ").includes(c) };
  append(...k) { this.kids.push(...k); }
  setAttribute(k, v) { this.attrs[k] = v; }
  querySelector(q) { for (const k of this.kids) { if (q.startsWith(".") ? k.className.split(" ").includes(q.slice(1)) : k.tag === q) return k; const x = k.querySelector(q); if (x) return x; } return null; }
}
const shot = (at, id, o = {}) => ({ at, id, url: `https://x/${id}`, type: "image", q: "горы", ...o });
/** Ряд из трёх аятов: `H` — что отвечает страница. */
function row(H = {}) {
  const w = { said: [], drawn: 0, asked: [], meaning: { sig: "1", shots: [shot("78:1", "px-1"), shot("78:2", "px-2"), shot("78:3", "pxv-3", { type: "video" })] } };
  w.swap = mountSwap({
    H: { tick() {}, refused: () => [], photos: () => [], photoItem: (m) => ({ photo: m.id, type: m.type, url: m.url, thumb: m.thumb }), ...H, swapShots: async (shots, marks) => { w.asked.push([...marks]); return H.swapShots(shots, marks, w); } },
    meaning: w.meaning, mk: (tag, cls, html) => new El(tag, cls, html), esc: (x) => x, svg: (x) => x, plural: (n, a, b, c) => (n === 1 ? a : n < 5 ? b : c),
    sheet: () => null, toast: (t) => w.said.push(t), thumbNode: (x) => new El("img", "", x.url), ready: async (list) => void w.asked.push(list.map((x) => x.id)), redraw: () => { w.drawn++; w.tiles = w.swap.tiles(); }, row: () => null,
  });
  w.tiles = w.swap.tiles(); w.tap = (data) => w.swap.click({ dataset: data });
  return w;
}

test("в ряду у каждого кадра справа галочка, слева дискета, в конце «Обновить»; меняются только отмеченные", async () => {
  const w = row({ swapShots: async (shots, marks, me) => { assert.equal(me.swap.head(), "Подбираю другие кадры…"); return { shots: shots.map((x) => (marks.has(x.at) ? shot(x.at, `${x.id}9`) : x)), changed: [...marks] }; } });
  assert.equal(w.tiles.length, 4);
  assert.deepEqual(w.tiles.slice(0, 3).map((t) => [t.querySelector(".th-ck").dataset.mark, t.querySelector(".th-own").dataset.mine, t.querySelector("em").textContent]), [["78:1", "78:1", "1 · горы"], ["78:2", "78:2", "2 · горы"], ["78:3", "78:3", "▶ 3 · горы"]]);
  assert.ok("renew" in w.tiles[3].dataset, "«Обновить» последняя");
  assert.equal(w.tiles[3].attrs["aria-disabled"], true);
  w.tap({ renew: "" }); assert.match(w.said.pop(), /Отметьте галочкой/); assert.equal(w.asked.length, 0);
  w.tap({ mark: "78:1" }); w.tap({ mark: "78:3" }); w.tap({ mark: "78:2" }); w.tap({ mark: "78:2" });
  assert.deepEqual([w.swap.head(), w.tiles[0].classList.contains("on"), w.tiles[1].classList.contains("on"), w.tiles[3].classList.contains("go")], ["Заменить: 2 кадра", true, false, true], "вторая галочка снята");
  const still = w.tiles[1];
  w.tap({ renew: "" }); await new Promise((ok) => setTimeout(ok));
  assert.deepEqual([w.asked, w.meaning.shots.map((x) => x.id), w.swap.head(), w.said], [[["78:1", "78:3"], ["px-19", "pxv-39"]], ["px-19", "px-2", "pxv-39"], "Под каждый аят свой кадр", []], "новые встают, когда их картинки скачаны");
  assert.equal(w.tiles[1], still, "плитка нетронутого кадра та же, картинка не моргает");
  assert.equal(w.tap({ topic: "" }), false, "чужое нажатие в плашке ряд не берёт");
});

test("другого кадра не нашлось или нет связи: прежний стоит, об этом сказано", async () => {
  const wait = () => new Promise((ok) => setTimeout(ok));
  const none = row({ swapShots: async (shots) => ({ shots, changed: [] }) });
  none.tap({ mark: "78:2" }); none.tap({ renew: "" }); await wait();
  assert.deepEqual([none.meaning.shots[1].id, none.swap.head()], ["px-2", "Заменить: 1 кадр"]); assert.match(none.said[0], /Другого кадра на стоках не нашлось\. Поставьте свой/);
  const off = row({ swapShots: async () => { throw new Error("Нет связи"); } });
  off.tap({ mark: "78:2" }); off.tap({ renew: "" }); await wait();
  assert.deepEqual([off.meaning.shots[1].id, off.said, off.swap.head()], ["px-2", ["Нет связи"], "Заменить: 1 кадр"], "отметка осталась: можно нажать ещё раз");
  // Пока искали, на экран поставили другие аяты: чужой ответ их кадры не трогает.
  const gone = row({ swapShots: async (shots, marks, me) => { me.meaning.sig = "2"; me.meaning.shots = [shot("2:255", "px-7")]; return { shots: [shot("78:1", "px-8")], changed: ["78:1"] }; } });
  gone.tap({ mark: "78:1" }); gone.tap({ renew: "" }); await wait();
  assert.deepEqual(gone.meaning.shots.map((x) => x.id), ["px-7"]);
});

/** Что страница помнит о кадрах под аятами: те же строки, что в quran.js, на подставном состоянии. */
function placing(state = {}, answer = () => []) {
  const S = { placed: [], placedOff: {}, refused: [], meaning: undefined, placedRev: 0, ...state }, asked = [];
  const src = cut(js, "const placedOne = ", "/** Frame pixels (of 1080)");
  const api = new Function("S", "ranges", "meaningShots", "savePrefs", "summary", `${src}\nreturn { placedHere, swapShots, placeShot, turnPlaced };`)(S, () => [{ surah: 78, from: 1, to: 3 }], async (more) => { asked.push(more); return answer(more); }, () => {}, () => {});
  return { S, asked, ...api };
}

test("«Обновить» просит кадры только под отмеченные места, забракованный больше не приходит, остальной ряд закреплён", async () => {
  const shots = [shot("78:1", "px-1"), shot("78:2", "px-2"), shot("78:3", "px-3")];
  const p = placing({ refused: ["px-0"], placed: [shot("2:255", "px-9")] }, () => [shot("78:1", "px-1"), shot("78:2", "px-22"), shot("78:3", "px-3")]);
  const r = await p.swapShots(shots, new Set(["78:2"]));
  assert.deepEqual([r.changed, r.shots.map((x) => x.id)], [["78:2"], ["px-1", "px-22", "px-3"]]);
  assert.deepEqual([p.asked[0].placed.map((x) => x.at), p.asked[0].refused, p.asked[0].turns], [["78:1", "78:3"], ["px-0", "px-2"], { "78:2": 1 }]);
  assert.deepEqual([p.S.placed.map((x) => `${x.at} ${x.id}`), p.S.refused, p.S.meaning], [["2:255 px-9", "78:1 px-1", "78:2 px-22", "78:3 px-3"], ["px-0", "px-2"], true], "кадры других аятов целы");
  assert.deepEqual(p.placedHere().map((x) => x.at), ["78:1", "78:2", "78:3"], "вместе с видом уходят кадры аятов на экране");
  await p.swapShots(r.shots, new Set(["78:2"])); assert.deepEqual(p.asked[1].turns, { "78:2": 2 }, "второй отказ подряд сервер узнаёт");
  // Ничего нового не нашлось: кадр стоит, забракованным он не стал.
  const q = placing({}, () => [shot("78:1", "px-1"), shot("78:3", "px-3")]), same = await q.swapShots(shots, new Set(["78:2"]));
  assert.deepEqual([same.changed, same.shots[1].id, q.S.refused], [[], "px-2", []]);
});

test("дискета: свой кадр встаёт под этот аят и стоит в любой форме ролика, кадры со стоков ждут своей", () => {
  const p = placing(), shots = [shot("78:1", "px-1", { ayah: 1, beat: 0 }), shot("78:2", "px-2", { ayah: 2, beat: 1 })];
  const now = p.placeShot(shots, "78:2", { photo: "p1", type: "video", url: "blob:1", thumb: "blob:2" });
  assert.deepEqual([now[1].photo, now[1].ayah, now[1].beat, now[1].at], ["p1", 2, 1, "78:2"]);
  assert.deepEqual([p.S.placed[1], p.S.refused], [{ at: "78:2", photo: "p1", type: "video" }, ["px-2"]], "ссылка на своё фото живёт час, поэтому хранится номер");
  p.turnPlaced(false); assert.deepEqual(p.S.placed.map((x) => x.at), ["78:2"], "под 16:9 кадры стоков ищутся заново");
  p.turnPlaced(true); assert.deepEqual(p.S.placed.map((x) => x.at).sort(), ["78:1", "78:2"], "вернули 9:16 — вернулись и они");
});

test("телефон меняет кадр, когда картинка нового уже скачана: пустого фона между ними нет", async () => {
  const frame = read("quran/frame.js"), pics = new Map(), w = { painted: 0 }, wait = () => new Promise((ok) => setTimeout(ok));
  const pic = (url) => { if (!pics.has(url)) { const p = { st: "load" }; p.got = new Promise((ok) => { p.come = () => { p.st = "ok"; ok(); }; }); pics.set(url, p); } return pics.get(url); };
  const { setLive, now } = new Function("pic", "TL", "cur", "H", `let live = null;\n${cut(frame, "const asShots = ", "function liveShots()")}\nreturn { setLive, now: () => live };`)(pic, { items: [{ key: "78:1" }, { key: "78:2" }] }, { i: 1 }, { repaintBg: () => { w.painted++; } });
  const list = (n) => ({ byAyah: true, list: [1, 2, 3].map((a) => ({ url: `${n}${a}`, thumb: `t${n}${a}`, type: "image", ayah: `78:${a}` })) });
  setLive(list("a")); await wait(); assert.deepEqual([now(), [...pics.keys()].sort()], [null, ["ta1", "ta2"]], "ждёт только кадр на экране и первый, у соседних карточек он");
  pics.get("ta1").come(); pics.get("ta2").come(); await wait(); assert.equal(now().list[1].url, "a2");
  // Пока грузились одни, поставили другие, а потом выключили подбор: запоздавшие не встают.
  setLive(list("b")); setLive(null); assert.equal(now(), null); pics.get("tb1").come(); pics.get("tb2").come(); await wait(); assert.equal(now(), null);
  // Картинки уже есть — кадр меняется сразу; видео без обложки телефон не показывает.
  setLive(list("b")); assert.equal(now().list[0].url, "b1");
  setLive({ byAyah: true, list: [{ url: "v.mp4", thumb: null, type: "video", ayah: "78:1" }, ...list("a").list.slice(1)] }); assert.deepEqual(now().list.map((x) => x.url), ["a2", "a3"]);
  // Под другие аяты кадры ещё ищутся: на телефоне остаются прежние, а не фото вида.
  assert.match(screen, /if \(by \? meaning\.sig !== H\.meaningSig\(\) \|\| meaning\.st === "load" : q && \["", "load"\]\.includes\(H\.topicState\(\)\.st\)\) return;/);
});

test("вместе с видом треда уходят кадры под аятами экрана; без правок и во второй раз не уходит ничего", async () => {
  const fz = read("quran/factory.js"), sent = [], src = cut(fz, "function saveTemplate(", "\n  }") + "\n  }";
  const page = { renderBody: () => ({ visuals: 1 }), placedHere: () => [{ at: "78:1", id: "px-1" }], pickedWas: () => [{ photo: "old" }] };
  const save = new Function("tpl", "topics", "id", "page", "api", "savedTpl", "doneTpl", `const POST_KEYS = ${/const POST_KEYS = (\[[^\]]*\]);/.exec(fz)[1]};\n${src}\nreturn saveTemplate;`)(true, true, "c1", page, async (path, o) => { sent.push({ path, keep: o.keepalive, ...JSON.parse(o.body) }); }, "", "");
  const all = { rows: [{ surah: 78, from: 1, to: 5 }], placed: [{ at: "2:1" }], refused: ["px-2"], byMeaning: true, picked: [], look: "std" };
  await save(all, false);
  assert.deepEqual([sent[0].prefs, sent[0].rows, sent[0].placed, sent[0].refused, sent[0].meaning, sent[0].frames, sent[0].approved], [{ byMeaning: true, look: "std" }, all.rows, [{ at: "78:1", id: "px-1" }], ["px-2"], true, [{ photo: "old" }], false]);
  await save(all, false); await save(all, true); assert.equal(sent.length, 1, "вышли, ничего не меняя");
  await save({ ...all, picked: [{ photo: "p1" }] }, false); assert.deepEqual([sent[1].meaning, sent[1].frames], [false, [{ photo: "p1" }]], "выбранные кадры сильнее подбора");
});

test("плитки крупнее, под палец: дискета 44 px, галочка — вся плитка, значки не меньше 24 px, слова 12 px", () => {
  const rule = (q) => new RegExp(`#app ${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`).exec(css)[1], px = (q, k) => Number(new RegExp(`(?:^|[ ;])${k}: (\\d+)px`).exec(rule(q))[1]);
  // Было 104 × 58,5 px (Mi 2026-12-24: «немножко побольше сделай, чтобы не ютиться здесь»); на низком экране не меньше 120 × 68.
  assert.match(rule(".th"), /height: clamp\(120px, calc\(41dvh - 140px\), 156px\); .*width: clamp\(68px, calc\(23\.06dvh - 79px\), 88px\)/);
  assert.deepEqual([px(".th-own", "width"), px(".th-own", "height"), px(".th-own i", "width"), px(".th-ck i", "width")], [44, 44, 28, 24]);
  assert.match(rule(".th-ck"), /inset: 0; width: 100%/);
  assert.match(rule(".th em"), /font: 500 12px/);
});
