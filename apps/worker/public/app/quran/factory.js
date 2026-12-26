// «Контент-завод» на экране «Reels Коран» (Mi 2026-12-19). Страница остаётся той же: одобренные карточки-телефоны,
// полоска времени, плашки. Здесь только то, что добавляет цикл:
//   ?cycle=<id>&tpl=1 — шаблон цикла: обычная лента видов, кнопка внизу «Одобрить вид» (в тестовом режиме «Сохранить настройки»);
//   ?cycle=<id>       — лента постов: каждая карточка — пост цикла со своими аятами и текстом, вид у всех из шаблона.
// В ленте замочек закрыт: видны свайпы и кнопки «Текст», «Озвучить», «Смонтировать»; настройки шаблона прячутся, текст
// в кадре не двигается. Открытый замочек возвращает капсулы и плашки: правки меняют шаблон, то есть все посты сразу.
// Модуль отдельный (Mi: «чтобы легко было переписать именно эту ветку»): со страницей он говорит через `page`
// (quran.js, factoryPage) и крючки экрана H.posts / H.postLook / H.postSample / H.postShot / H.pickPost / H.locked /
// H.tailLines / H.makeLabel / H.sumLead.

/** Пропуск владельца для входа без Telegram (общий для всего приложения, ../webpass.js). */
export { webPass } from "../webpass.js";
import { MIC, sayFree, STOP } from "./say.js?v=20261223prep";

/** То, что принадлежит одному посту; остальной выбор страницы — шаблон цикла (как POST_PREF_KEYS в shared/factory.ts). */
const POST_KEYS = ["rows", "tafsirText", "tafsirFor", "picked", "placed", "refused"];
const CARD = "post:";
const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const UNLOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 7.6-1.7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

/**
 * Тафсир строками, как он пойдёт в ролике (`tafsirLines` в shared/quran.ts): строка — предложение или до 12 слов,
 * длинное предложение рвётся на запятой после 8 слов. Время строки — по числу знаков.
 */
export function tailLines(text, sec) {
  const lines = [];
  let cur = [];
  for (const w of String(text || "").split(/\s+/).filter(Boolean)) {
    cur.push(w);
    const end = /[.!?…؟»"]$/.test(w) && /[.!?…؟]/.test(w);
    if (end || cur.length >= 12 || (cur.length >= 8 && /[,;:،؛—]$/.test(w))) { lines.push(cur.join(" ")); cur = []; }
  }
  if (cur.length) lines.push(cur.join(" "));
  const total = lines.reduce((n, l) => n + l.length + 2, 0) || 1;
  let at = 0;
  return { sec, lines: lines.map((t) => { const t0 = (at / total) * sec; at += t.length + 2; return { t0, text: t }; }) };
}
/** Кадры поста: по одному на аят, из подборки вида; у соседних постов они разные (сдвиг по номеру поста). */
export function postShots(shots, n, count) {
  if (!shots.length) return [];
  const k = Math.max(1, Math.min(count, shots.length, 12)), from = ((n - 1) * k) % shots.length;
  return Array.from({ length: k }, (_, i) => shots[(from + i) % shots.length]);
}
/** Те же ли это кадры и в том же ли порядке (ссылки на свои фото меняются каждый час, поэтому свои — по номеру). */
const keysOf = (list) => (list || []).map((x) => (x.photo ? `p:${x.photo}` : x.url)).join("|");
const fmtSec = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

export async function openFactory({ id, tpl, post, page, prefs }) {
  const { $, api, esc } = page;
  const put = (path, body, method = "PUT") => api(path, { method, body: JSON.stringify(body) });
  const home = () => page.goPage(`/app/factory/?cycle=${encodeURIComponent(id)}`);
  page.setPageBack(home);
  const data = tpl ? { cycle: await api(`/factory/cycles/${id}`), template: null, posts: [] } : await api(`/factory/cycles/${id}/feed${post ? `?post=${encodeURIComponent(post)}` : ""}`);
  if (tpl) { const f = await api(`/factory/cycles/${id}/feed`); data.template = f.template; data.look = f.look; data.frames = f.frames; }
  // В ленту без одобренного вида не попасть: сначала шаблон.
  if (!tpl && !data.template) { page.goPage(`/app/quran/?cycle=${encodeURIComponent(id)}&tpl=1`); await new Promise(() => {}); }

  const cycle = data.cycle;
  // «Разовый ролик» (Mi 2026-12-20): один пост на аяты, разъяснение отвечает на вопрос владельца.
  const once = cycle.settings?.once || null;
  // «Из библиотеки» (Mi 2026-12-22): посты — кусочки «Библиотеки тафсиров», которые владелец отправил кнопкой «В ролик».
  const pick = !!cycle.settings?.pick;
  // Пришли с карточки библиотеки — «назад» ведёт к ней же (её вопрос хранит адрес).
  if (pick && !tpl && post) page.setPageBack(() => page.goPage("/app/library/?from=factory&keep=1"));
  // «Чтение по руку» (Mi 2026-12-20): пост — только чтение руку; текст есть лишь у совсем короткого ролика (≈30 с смысла).
  const read = !once && !!cycle.settings?.read;
  const plain = (p) => read && !!p && !p.text;
  // «Коран по темам» (Mi 2026-12-24): пост — одна короткая тема, её название стоит в кадре.
  const topics = read && cycle.settings?.cut === "topics";
  let posts = data.posts, cur = null, locked = true, shots = [], savedTpl = "", doneTpl = "", pollT = 0;
  /** С какого поста открыть ленту: названный в адресе (только что отправленный из библиотеки), иначе первый. */
  const first = posts.find((p) => p.id === post) || posts[0] || null;
  const cardOf = (p) => `${CARD}${p.id}`;
  const postOf = (card) => posts.find((p) => cardOf(p) === card) || null;
  const rowsOf = (p) => [{ surah: p.surah, from: p.from, to: p.to }];
  /** Пост из библиотеки, чей текст стоит как в книге: правка руками или «Собрать заново» — это уже другой текст. */
  const asBook = (p) => !!p.lib && !!p.parts[0] && p.text.trim() === p.parts[0].text.trim();
  const stateWord = (p) => ({ preparing: "готовится", failed: "не получилось", voiced: "озвучен" })[p.state] || "";
  // Подпись под телефоном короткая (сура и аяты уже стоят в строке наверху): на экране 320 px соседние подписи не сходятся.
  const titleOf = (p) => `${once && !pick ? "Ролик" : `Пост ${p.n}`}${stateWord(p) ? ` · ${stateWord(p)}` : ""}`;
  // Свои кадры — те, что владелец выбрал сам: для этого поста, а если для него не выбирал — черёд поста в подборке треда
  // («Фон» на странице вида, Mi 2026-12-24; черёд считает сервер). Без них ролик берёт кадры по смыслу каждого аята
  // (`visuals.meaning`, движок подбирает их заранее). Раньше лента сама ставила кадры по теме вида, и подбор по смыслу
  // на постах завода не срабатывал никогда (Mi 2026-12-20: «если один раз подбор был, то второй раз он не делается»).
  const ownPicked = (p) => p.picked || p.frames || [];
  // Кадр соседней карточки в ленте: свой кадр поста, иначе кадр вида шаблона, сдвинутый по номеру поста.
  const pickedOf = (p) => { const own = ownPicked(p); return own.length ? own : postShots(shots, p.n, p.to - p.from + 1); };

  // ---------- шаблон: вид для всех постов ----------
  /**
   * Вид сохраняется по ходу выбора, а новый тред запускает только «Одобрить и запустить» (`approved`): иначе первый
   * ролик собрался бы с видом, который ещё выбирают, или после «назад» без одобрения.
   */
  function saveTemplate(all, leaving, approved = false) {
    const t = { ...all };
    for (const k of POST_KEYS) delete t[k];
    // Вместе с видом уходит тело запроса сборки: им тред с «Автомонтажом» собирает ролики сам (Mi 2026-12-23).
    // Кадры, выбранные на странице вида, — подборка всего треда (включён «Подбор кадров по смыслу» — она ждёт, пока его
    // выключат); в ленте под замочком выбирают кадры одного поста. Кадры, поставленные под аяты, идут вместе с аятами,
    // которые сейчас на экране: у остальных тем треда они свои (Mi 2026-12-24).
    const own = all.picked || [], meaning = tpl && own.length ? false : all.byMeaning;
    const body = JSON.stringify({ prefs: t, render: page.renderBody?.(), rows: all.rows, placed: page.placedHere(), refused: all.refused || [], meaning,
      ...(tpl ? { frames: own.length || !topics ? own : page.pickedWas() } : {}), ...(approved ? {} : { approved: false }) });
    // Уходят со страницы, а прошлое сохранение ещё в пути: оно оборвётся вместе со страницей, поэтому идёт ещё раз.
    if (body === (leaving ? doneTpl : savedTpl)) return Promise.resolve();
    savedTpl = body;
    return api(`/factory/cycles/${id}/template`, { method: "PUT", body, keepalive: leaving }).then((r) => { doneTpl = body; return r; }, (e) => { savedTpl = ""; throw e; });
  }

  // ---------- лента ----------
  let dock = null, voicing = false, player = null;
  function setPost(p) {
    cur = p;
    stopVoice();
    const picked = ownPicked(p);
    page.setPost({ rows: rowsOf(p), text: p.text, picked, name: once && !pick ? cycle.name : `${cycle.name} №${p.n}`, tafsir: !plain(p) });
  }
  function paintDock() {
    paintEmpty();
    if (!dock) return;
    const app = $("app");
    app.classList.toggle("fz-locked", locked);
    $("fzLock").innerHTML = locked ? LOCK : UNLOCK;
    $("fzLock").setAttribute("aria-label", locked ? "Замочек закрыт. Открыть настройки шаблона" : "Замочек открыт. Закрыть настройки");
    $("fzLock").setAttribute("aria-pressed", String(!locked));
    const p = cur, st = p ? p.state : "";
    const note = !p ? "" : st === "preparing" ? (read ? "Готовлю пост. Обычно это минута-две" : "ИИ собирает текст из книг. Обычно это несколько минут") : st === "failed" ? p.error || "Пост не получился" : "";
    dock.querySelector(".fz-note").textContent = note;
    dock.querySelector(".fz-note").classList.toggle("hidden", !note || !locked);
    const ready = !!p && (st === "review" || st === "voiced");
    const [bText, bVoice, bMake] = dock.querySelectorAll(".fz-row.lk button");
    bText.disabled = !p;
    // Чистое чтение: озвучивать нечего, «Смонтировать» доступна сразу.
    const bare = plain(p);
    bVoice.hidden = bare;
    dock.querySelector(".fz-vline").hidden = bare;
    bVoice.disabled = !ready || voicing;
    bVoice.textContent = voicing ? "Озвучиваю…" : player ? "Стоп" : st === "voiced" ? "Послушать" : "Озвучить";
    bMake.disabled = (bare ? !ready : st !== "voiced") || page.building();
    bMake.querySelector("span").textContent = page.building() ? "Собираю…" : "Смонтировать";
    // Подписи под карточками: номер поста, аяты и что с ним сейчас.
    for (const pin of document.querySelectorAll("#deck .ph")) { const x = postOf(pin.dataset.id), n = pin.querySelector(".pk-pn"); if (x && n && n.textContent !== titleOf(x)) n.textContent = titleOf(x); }
    page.screen()?.sumPaint();
  }
  /**
   * В ленте пусто (Mi 2026-12-26: «Открывается Аль-Фатиха. И чё это вообще?»): вместо чужих аятов, которые страница ставит,
   * когда ей ничего не выбрали, — почему пусто и куда идти. Экран под словами остаётся на своём месте: пост подошёл — он готов.
   */
  const whyEmpty = () => (pick ? "Откройте «Библиотеку тафсиров» и нажмите «В ролик» у нужного места."
    : once ? (cycle.counts.ready ? "Ролик смонтирован и придёт в чат бота." : "Ролик готовится. Он появится здесь через несколько минут.")
      : cycle.auto ? "Этот тред собирает ролики сам. Смотрите их на его странице, в шаге «Автомонтаж»."
        : cycle.status === "done" ? "Аяты треда закончились, все посты проверены." : cycle.counts.preparing || cycle.status === "active" ? "Посты готовятся. Первый появится через несколько минут." : "Тред на паузе: новые посты не готовятся.");
  function paintEmpty() {
    const app = $("app"), none = !tpl && !cur;
    app.classList.toggle("fz-empty", none);
    let box = $("fzNone");
    if (!none) return void box?.remove();
    if (!box) {
      box = document.createElement("div"); box.id = "fzNone"; box.className = "fz-none"; box.setAttribute("role", "status");
      box.innerHTML = `<b></b><p></p><button type="button" class="make"><span></span></button>`;
      app.append(box);
    }
    box.querySelector("b").textContent = pick || cycle.auto ? "Здесь пусто" : "Постов пока нет";
    box.querySelector("p").textContent = whyEmpty();
    // У треда с «Автомонтажом» кнопка ведёт сразу к раскрытому списку его роликов.
    const reels = cycle.auto && cycle.counts.ready + cycle.counts.out > 0;
    box.querySelector("button span").textContent = reels ? "Показать ролики" : pick ? "Назад" : once ? "К ролику" : "К треду";
    box.querySelector("button").onclick = () => (reels ? page.goPage(`/app/factory/?cycle=${encodeURIComponent(id)}&reels=1`) : home());
  }
  function buildDock() {
    const app = $("app");
    app.classList.add("fz");
    const lock = document.createElement("button");
    lock.type = "button"; lock.id = "fzLock"; lock.className = "gbtn";
    $("menuBtn").after(lock);
    lock.onclick = () => { if (!locked) page.saveNow?.(); locked = !locked; if (locked) page.screen()?.closePlate(); paintDock(); page.screen()?.layout(); };
    dock = document.createElement("div");
    dock.className = "fz-dock";
    dock.innerHTML = `<div class="fz-note hidden" role="status"></div>`
      + `<div class="fz-row lk"><button type="button" class="gl" data-a="text">Текст</button><button type="button" class="gl" data-a="voice">Озвучить</button><button type="button" class="make" data-a="make"><i></i><span>Смонтировать</span></button></div>`
      + `<button type="button" class="fz-vline" data-a="vset"><span>Голос диктора: <b>…</b></span><i class="chev" aria-hidden="true"></i></button>`
      + `<div class="fz-row un"><button type="button" class="gl" data-a="look">Сменить вид</button><button type="button" class="make" data-a="lock"><span>Готово</span></button></div>`;
    $("dock").querySelector(".go").after(dock);
    dock.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b || b.disabled) return;
      const a = b.dataset.a;
      if (a === "text") openText();
      else if (a === "voice") voice();
      else if (a === "vset") voiceSettings();
      else if (a === "make") make();
      else if (a === "lock") lock.click();
      else if (a === "look") saveTemplate(page.prefs(), false).catch(() => {}).then(() => page.goPage(`/app/quran/?cycle=${encodeURIComponent(id)}&tpl=1`));
    });
  }
  /** Карточки поменялись (пост ушёл, пришёл новый): лента собирается заново, в центре — пост `p`. */
  function show(p) {
    if (p) setPost(p); else cur = null;
    page.screen()?.sync(p ? cardOf(p) : `${CARD}none`);
    page.screen()?.frames();
    paintDock();
  }
  function drop(p) {
    const i = posts.indexOf(p);
    posts = posts.filter((x) => x !== p);
    show(posts[Math.min(i, posts.length - 1)] || null);
  }
  async function refresh() {
    let fresh;
    try { fresh = await api(`/factory/cycles/${id}/feed${cur ? `?post=${encodeURIComponent(cur.id)}` : ""}`); } catch { return; }
    Object.assign(cycle, fresh.cycle);
    const sig = (list) => list.map((p) => `${p.id}|${p.state}`).join(",");
    if (sig(fresh.posts) === sig(posts)) return;
    const was = cur;
    posts = fresh.posts;
    const same = was ? posts.find((p) => p.id === was.id) : null;
    // Открытый пост не поменялся (подошёл другой): он остаётся как есть, на том же месте полоски.
    if (same && same.state === was.state && same.text === was.text) { cur = same; page.screen()?.sync(cardOf(same)); paintDock(); }
    else show(same || posts[0] || null);
  }
  function watch() {
    clearInterval(pollT);
    pollT = setInterval(() => {
      if (document.hidden || document.querySelector(".os-sheet")) return;
      if (!posts.length || posts.some((p) => p.state === "preparing")) refresh();
    }, 20000);
  }

  // ---------- «Текст»: пост в три шага шторкой снизу ----------
  // Mi 2026-12-20: «Пост» — готовый текст, как он пойдёт в ролике; «Блокнот» — кусочки тафсиров, из которых он написан
  // (по ним же QR-код с источниками): их можно переписать, убрать, добавить из набора или свою мысль, потом «Создать
  // текст»; «Набор» — всё, что ИИ прочитал и перевёл к этим аятам.
  const CHANGE = { keep: "Подтема из нашей разметки, без изменений.", rename: "ИИ дал нашей подтеме более ясное название.", split: "ИИ разделил нашу подтему на части.", join: "ИИ объединил наши подтемы.", new: "Новая тема: в нашей разметке такой нет." };
  // Арабские слова внутри русской строки — отдельным островком, иначе строка переворачивается.
  const bidi = (t) => esc(t).replace(/[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]+(?:\s+[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]+)*/g, (m) => `<bdi dir="rtl" lang="ar">${m}</bdi>`);
  const ayahNo = (k) => String(k || "").split(":")[1] || "";
  /** Посты, чей текст ИИ пишет прямо сейчас: шторку могли закрыть и открыть снова, вторая ждёт того же ответа. */
  const jobs = new Map();
  function openText(tab = "post") {
    const p = cur; if (!p) return;
    page.screen().pause();
    // Место текста меняется кнопками длины: считаем его заново при каждом показе.
    const maxOf = () => p.maxChars || (once ? (once.talk || 120) * 14 : cycle.settings.maxChars);
    const ok = p.state === "review" || p.state === "voiced", canNb = ok || p.state === "failed";
    const st = { tab, pool: null, poolErr: "", openAr: new Set(), writing: false, nbT: 0, found: null, finding: false, to: null, dirty: false, nbDirty: false, saving: Promise.resolve(true), say: null };
    const sh = page.screen().sheet("Текст поста", `№${p.n} · ${p.title}`, `<div class="sg wide fz-seg" role="tablist"></div><div class="fz-pane"></div>`, true);
    const seg = sh.body.querySelector(".fz-seg"), pane = sh.body.querySelector(".fz-pane");
    let t = 0;
    const paintSeg = () => {
      const nb = p.parts.length, pl = st.pool ? st.pool.length : 0;
      seg.innerHTML = [["post", "Пост"], ["nb", `Блокнот${nb ? ` · ${nb}` : ""}`], ["pool", `Набор${pl ? ` · ${pl}` : ""}`]]
        .map(([id, title]) => `<button type="button" role="tab" data-tab="${id}" aria-selected="${st.tab === id}"${st.tab === id ? ' class="on"' : ""}>${esc(title)}</button>`).join("");
    };
    const loadPool = () => {
      if (st.pool || st.poolLoading) return;
      st.poolLoading = true;
      api(`/factory/posts/${p.id}/pool`).then((r) => { st.pool = r.items || []; st.kept = r.kept; }).catch((e) => { st.poolErr = e.message; })
        .finally(() => { st.poolLoading = false; paintSeg(); if (st.tab !== "post") paint(); });
    };
    /** Правки уходят на сервер по одной, в том порядке, как их сделали. Промис отвечает, сохранилось ли. */
    const send = (path, body, done) => (st.saving = st.saving.then(() => put(path, body())).then((r) => { done(r); return true; }, (e) => { page.toast(e.message); return false; }));
    /** Всё, что ещё не ушло (текст и блокнот), сохраняется сейчас: перед сменой длины и перед «Создать текст». */
    const flush = async () => {
      clearTimeout(t); clearTimeout(st.nbT);
      st.saveText?.();
      if (st.nbDirty) saveNb(true);
      await st.saving;
      return !st.dirty && !st.nbDirty;
    };
    /** Ответ ИИ ложится в пост, даже если ленту за это время обновили, а в кадр — только если пост всё ещё открыт. */
    const take = (r) => {
      const live = posts.find((x) => x.id === p.id);
      Object.assign(p, r); if (live && live !== p) Object.assign(live, r);
      if (cur && cur.id === p.id) { stopVoice(); if (read) { setPost(cur); page.screen().refreshTL(true); } else { page.setText(p.text); page.screen().refreshTL(false); } }
      paintDock();
    };
    /** Пока ИИ пишет, правки закрыты: иначе они попали бы уже в новый текст. */
    const wait = (to, work) => {
      st.writing = true; st.to = to; stopSay(); paint();
      const job = { to, done: work.catch((e) => page.toast(e.message || "Не получилось")).then(() => { if (jobs.get(p.id) === job) jobs.delete(p.id); st.writing = false; st.to = null; if (sh.root.isConnected) paint(); }) };
      jobs.set(p.id, job);
      return job.done;
    };

    // ----- Пробное чтение -----
    // Mi 2026-12-22: диктор платный и читает только по «Озвучить»; микрофончик у текста читает его бесплатным голосом.
    const paintSay = () => { const b = pane.querySelector("[data-a=say]"); if (b) { b.classList.toggle("on", !!st.say); b.innerHTML = `${st.say ? STOP : MIC}<span>${st.say ? "Стоп" : "Прослушать"}</span>`; } };
    function stopSay() { const s = st.say; st.say = null; s?.stop(); paintSay(); }
    function say() {
      if (st.say) { stopSay(); return; }
      const text = pane.querySelector("textarea.fz-text")?.value.trim(); if (!text) return;
      stopVoice();
      const end = () => { st.say = null; paintSay(); };
      const onFail = async () => {
        // Своего русского голоса у устройства нет: читает бесплатный голос из «Настройки → Голос», если он подключён.
        const mine = st.say = { stop: () => { mine.off = true; mine.run?.stop(); } };
        paintSay();
        try { const r = await page.freeVoice(text); if (!mine.off) mine.run = playParts(r.parts || [], r.rate, end); }
        catch (e) { if (!mine.off) { end(); page.toast(e.message); } }
      };
      st.say = sayFree(text, { onEnd: end, onFail });
      paintSay();
    }
    const away = () => { if (document.hidden) stopSay(); };
    document.addEventListener("visibilitychange", away);
    sh.onClose = () => { stopSay(); document.removeEventListener("visibilitychange", away); };
    const arOf = (pid) => st.pool?.find((x) => x.id === pid)?.ar || "";

    // ----- Пост -----
    // Предложение ИИ по подтемам (Mi 2026-12-20): «одобрить, отклонить или одобрить со своей подправкой».
    const themeAsk = () => {
      const t = p.theme;
      if (!t || !t.change || t.change === "keep") return "";
      if (t.verdict === "approved") return `<span class="fz-ok">✓ Одобрено, тема вписана в наши подтемы</span>`;
      if (t.verdict === "declined") return `<span>Предложение отклонено, наши подтемы не менялись</span>`;
      return `<input type="text" class="fz-tname" maxlength="80" value="${esc(t.title)}" aria-label="Название темы, можно поправить" />`
        + `<span class="fz-tbtn"><button type="button" class="gl" data-a="tdecline">Отклонить</button><button type="button" class="gl on" data-a="tapprove">Одобрить</button></span>`;
    };
    const lenNow = () => (p.recite == null ? 0 : Math.max(1, Math.min(3, Math.round((p.recite + p.text.length / 14) / 60))));
    // Разовый ролик меряет разъяснение (речь диктора): ближайшая из 30 с … 3 мин к длине текста.
    const TALKS = [[30, "0:30"], [60, "1:00"], [90, "1:30"], [120, "2:00"], [180, "3:00"]];
    // Выбранная длина — по месту текста (maxChars), а не по длине написанного: ИИ может уложиться короче.
    const talkNow = () => { const sec = maxOf() / 14; return TALKS.reduce((a, [v]) => (Math.abs(v - sec) < Math.abs(a - sec) ? v : a), TALKS[0][0]); };
    // Длины — вкладки (Mi 2026-12-22): открытую помнит сервер, у готовых точка, они открываются с последними правками.
    // 0 — «Авто» (Mi 2026-12-22: «не нужно сжимать автоматически всё по 30 секунд»): ИИ берёт столько, сколько нужно теме.
    const AUTO = 0;
    const sizeNow = () => p.size ?? (once ? (once.talk === AUTO ? AUTO : talkNow()) : read ? lenNow() : AUTO);
    const sizeReady = (v) => v === sizeNow() || (p.sizes || []).includes(v);
    const lenBtn = ([v, title]) => {
      const to = st.to?.size ?? null, on = (to ?? sizeNow()) === v;
      return `<button type="button" data-len="${v}" class="${on ? "on" : ""}${sizeReady(v) ? " rd" : ""}" aria-pressed="${on}" aria-label="${title}${sizeReady(v) ? ", готово" : ""}"${st.writing ? " disabled" : ""}>${to === v ? st.to.label : title}</button>`;
    };
    const lenNote = `<div class="os-note">«Авто»: ИИ берёт столько, сколько нужно, чтобы раскрыть смысл. У каждой длины свой текст и блокнот, с точкой — уже готовые: откроются сразу, с вашими последними правками.</div>`;
    // «Найти в тафсирах» (Mi 2026-12-20: «прям там же, в модерационном окошке, должно быть поле… найди тафсир, что значит
    // алиф лям мим»): до 10 мест из книг треда, они встают наверх «Набора», нужные — «＋ В блокнот», потом «Создать текст».
    const findBox = () => (canNb ? `<div class="os-sec">Найти в тафсирах</div><div class="os-grp"><label class="li"><input type="text" class="fz-find" dir="auto" maxlength="300" placeholder="Например: что значит الٓمٓ" aria-label="Что найти в тафсирах к этим аятам" value="${esc(st.found ? st.found.q : "")}"${st.finding ? " disabled" : ""} /></label></div>`
      + `<button type="button" class="gl fz-findb" data-a="find"${st.finding ? " disabled" : ""}>${st.finding ? "Ищу в книгах… до минуты" : "Найти"}</button>` : "");
    // «Текст для диктора»: пока его не готовили — золотая кнопка (Mi 2026-12-23), потом строка с состоянием.
    const saidRow = () => {
      const prep = page.prepLabel(p.text);
      return prep ? `<button type="button" class="say-prep" data-a="said" data-start="1"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 4l1.7 4.6a3 3 0 0 0 1.7 1.7L19 12l-4.6 1.7a3 3 0 0 0-1.7 1.7L11 20l-1.7-4.6a3 3 0 0 0-1.7-1.7L3 12l4.6-1.7a3 3 0 0 0 1.7-1.7zM19 3v4M17 5h4"/></svg><span>${esc(prep)}</span></button>`
        : `<div class="os-grp"><button type="button" class="li" data-a="said"><span class="nm">Текст для диктора</span><span class="val">${esc(page.sayLabel(p.text))}</span><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button></div>`;
    };
    // Меняется, только когда ответ другой: нажатие на кнопку сначала сохраняет поле, и под пальцем она должна остаться той же.
    const loadSaid = () => {
      const text = p.text; if (!text || !ok) return;
      page.unreadSay(text).then(() => { const box = pane.querySelector(".fz-said"), html = saidRow(); if (box && p.text === text && box.dataset.k !== html) { box.dataset.k = html; box.innerHTML = html; } }, () => {});
    };
    function postPane() {
      const words = p.parts.filter((x) => x.word).map((x) => `<div class="fz-word"><b lang="ar" dir="rtl">${esc(x.word)}</b><span>${esc(x.book || "Моя мысль")} · аят ${esc(ayahNo(x.k))}</span></div>`).join("");
      pane.innerHTML = (p.state === "failed" ? `<div class="os-note fz-err">${esc(p.error || "Пост не получился")}</div>` : p.state === "preparing" ? `<div class="os-note">ИИ собирает текст из книг. Обычно это несколько минут.</div>` : "")
        + (p.stale && ok ? `<button type="button" class="os-note fz-stale" data-a="tonb">Блокнот поменялся после того, как текст был написан. Откройте «Блокнот» и нажмите «Создать текст».</button>` : "")
        // «Руку по темам» (Mi 2026-12-20): видно, на какую тему руку этот пост и что искали в тафсирах.
        // Кусок библиотеки (Mi 2026-12-22): текст книги слово в слово, ИИ его не писал.
        + (asBook(p) ? `<div class="fz-theme"><b>${esc(p.parts[0]?.book || "Из библиотеки")}</b><span>Текст из «Библиотеки тафсиров», слово в слово. ИИ его не менял.</span></div>` : "")
        + (p.theme && p.theme.ask && !asBook(p) ? `<div class="fz-theme"><b>Разъяснить: ${esc(p.theme.title).replace(/[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]+(?:\s+[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]+)*/g, (m) => `<bdi dir="rtl" lang="ar">${m}</bdi>`)}</b><span>Аяты стоят в ролике, разъяснение отвечает на этот вопрос по тафсирам.</span></div>` : "")
        + (p.theme && p.theme.title && !p.theme.ask ? `<div class="fz-theme"><b>Тема: ${esc(p.theme.title)}</b>${p.theme.focus ? `<span>Искали: ${esc(p.theme.focus)}</span>` : ""}${p.theme.change && CHANGE[p.theme.change] ? `<span>${CHANGE[p.theme.change]}</span>` : ""}${themeAsk()}${plain(p) ? "" : `<span>${p.theme.wide ? "Аятов немного: к главной мысли добавлены слова, грамматика, хадисы и причины ниспослания, в конце польза." : "Аятов много: главная мысль, её главный довод и польза."} Ролик до 3 минут.</span>`}</div>` : "")
        // Тред чтения: основа — чистое чтение; разъяснение можно убрать или добавить найденное в тафсирах.
        + (read && !p.text && ok ? `<div class="fz-theme"><b>Только чтение</b><span>Разъяснения нет: ролик — одно чтение${topics ? "" : " руку"}, «Смонтировать» доступна сразу. Чтобы добавить пояснение, найдите его в тафсирах ниже.</span></div>` : "")
        + (read && !p.text ? "" : `<textarea class="fz-text" maxlength="6000" aria-label="Текст поста, который прочитает диктор"${ok && !st.writing ? "" : " disabled"}>${esc(p.text)}</textarea>`)
        + `<div class="fz-mrow"><div class="fz-meta"></div>${p.text && ok ? `<button type="button" class="fz-say" data-a="say" aria-label="Прослушать текст пробным голосом, бесплатно"></button>` : ""}</div>`
        + (p.text && ok ? `<div class="fz-said">${saidRow()}</div>` : "")
        // «Длина ролика» (Mi 2026-12-20): длиннее — ИИ добирает из набора в блокнот и пишет пост заново.
        + (ok && p.parts.length ? (once
          ? `<div class="fz-len col"><span>Разъяснение</span><div class="sg" role="group" aria-label="Длина разъяснения">${[[AUTO, "Авто"], ...TALKS].map(lenBtn).join("")}</div></div>${lenNote}`
          : `<div class="fz-len"><span>Длина ролика</span><div class="sg" role="group" aria-label="Длина ролика">${[...(read ? [] : [[AUTO, "Авто"]]), ...[1, 2, 3].map((m) => [m, `${m} мин`])].map(lenBtn).join("")}</div></div>${lenNote}`) : "")
        + (words ? `<div class="os-sec">Разбор слов</div><div class="fz-words">${words}</div>` : "")
        + findBox()
        + `<div class="os-sec">Пост</div><div class="os-grp">`
        + (read && p.text && ok ? `<button type="button" class="li" data-a="plain"><span class="nm">Убрать разъяснение<small>останется только чтение</small></span></button>` : "")
        + `<label class="li"><span class="nm" style="flex:none">Пожелание</span><input type="text" class="fz-redo-wish" maxlength="200" placeholder="короче, больше про слово…" aria-label="Пожелание для ИИ" value="${esc(p.wish || "")}" /></label>`
        + `<button type="button" class="li" data-a="redo"><span class="nm">Собрать всё заново</span></button>`
        + (once && !pick ? "" : `<button type="button" class="li" data-a="skip"><span class="nm" style="color:#FF6961">${pick ? "Убрать из ленты" : "Пропустить этот пост"}</span></button>`) + `</div>`
        + `<div class="os-note">«Собрать всё заново»: ИИ снова выберет кусочки из книг в блокнот и напишет пост. Чтобы переписать пост из своего блокнота, откройте «Блокнот». Меняется только открытая длина. Шрифт и место текста — под замочком, они меняют все посты.</div>`;
      const ta = pane.querySelector("textarea.fz-text"), meta = pane.querySelector(".fz-meta");
      st.saveText = null;
      paintSay();
      if (!ta) return;
      const count = () => {
        const n = ta.value.trim().length;
        const max = maxOf();
        meta.textContent = `${n.toLocaleString("ru")}${sizeNow() === AUTO ? "" : ` из ${max.toLocaleString("ru")}`} знаков${n ? ` · ≈ ${fmtSec(n / 14)}` : ""}`;
        meta.classList.toggle("over", n > max);
      };
      count();
      const save = () => {
        const text = ta.value.replace(/\r/g, "").trim();
        if (!ok || st.writing || !text || (text === p.text && !st.dirty)) return;
        st.dirty = true;
        p.text = text;
        send(`/factory/posts/${p.id}`, () => ({ text }), (r) => { if (p.text === text) { st.dirty = false; Object.assign(p, { state: r.state, edited: r.edited }); } paintDock(); });
        if (cur === p) { stopVoice(); page.setText(text); page.screen().refreshTL(false); }
        loadSaid();
      };
      st.saveText = save;
      loadSaid();
      ta.addEventListener("input", () => { count(); clearTimeout(t); t = setTimeout(save, 900); });
      ta.addEventListener("blur", () => { clearTimeout(t); save(); });
    }

    // ----- Блокнот -----
    const nbCard = (x, i) => {
      const head = x.note ? `Моя мысль · аят ${esc(ayahNo(x.k))}` : `${esc(x.book)} · аят ${esc(ayahNo(x.k))}${x.point ? " · суть" : ""}${x.tag ? ` · ${esc(x.tag)}` : ""}`;
      const ar = !x.note && st.openAr.has(`n${i}`) ? arOf(x.pid) : "";
      return `<div class="fz-card${x.note ? " note" : ""}${x.point ? " point" : ""}" data-i="${i}"><div class="fz-ch"><span>${head}</span>`
        + `${i > 0 ? `<button type="button" class="fz-ib" data-a="up" aria-label="Выше">↑</button>` : ""}`
        + `${!x.note && (x.hasAr || arOf(x.pid)) ? `<button type="button" class="fz-ib${ar ? " on" : ""}" data-a="ar" aria-label="Арабский оригинал">ع</button>` : ""}`
        + `<button type="button" class="fz-ib" data-a="del" aria-label="Убрать из блокнота">✕</button></div>`
        + (x.word ? `<div class="fz-cw" lang="ar" dir="rtl">${esc(x.word)}</div>` : "")
        + `<textarea class="fz-ct" rows="3" maxlength="8000" aria-label="Текст кусочка"${canNb && !st.writing ? "" : " disabled"}>${esc(x.text)}</textarea>`
        + (ar ? `<div class="fz-ar" lang="ar" dir="rtl">${esc(ar)}</div>` : "") + `</div>`;
    };
    function nbPane() {
      pane.innerHTML = `<div class="os-note">Из этих кусочков ИИ написал пост, по ним же делается QR-код с источниками. Перепишите абзац, уберите слабое, добавьте из «Набора» более глубокую мысль или свою — и нажмите «Создать текст».</div>`
        + (p.parts.length ? p.parts.map(nbCard).join("") : `<div class="os-note fz-empty">Блокнот пуст. Добавьте кусочки из «Набора».</div>`)
        + (canNb ? `<div class="fz-row2"><button type="button" class="gl" data-a="note">＋ Своя мысль</button><button type="button" class="gl" data-a="topool">Из набора</button></div>`
          + `<div class="os-grp" style="margin-top:12px"><label class="li"><span class="nm" style="flex:none">Пожелание</span><input type="text" class="fz-wish" maxlength="200" placeholder="теплее, про порядок аятов…" aria-label="Пожелание к тексту" /></label></div>`
          + `<button type="button" class="make fz-write" data-a="write"${p.parts.length && !st.writing ? "" : " disabled"}><span>${st.writing ? "Пишу текст…" : "Создать текст"}</span></button>` : "");
      fitAreas();
    }
    const fitAreas = () => pane.querySelectorAll(".fz-ct").forEach((x) => { x.style.height = "auto"; x.style.height = `${x.scrollHeight + 2}px`; });
    const nbBody = () => p.parts.map((x) => (x.note ? { note: true, k: x.k, text: x.text } : { pid: x.pid, text: x.text, ...(x.word ? { word: x.word } : {}), ...(x.point ? { point: true } : {}), ...(x.g ? { g: x.g } : {}) }));
    const saveNb = (now) => {
      clearTimeout(st.nbT);
      st.nbDirty = true;
      const run = () => { let sent = ""; return send(`/factory/posts/${p.id}/notebook`, () => { const parts = nbBody(); sent = JSON.stringify(parts); return { parts }; }, (r) => { p.stale = r.stale; if (sent === JSON.stringify(nbBody())) st.nbDirty = false; }); };
      if (now) return run();
      st.nbT = setTimeout(run, 800);
    };

    // ----- Набор -----
    function poolPane() {
      if (!st.pool) { pane.innerHTML = `<div class="os-note">${st.poolErr ? esc(st.poolErr) : "Загружаю всё, что ИИ нашёл в книгах…"}</div>`; loadPool(); return; }
      const inNb = new Set(p.parts.map((x) => x.pid).filter(Boolean));
      const proofs = st.pool.filter((x) => x.proof).length;
      const books = new Set(st.pool.filter((x) => !x.proof).map((x) => x.book)).size;
      // «Сначала из библиотеки» (Mi 2026-12-22): эти места уже были переведены раньше, ИИ за них не платили второй раз.
      const kept = st.pool.filter((x) => x.lib).length;
      const by = new Map();
      for (const x of st.pool) { if (!by.has(x.k)) by.set(x.k, []); by.get(x.k).push(x); }
      const card = (x) => {
        const on = inNb.has(x.id), ar = st.openAr.has(`p${x.id}`);
        return `<div class="fz-card${on ? " in" : ""}" data-pid="${esc(x.id)}"><div class="fz-ch"><span>${esc(x.book)}${x.tag ? ` · ${esc(x.tag)}` : ""}${x.translated ? " · перевод" : ""}</span>${x.ar ? `<button type="button" class="fz-ib${ar ? " on" : ""}" data-a="par" aria-label="Арабский оригинал">ع</button>` : ""}</div>`
          + `<div class="fz-pt">${esc(x.text)}</div>${ar ? `<div class="fz-ar" lang="ar" dir="rtl">${esc(x.ar)}</div>` : ""}`
          + (canNb ? `<button type="button" class="fz-add${on ? " on" : ""}" data-a="add">${on ? "✓ В блокноте" : "＋ В блокнот"}</button>` : "") + `</div>`;
      };
      const hits = st.found ? st.found.ids.map((id) => st.pool.find((x) => x.id === id)).filter(Boolean) : [];
      pane.innerHTML = findBox()
        + (st.found ? `<div class="os-sec">Найдено · ${hits.length}</div><div class="os-note fz-q">${bidi(st.found.q)}</div>` + (hits.length ? hits.map(card).join("") : `<div class="os-note fz-empty">В книгах треда к этим аятам ничего не нашлось. Спросите иначе.</div>`)
          + (hits.length ? `<div class="os-note">Отметьте «＋ В блокнот» то, что понравилось, потом в «Блокноте» нажмите «Создать текст».</div>` : "") : "")
        + `<div class="os-note">${st.kept ? `Всё, что ИИ нашёл и перевёл к этим аятам: ${st.pool.length} ${st.pool.length % 10 === 1 && st.pool.length % 100 !== 11 ? "кусочек" : "кусочков"} из ${books} ${books === 1 ? "книги" : "книг"}${proofs ? ", вместе с достоверными хадисами и другими аятами" : ""}.${kept ? ` Из библиотеки тафсиров, без нового перевода: ${kept}.` : ""} «＋ В блокнот» переносит кусочек целиком, лишнее можно убрать уже в блокноте.` : "Этот пост собран до того, как набор стал сохраняться: здесь только кусочки его блокнота. «Собрать всё заново» на вкладке «Пост» сохранит полный набор."}</div>`
        + [...by].map(([k, list]) => `<div class="os-sec">Аят ${esc(ayahNo(k))} · ${list.length}</div>` + list.map(card).join("")).join("");
    }

    const paint = () => { st.saveText = null; paintSeg(); (st.tab === "nb" ? nbPane : st.tab === "pool" ? poolPane : postPane)(); };
    async function find() {
      const q = pane.querySelector(".fz-find")?.value.replace(/\s+/g, " ").trim() || "";
      if (q.length < 2) { pane.querySelector(".fz-find")?.focus(); page.toast("Напишите, что найти в тафсирах"); return; }
      clearTimeout(t); pane.querySelector(".fz-text")?.blur();
      st.finding = true; st.found = { q, ids: [] }; paint();
      try {
        // Длинный поиск идёт кусками: что прочитано, хранится в общей базе, следующий запрос продолжает.
        let r = null;
        for (let i = 0; i < 4; i++) { r = await api(`/factory/posts/${p.id}/find`, { method: "POST", body: JSON.stringify({ question: q }) }); if (!r.more) break; }
        const items = r.items || [];
        // Найденное уже лежит в «Наборе» на сервере: берём набор целиком заново.
        const all = await api(`/factory/posts/${p.id}/pool`).catch(() => null);
        st.pool = all ? all.items || [] : [...items, ...(st.pool || []).filter((y) => !items.some((x) => x.id === y.id))];
        st.kept = true; p.pool = true;
        st.found = { q, ids: items.map((x) => x.id) };
        st.tab = "pool";
      } catch (err) { page.toast(err.message || "Не получилось найти"); }
      st.finding = false; paint(); sh.body.scrollTop = 0;
    }
    paint();
    if (p.parts.some((x) => x.hasAr)) loadPool();
    const old = jobs.get(p.id);
    if (old) { st.writing = true; st.to = old.to; paint(); old.done.then(() => { st.writing = false; st.to = null; if (sh.root.isConnected) paint(); }); }

    seg.addEventListener("click", (e) => {
      const b = e.target.closest("[data-tab]"); if (!b || b.dataset.tab === st.tab) return;
      clearTimeout(t); pane.querySelector(".fz-text")?.blur(); st.saveText?.(); stopSay();
      st.tab = b.dataset.tab; paint(); sh.body.scrollTop = 0;
    });
    pane.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.closest(".fz-find")) { e.preventDefault(); if (!st.writing) find(); } });
    pane.addEventListener("input", (e) => {
      const ta = e.target.closest(".fz-ct"); if (!ta) return;
      const x = p.parts[Number(ta.closest("[data-i]").dataset.i)]; if (!x) return;
      x.text = ta.value; ta.style.height = "auto"; ta.style.height = `${ta.scrollHeight + 2}px`;
      saveNb(false);
    });
    pane.addEventListener("focusout", (e) => { if (e.target.closest(".fz-ct")) saveNb(true); });
    pane.addEventListener("click", (e) => {
      const lb = e.target.closest("[data-len]");
      if (lb && !st.writing) {
        const size = Number(lb.dataset.len), was = sizeNow(), has = sizeReady(size);
        if (size === was) return;
        const kept = flush();
        wait({ size, label: has ? "Открываю…" : size === AUTO || was === AUTO ? "Пишу…" : size > was ? "Дополняю…" : "Сокращаю…" }, kept.then(async (saved) => {
          if (!saved) return; // правка не сохранилась (подсказка уже показана): длину не меняем, чтобы её не потерять
          take(await api(`/factory/posts/${p.id}/length`, { method: "POST", body: JSON.stringify(once ? { talk: size } : { min: size }) }));
          const more = was !== AUTO && size > was ? ": блокнот дополнен из набора" : "";
          if (!has) page.toast(size === AUTO ? "Текст готов: длина по теме" : once ? `Разъяснение на ${TALKS.find(([v]) => v === size)?.[1] || `${size} с`} готово${more}` : `Пост на ${size} мин готов${more}`);
        }));
        return;
      }
      const b = e.target.closest("[data-a]"); if (!b || b.disabled) return;
      const a = b.dataset.a, card = b.closest("[data-i]"), i = card ? Number(card.dataset.i) : -1;
      if (st.writing && !["ar", "par", "tonb", "topool"].includes(a)) { page.toast("Подождите: ИИ ещё пишет текст"); return; }
      if (a === "say") { say(); return; }
      if (a === "tonb") { st.tab = "nb"; paint(); return; }
      if (a === "find") { find(); return; }
      if (a === "plain") {
        b.disabled = true;
        api(`/factory/posts/${p.id}/plain`, { method: "POST", body: "{}" }).then((r) => {
          Object.assign(p, r);
          if (cur === p) { stopVoice(); setPost(p); page.screen().refreshTL(true); }
          paintDock(); paint(); page.toast("Разъяснение убрано: ролик — только чтение");
        }).catch((err) => { b.disabled = false; page.toast(err.message); });
        return;
      }
      if (a === "tapprove" || a === "tdecline") {
        const title = pane.querySelector(".fz-tname")?.value.trim() || p.theme.title;
        b.disabled = true;
        put(`/factory/posts/${p.id}/theme`, { title, verdict: a === "tapprove" ? "approved" : "declined" })
          .then((r) => { Object.assign(p, r); paint(); page.toast(a === "tapprove" ? "Тема одобрена и вписана в подтемы" : "Предложение отклонено"); })
          .catch((err) => { b.disabled = false; page.toast(err.message); });
        return;
      }
      if (a === "topool") { st.tab = "pool"; paint(); sh.body.scrollTop = 0; return; }
      if (a === "up" && i > 0) { [p.parts[i - 1], p.parts[i]] = [p.parts[i], p.parts[i - 1]]; nbPane(); saveNb(true); return; }
      if (a === "del" && i >= 0) { p.parts.splice(i, 1); st.openAr.clear(); nbPane(); saveNb(true); return; }
      if (a === "ar" && i >= 0) { const key = `n${i}`; st.openAr.has(key) ? st.openAr.delete(key) : st.openAr.add(key); if (!st.pool) loadPool(); nbPane(); return; }
      if (a === "note") {
        p.parts.push({ note: true, k: `${p.surah}:${p.from}`, text: "", book: "" });
        nbPane();
        const all = pane.querySelectorAll(".fz-ct"); all[all.length - 1]?.focus();
        return;
      }
      if (a === "par") { const key = `p${b.closest("[data-pid]").dataset.pid}`; st.openAr.has(key) ? st.openAr.delete(key) : st.openAr.add(key); poolPane(); return; }
      if (a === "add") {
        const x = st.pool.find((y) => y.id === b.closest("[data-pid]").dataset.pid); if (!x) return;
        const at = p.parts.findIndex((y) => y.pid === x.id);
        if (at >= 0) p.parts.splice(at, 1);
        else {
          if (p.parts.length >= 40) { page.toast("В блокноте уже 40 кусочков: уберите лишние"); return; }
          p.parts.push({ pid: x.id, k: x.k, book: x.book, tag: x.tag, text: x.text, hasAr: Boolean(x.ar) });
        }
        poolPane(); paintSeg(); saveNb(true);
        return;
      }
      if (a === "write") {
        const wish = pane.querySelector(".fz-wish")?.value.trim() || "";
        // Сначала блокнот (вдруг правка ещё не ушла), потом текст.
        st.nbDirty = true;
        wait(null, flush().then(async (saved) => {
          if (!saved) return;
          take(await api(`/factory/posts/${p.id}/write`, { method: "POST", body: JSON.stringify({ wish }) }));
          st.tab = "post"; sh.body.scrollTop = 0;
          page.toast("Текст написан из блокнота");
        }));
        return;
      }
      // Поле сначала сохраняется: диктору показываем тот текст, что в нём сейчас.
      if (a === "said") { clearTimeout(t); st.saveText?.(); sh.close(); page.openSay(p.text, "", undefined, !!b.dataset.start); return; }
      if (a === "redo") {
        clearTimeout(t);
        const wish = pane.querySelector(".fz-redo-wish")?.value.trim() || "";
        api(`/factory/posts/${p.id}/redo`, { method: "POST", body: JSON.stringify({ wish }) }).then(() => { sh.close(); page.toast("Собираю заново. Пост вернётся в ленту через несколько минут"); return refresh(); }).catch((err) => page.toast(err.message));
      } else if (a === "skip") {
        clearTimeout(t);
        page.screen().ask(pick ? "Убрать ролик?" : "Пропустить пост?", pick ? "Он уйдёт из ленты. Кусочек останется в библиотеке." : "Он уйдёт из ленты, тред пойдёт дальше. Вернуть его можно на странице треда.", [["Отмена"], [pick ? "Убрать" : "Пропустить", () => {
          put(`/factory/posts/${p.id}`, { state: "skipped" }).then(() => { sh.close(); drop(p); }).catch((err) => page.toast(err.message));
        }]]);
      }
    });
  }

  /** «Паспорт ролика»: источники — кусочки книг из блокнота поста (текст поста пишет ИИ, по словам их не найти). */
  async function sources() {
    if (tpl || !cur) return {};
    const r = await api(`/factory/posts/${cur.id}/sources`).catch(() => null);
    return r ? { sources: r.sources || [] } : {};
  }

  // ---------- «Озвучить» и «Смонтировать» ----------
  function stopVoice() {
    if (!player) return;
    try { player.audio.pause(); } catch { /* уже остановлен */ }
    const done = player.done;
    clearTimeout(player.t); player = null; paintDock(); done?.();
  }
  function playParts(parts, rate, done) {
    const run = { audio: new Audio(), i: 0, t: 0, done, stop: () => { if (player === run) stopVoice(); } };
    player = run;
    const step = () => {
      if (player !== run) return;
      if (run.i >= parts.length) { player = null; paintDock(); done?.(); return; }
      run.audio.src = parts[run.i].url; run.audio.playbackRate = rate || 1;
      run.audio.onended = () => { const pause = parts[run.i].pause || 0; run.i++; run.t = setTimeout(step, pause * 1000); };
      run.audio.onerror = () => { run.i++; step(); };
      run.audio.play().catch(() => { if (player !== run) return; player = null; paintDock(); done?.(); page.toast(done ? "Нажмите «Прослушать» ещё раз" : "Нажмите «Послушать» ещё раз"); });
    };
    step(); paintDock();
    return run;
  }
  /** Голос диктора: тот же, что в «Настройки → Голос»; после смены озвученный пост надо озвучить заново. */
  const showVoiceLine = () => page.narrator().then((t) => { const b = dock?.querySelector(".fz-vline b"); if (b) b.textContent = t; }, () => {});
  function voiceSettings() {
    stopVoice(); page.screen().pause();
    page.pickVoice(async () => {
      showVoiceLine();
      const p = cur;
      if (p && p.state === "voiced") {
        try { Object.assign(p, await put(`/factory/posts/${p.id}`, { state: "review" })); } catch { /* останется «Послушать» до перезагрузки */ }
        if (cur === p) page.screen().refreshTL(false);
        page.toast("Голос сменён. Нажмите «Озвучить», чтобы послушать новым голосом");
        paintDock();
      }
    });
  }
  /**
   * Озвучка тафсира поста для полоски предпросмотра: та же, что «Озвучить» (сервер хранит записи, повтор быстрый);
   * ссылки живут час, поэтому через 50 минут просим заново. Берётся только готовая запись (Mi 2026-12-22: «озвучиваться
   * только когда нажал озвучить»): если голос с тех пор сменили, пост снова ждёт «Озвучить», а не тратит знаки сам.
   */
  const VOICE_TTL = 50 * 60e3;
  async function tailVoice() {
    const p = cur; if (!p || !p.text) return null;
    if (p.voiceRec?.text === p.text && Date.now() - p.voiceRec.at < VOICE_TTL) return p.voiceRec;
    const r = await page.voice(p.text, true).catch((e) => { if (e.code === "not_voiced") unvoiced(p); throw e; });
    p.voiceRec = { text: p.text, parts: r.parts || [], rate: r.rate, at: Date.now() };
    return p.voiceRec;
  }
  function unvoiced(p) {
    if (p.state !== "voiced") return;
    p.state = "review"; paintDock();
    put(`/factory/posts/${p.id}`, { state: "review" }).catch(() => {});
    if (cur === p) page.screen().refreshTL(false);
  }
  async function voice(looked) {
    const p = cur; if (!p) return;
    if (player) { stopVoice(); return; }
    page.screen().pause();
    // Диктор платный: сначала видно, что он прочитает, с ударениями и интонацией (Mi 2026-12-23).
    if (p.state === "review" && looked !== true) {
      try { if (await page.unreadSay(p.text)) { if (cur === p) page.openSay(p.text, "Озвучить", () => { if (cur === p) voice(true); }); return; } } catch (e) { page.toast(e.message); return; }
    }
    voicing = true; paintDock();
    try {
      const text = p.text, r = await page.voice(text, p.state === "voiced");
      // Пока диктор читал, текст поменяли или открыли другую длину: запись останется, но нынешний текст не озвучен.
      if (p.text !== text) { voicing = false; paintDock(); page.toast("Текст за это время поменялся: нажмите «Озвучить» ещё раз"); return; }
      p.voiceRec = { text, parts: r.parts || [], rate: r.rate, at: Date.now() };
      if (p.state === "review") Object.assign(p, await put(`/factory/posts/${p.id}`, { state: "voiced" }));
      voicing = false;
      // Полоска предпросмотра пересобирается: озвученный тафсир теперь звучит и в ней, после аятов.
      if (cur === p) { page.screen().refreshTL(false); playParts(r.parts || [], r.rate); }
    } catch (e) { if (e.code === "not_voiced") unvoiced(p); page.toast(e.message || "Не получилось озвучить"); }
    voicing = false; paintDock();
  }
  let building = null;
  function make() {
    // Шаблон: кнопка внизу одобряет вид и ведёт к настройкам цикла.
    if (tpl) { approve(); return; }
    const p = cur; if (!p || !(p.state === "voiced" || (plain(p) && p.state === "review")) || page.building()) return;
    stopVoice(); page.screen().pause();
    building = p;
    page.build();
    setTimeout(paintDock, 0);
  }
  /** Страница запустила сборку: пост уходит из ленты и встаёт в очередь «Публикаций» (Mi 2026-12-22), в центре — следующий. */
  function built(r) {
    const p = building; building = null;
    if (!p) return;
    put(`/factory/posts/${p.id}`, { state: "ready", jobId: r?.jobId }).catch(() => {});
    page.toast(`Пост №${p.n} собирается. Он уже в очереди «Публикаций»`);
    drop(p);
    const iv = setInterval(() => { if (!page.building()) { clearInterval(iv); paintDock(); } }, 1500);
  }
  let approving = false;
  async function approve() {
    if (approving) return;
    approving = true;
    try { await saveTemplate(page.prefs(), false, true); if (pick) page.goPage(`/app/quran/?cycle=${encodeURIComponent(id)}${post ? `&post=${encodeURIComponent(post)}` : ""}`); else home(); } catch (e) { approving = false; page.toast(e.message || "Не получилось сохранить вид"); }
  }

  // Пустая лента видна сразу, до того как соберётся экран: чужие аяты не мелькают.
  if (!first) paintEmpty();
  return {
    tpl,
    /** С чем открыть страницу: шаблон цикла (у нового цикла — нынешний выбор раздела) и то, что нужно посту. */
    prefs() {
      const t = { ...(data.template || prefs || {}) };
      if (!tpl) Object.assign(t, { tafsirOn: !(read && !(posts[0] && posts[0].text)), tafsirMode: "quotes", tafsirShow: true, tafsirVoice: "tts", output: "reel" });
      // Шаблон уже есть: на его экране стоит первый аят цикла, а не аяты прошлого ролика.
      // Новый тред по шагам (Mi 2026-12-23): чтец и первый аят выбраны до экрана вида — экран открывается с ними.
      else if ((data.template || cycle.settings?.reciter) && cycle.settings?.start) t.rows = [{ surah: cycle.settings.start.surah, from: cycle.settings.start.ayah, to: cycle.settings.start.ayah }];
      if (tpl && !data.template && cycle.settings?.reciter) t.reciter = cycle.settings.reciter;
      if (topics) {
        // Название в кадре берётся из коротких тем, по которым нарезан тред. Первый раз вид открывается с включённой
        // «Темой» и одним чтением, на экране стоит тема ближайшего ролика целиком: видно, каким он выйдет. У пробного это его
        // же тема, поэтому кадры в «Фоне» — те, что встанут в пробный (Mi 2026-12-24: «внутри новые, а дальше старые»).
        t.topicSrc = "qul";
        // «Автоподбор фото» в настройках треда и «Подбор кадров по смыслу» в «Фоне» — один переключатель (Mi 2026-12-24).
        if (typeof cycle.meaning === "boolean") t.byMeaning = cycle.meaning;
        // Как менялись кадры роликов, собранных с этим видом: до 2026-12-26 кадры по смыслу всегда шли «С каждым аятом»,
        // что бы ни стояло в «Смене кадров» (тред с подбором, включённым в его настройках, так и собирает: threadVisuals).
        const shown = data.template?.render?.visuals;
        if (shown && t.byMeaning) t.fit = (shown.meaning && shown.fit) || "ayah";
        // «Перевод голосом» треда (Mi 2026-12-25) и «Озвучить» на странице вида — одна и та же настройка.
        const v = cycle.settings.voice;
        if (v) Object.assign(t, { read: v.tr ? "both" : "ar", trWhen: v.when, trVoice: v.by });
        const at = cycle.topics?.shown;
        if (tpl && at) t.rows = [{ surah: at.surah, from: at.from, to: at.to }];
        if (tpl && !data.template) {
          Object.assign(t, { topicOn: true, read: "ar", tafsirOn: false, placed: [] });
          // Настройки видов приходят из обычного раздела: «Тема», выключенная там, этому треду не указ (byTopic).
          t.pinFrames = Object.fromEntries(Object.entries(t.pinFrames || {}).map(([look, { topic: _, ...f }]) => [look, f]));
        }
      }
      return t;
    },
    /** Кадры, с которыми открыть страницу вида: подборка треда. */
    frames: () => (tpl ? data.frames || [] : []),
    /** Кадры на странице вида — подборка на все ролики треда; у разового ролика она вся идёт в него. */
    pool: () => tpl && (!once || pick),
    /** Вид шаблона, каким его одобрили (снимок): правки вида, сделанные потом, этот тред не меняют. Нового треда — нет. */
    look: () => (data.template ? { id: data.template.pin || "", look: data.look || null } : null),
    /** Тред «Коран по темам»: «Тема» включена на каждом виде ленты, пока её не сняли (quran.js, savedFrame). */
    byTopic: () => topics,
    card: () => (tpl ? "" : first ? cardOf(first) : `${CARD}none`),
    isCard: (cid) => !tpl && String(cid).startsWith(CARD),
    cards: () => (tpl ? null : posts.length ? posts.map((p) => ({ id: cardOf(p), title: titleOf(p) })) : [{ id: `${CARD}none`, title: "Постов пока нет" }]),
    /** Карточка поста, который не открыт (или чьи аяты ещё грузятся), показывает его первый аят. */
    sample(cid) {
      const p = postOf(cid), A = page.frame();
      if (!p || !A || (p === cur && page.ayahsReady())) return null;
      return A.sampleFor({ key: `${p.surah}:${p.from}`, s: p.surah, a: p.from }, p.poster?.ar || "", p.poster?.tr || "");
    },
    shot(cid) {
      const p = postOf(cid);
      if (!p || p === cur) return null;
      const x = pickedOf(p)[0];
      return x ? { id: x.url, url: x.type === "video" ? "" : x.url, thumb: x.thumb || "" } : null;
    },
    /** Лента встала на карточке: её пост встаёт в страницу. */
    pick(cid) {
      const p = postOf(cid);
      if (!p || p === cur) return;
      setPost(p);
      const s = page.screen();
      if (s) { s.refreshTL(true); s.frames(); s.flags(); }
      paintDock();
    },
    locked: () => !tpl && locked,
    // Строки тафсира на полоске и в кадре — слова, которые прочитает диктор, без ударений и пометок.
    tail: () => (tpl || !cur || !cur.text ? null : tailLines(page.heard(cur.text), page.tailSec())),
    /** «Текст для диктора» поменяли: прежняя запись поста больше не подходит. */
    saidChanged(text) {
      for (const p of posts) if (p.text === text) { p.voiceRec = null; unvoiced(p); }
    },
    tailVoiced: () => !tpl && !!cur && !!cur.text && cur.state === "voiced" && !plain(cur),
    tailVoice,
    /** ▶ на телефоне: «Озвучить» замолкает, иначе два голоса звучат разом. */
    hush: () => { if (player) stopVoice(); },
    // Новый тред по шагам (Mi 2026-12-23): аяты и расписание уже заданы — одобрение вида запускает тред. В тестовом режиме
    // вид только сохраняется (Mi 2026-12-26: «пробный ролик пока не собирать сразу на этом экране», дальше ещё подбирают
    // тафсир): ролик собирает кнопка на странице треда, куда отсюда и попадают.
    makeLabel: () => (!tpl ? "" : cycle.trial ? "Сохранить настройки" : cycle.status === "draft" && cycle.next && !once ? "Одобрить и запустить" : "Одобрить вид"),
    lead: () => (tpl ? (once ? "Вид ролика" : `Вид треда «${cycle.name}»`) : once && !pick ? "" : cur ? `№${cur.n}` : ""),
    make,
    built,
    sources,
    // «Источник» (Mi 2026-12-22): сноска «кто сказал» у поста; строки разложил сервер — для 9:16 и для широких кадров.
    srcCan: () => !tpl,
    srcDefault: () => pick,
    caption: (tall) => (!tpl && cur?.caption ? (tall ? cur.caption.tall : cur.caption.wide) : null),
    /** Выбор страницы поменялся. В шаблоне и под открытым замочком это правка шаблона; свои кадры поста — его содержимое. */
    save(all, leaving) {
      if (tpl || !locked) saveTemplate(all, leaving).catch(() => {});
      if (!tpl && !locked && cur && keysOf(all.picked) !== keysOf(ownPicked(cur))) {
        cur.picked = page.picked();
        put(`/factory/posts/${cur.id}`, { picked: all.picked || [] }).catch(() => {});
      }
    },
    /** Экран собран: в ленте встаёт первый пост, появляются замочек и кнопки. */
    mounted() {
      if (tpl) { $("app").classList.add("fz-tpl"); page.screen()?.layout(); return; }
      buildDock();
      showVoiceLine();
      show(first);
      watch();
      // Кадры по теме вида шаблона — только картинка соседних карточек ленты; в ролик они сами не встают.
      page.lookShots(page.look()).then((list) => {
        shots = (list || []).filter((x) => x && x.url);
        if (shots.length) page.screen()?.frames();
      }).catch(() => {});
    },
  };
}
