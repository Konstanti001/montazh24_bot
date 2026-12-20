// «Контент-завод» на экране «Reels Коран» (Mi 2026-12-19). Страница остаётся той же: одобренные карточки-телефоны,
// полоска времени, плашки. Здесь только то, что добавляет цикл:
//   ?cycle=<id>&tpl=1 — шаблон цикла: обычная лента видов, кнопка внизу «Одобрить вид»;
//   ?cycle=<id>       — лента постов: каждая карточка — пост цикла со своими аятами и текстом, вид у всех из шаблона.
// В ленте замочек закрыт: видны свайпы и кнопки «Текст», «Озвучить», «Смонтировать»; настройки шаблона прячутся, текст
// в кадре не двигается. Открытый замочек возвращает капсулы и плашки: правки меняют шаблон, то есть все посты сразу.
// Модуль отдельный (Mi: «чтобы легко было переписать именно эту ветку»): со страницей он говорит через `page`
// (quran.js, factoryPage) и крючки экрана H.posts / H.postLook / H.postSample / H.postShot / H.pickPost / H.locked /
// H.tailLines / H.makeLabel / H.sumLead.

/** Пропуск владельца для входа с компьютера (страница /app/factory/ кладёт его после ссылки из бота). */
export function webPass() {
  try { return localStorage.getItem("factoryPass") || ""; } catch { return ""; }
}

/** То, что принадлежит одному посту; остальной выбор страницы — шаблон цикла (как POST_PREF_KEYS в shared/factory.ts). */
const POST_KEYS = ["rows", "tafsirText", "tafsirFor", "picked"];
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
const fmtSec = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

export async function openFactory({ id, tpl, page, prefs }) {
  const { $, api, esc } = page;
  const put = (path, body, method = "PUT") => api(path, { method, body: JSON.stringify(body) });
  const home = () => page.goPage(`/app/factory/?cycle=${encodeURIComponent(id)}`);
  page.setPageBack(home);
  const data = tpl ? { cycle: await api(`/factory/cycles/${id}`), template: null, posts: [] } : await api(`/factory/cycles/${id}/feed`);
  if (tpl) data.template = (await api(`/factory/cycles/${id}/feed`)).template;
  // В ленту без одобренного вида не попасть: сначала шаблон.
  if (!tpl && !data.template) { page.goPage(`/app/quran/?cycle=${encodeURIComponent(id)}&tpl=1`); await new Promise(() => {}); }

  const cycle = data.cycle;
  // «Разовый ролик» (Mi 2026-12-20): один пост на аяты, разъяснение отвечает на вопрос владельца.
  const once = cycle.settings?.once || null;
  // «Чтение по руку» (Mi 2026-12-20): пост — только чтение руку; текст есть лишь у совсем короткого ролика (≈30 с смысла).
  const read = !once && !!cycle.settings?.read;
  const plain = (p) => read && !!p && !p.text;
  let posts = data.posts, cur = null, locked = true, shots = [], savedTpl = "", pollT = 0;
  const cardOf = (p) => `${CARD}${p.id}`;
  const postOf = (card) => posts.find((p) => cardOf(p) === card) || null;
  const rowsOf = (p) => [{ surah: p.surah, from: p.from, to: p.to }];
  const stateWord = (p) => ({ preparing: "готовится", failed: "не получилось", voiced: "озвучен" })[p.state] || "";
  // Подпись под телефоном короткая (сура и аяты уже стоят в строке наверху): на экране 320 px соседние подписи не сходятся.
  const titleOf = (p) => `${once ? "Ролик" : `Пост ${p.n}`}${stateWord(p) ? ` · ${stateWord(p)}` : ""}`;
  // Свои кадры поста — только те, что владелец выбрал сам. Без них ролик берёт кадры по смыслу каждого аята
  // (`visuals.meaning`, движок подбирает их заранее). Раньше лента сама ставила кадры по теме вида, и подбор по смыслу
  // на постах завода не срабатывал никогда (Mi 2026-12-20: «если один раз подбор был, то второй раз он не делается»).
  const ownPicked = (p) => (p.picked && p.picked.length ? p.picked : []);
  // Кадр соседней карточки в ленте: свой кадр поста, иначе кадр вида шаблона, сдвинутый по номеру поста.
  const pickedOf = (p) => (p.picked && p.picked.length ? p.picked : postShots(shots, p.n, p.to - p.from + 1));

  // ---------- шаблон: вид для всех постов ----------
  function saveTemplate(all, leaving) {
    const t = { ...all };
    for (const k of POST_KEYS) delete t[k];
    const body = JSON.stringify({ prefs: t });
    if (body === savedTpl) return Promise.resolve();
    savedTpl = body;
    return api(`/factory/cycles/${id}/template`, { method: "PUT", body, keepalive: leaving }).catch((e) => { savedTpl = ""; throw e; });
  }

  // ---------- лента ----------
  let dock = null, voicing = false, player = null;
  function setPost(p) {
    cur = p;
    stopVoice();
    const picked = ownPicked(p);
    page.setPost({ rows: rowsOf(p), text: p.text, picked, name: once ? cycle.name : `${cycle.name} №${p.n}`, tafsir: !plain(p) });
  }
  function paintDock() {
    if (!dock) return;
    const app = $("app");
    app.classList.toggle("fz-locked", locked);
    $("fzLock").innerHTML = locked ? LOCK : UNLOCK;
    $("fzLock").setAttribute("aria-label", locked ? "Замочек закрыт. Открыть настройки шаблона" : "Замочек открыт. Закрыть настройки");
    $("fzLock").setAttribute("aria-pressed", String(!locked));
    const p = cur, st = p ? p.state : "";
    const note = !p ? (once ? (cycle.counts.ready ? "Ролик смонтирован и придёт в чат бота" : "Ролик готовится. Он появится здесь через несколько минут") : cycle.status === "done" ? "Аяты треда закончились, все посты проверены" : cycle.counts.preparing || cycle.status === "active" ? "Посты готовятся. Первый появится через несколько минут" : "Тред на паузе: новые посты не готовятся")
      : st === "preparing" ? (read ? "Готовлю пост. Обычно это минута-две" : "ИИ собирает текст из книг. Обычно это несколько минут") : st === "failed" ? p.error || "Пост не получился" : "";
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
  /** В браузере (без Telegram) своей кнопки «назад» у окна нет: ставим её слева в строке наверху. */
  function webBack() {
    const app = $("app");
    if (page.inTelegram) return;
    app.classList.add("fz-web");
    const back = document.createElement("button");
    back.type = "button"; back.className = "gbtn fz-back"; back.setAttribute("aria-label", "К треду"); back.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    back.onclick = home; $("hdr").before(back);
  }
  function buildDock() {
    const app = $("app");
    app.classList.add("fz");
    const lock = document.createElement("button");
    lock.type = "button"; lock.id = "fzLock"; lock.className = "gbtn";
    $("menuBtn").after(lock);
    lock.onclick = () => { if (!locked) page.saveNow?.(); locked = !locked; if (locked) page.screen()?.closePlate(); paintDock(); page.screen()?.layout(); };
    webBack();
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
      else if (a === "look") saveTemplate(lastPrefs || {}, false).catch(() => {}).then(() => page.goPage(`/app/quran/?cycle=${encodeURIComponent(id)}&tpl=1`));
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
    try { fresh = await api(`/factory/cycles/${id}/feed`); } catch { return; }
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
  function openText(tab = "post") {
    const p = cur; if (!p) return;
    page.screen().pause();
    // Место текста меняется кнопками длины: считаем его заново при каждом показе.
    const maxOf = () => p.maxChars || (once ? once.talk * 14 : cycle.settings.maxChars);
    const ok = p.state === "review" || p.state === "voiced", canNb = ok || p.state === "failed";
    const st = { tab, pool: null, poolErr: "", openAr: new Set(), writing: false, nbT: 0, found: null, finding: false };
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
    const sizeNow = () => (once ? talkNow() : lenNow());
    // «Найти в тафсирах» (Mi 2026-12-20: «прям там же, в модерационном окошке, должно быть поле… найди тафсир, что значит
    // алиф лям мим»): до 10 мест из книг треда, они встают наверх «Набора», нужные — «＋ В блокнот», потом «Создать текст».
    const findBox = () => (canNb ? `<div class="os-sec">Найти в тафсирах</div><div class="os-grp"><label class="li"><input type="text" class="fz-find" dir="auto" maxlength="300" placeholder="Например: что значит الٓمٓ" aria-label="Что найти в тафсирах к этим аятам" value="${esc(st.found ? st.found.q : "")}"${st.finding ? " disabled" : ""} /></label></div>`
      + `<button type="button" class="gl fz-findb" data-a="find"${st.finding ? " disabled" : ""}>${st.finding ? "Ищу в книгах… до минуты" : "Найти"}</button>` : "");
    function postPane() {
      const words = p.parts.filter((x) => x.word).map((x) => `<div class="fz-word"><b lang="ar" dir="rtl">${esc(x.word)}</b><span>${esc(x.book || "Моя мысль")} · аят ${esc(ayahNo(x.k))}</span></div>`).join("");
      pane.innerHTML = (p.state === "failed" ? `<div class="os-note fz-err">${esc(p.error || "Пост не получился")}</div>` : p.state === "preparing" ? `<div class="os-note">ИИ собирает текст из книг. Обычно это несколько минут.</div>` : "")
        + (p.stale && ok ? `<button type="button" class="os-note fz-stale" data-a="tonb">Блокнот поменялся после того, как текст был написан. Откройте «Блокнот» и нажмите «Создать текст».</button>` : "")
        // «Руку по темам» (Mi 2026-12-20): видно, на какую тему руку этот пост и что искали в тафсирах.
        + (p.theme && p.theme.ask ? `<div class="fz-theme"><b>Разъяснить: ${esc(p.theme.title).replace(/[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]+(?:\s+[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]+)*/g, (m) => `<bdi dir="rtl" lang="ar">${m}</bdi>`)}</b><span>Аяты стоят в ролике, разъяснение отвечает на этот вопрос по тафсирам.</span></div>` : "")
        + (p.theme && p.theme.title && !p.theme.ask ? `<div class="fz-theme"><b>Тема: ${esc(p.theme.title)}</b>${p.theme.focus ? `<span>Искали: ${esc(p.theme.focus)}</span>` : ""}${p.theme.change && CHANGE[p.theme.change] ? `<span>${CHANGE[p.theme.change]}</span>` : ""}${themeAsk()}<span>${p.theme.wide ? "Аятов немного: к главной мысли добавлены слова, грамматика, хадисы и причины ниспослания." : "Аятов много: только главная мысль и её главный довод."} Ролик до 3 минут.</span></div>` : "")
        // Тред чтения: основа — чистое чтение; разъяснение можно убрать или добавить найденное в тафсирах.
        + (read && !p.text && ok ? `<div class="fz-theme"><b>Только чтение</b><span>Разъяснения нет: ролик — одно чтение руку, «Смонтировать» доступна сразу. Чтобы добавить пояснение, найдите его в тафсирах ниже.</span></div>` : "")
        + (read && !p.text ? "" : `<textarea class="fz-text" maxlength="6000" aria-label="Текст поста, который прочитает диктор"${ok ? "" : " disabled"}>${esc(p.text)}</textarea>`)
        + `<div class="fz-meta"></div>`
        // «Длина ролика» (Mi 2026-12-20): длиннее — ИИ добирает из набора в блокнот и пишет пост заново.
        + (ok && p.parts.length ? (once
          ? `<div class="fz-len col"><span>Разъяснение</span><div class="sg" role="group" aria-label="Длина разъяснения">${TALKS.map(([v, t]) => `<button type="button" data-len="${v}"${talkNow() === v ? ' class="on"' : ""}>${t}</button>`).join("")}</div></div>`
          : `<div class="fz-len"><span>Длина ролика</span><div class="sg" role="group" aria-label="Длина ролика">${[1, 2, 3].map((m) => `<button type="button" data-len="${m}"${lenNow() === m ? ' class="on"' : ""}>${m} мин</button>`).join("")}</div></div>`) : "")
        + (words ? `<div class="os-sec">Разбор слов</div><div class="fz-words">${words}</div>` : "")
        + findBox()
        + `<div class="os-sec">Пост</div><div class="os-grp">`
        + (read && p.text && ok ? `<button type="button" class="li" data-a="plain"><span class="nm">Убрать разъяснение<small>останется только чтение</small></span></button>` : "")
        + `<label class="li"><span class="nm" style="flex:none">Пожелание</span><input type="text" class="fz-redo-wish" maxlength="200" placeholder="короче, больше про слово…" aria-label="Пожелание для ИИ" value="${esc(p.wish || "")}" /></label>`
        + `<button type="button" class="li" data-a="redo"><span class="nm">Собрать всё заново</span></button>`
        + (once ? "" : `<button type="button" class="li" data-a="skip"><span class="nm" style="color:#FF6961">Пропустить этот пост</span></button>`) + `</div>`
        + `<div class="os-note">«Собрать всё заново»: ИИ снова выберет кусочки из книг в блокнот и напишет пост. Чтобы переписать пост из своего блокнота, откройте «Блокнот». Шрифт и место текста — под замочком, они меняют все посты.</div>`;
      const ta = pane.querySelector("textarea.fz-text"), meta = pane.querySelector(".fz-meta");
      if (!ta) return;
      const count = () => {
        const n = ta.value.trim().length;
        const max = maxOf();
        meta.textContent = `${n.toLocaleString("ru")} из ${max.toLocaleString("ru")} знаков${n ? ` · ≈ ${fmtSec(n / 14)}` : ""}`;
        meta.classList.toggle("over", n > max);
      };
      count();
      const save = () => {
        const text = ta.value.replace(/\r/g, "").trim();
        if (!ok || !text || text === p.text) return;
        put(`/factory/posts/${p.id}`, { text }).then((r) => { Object.assign(p, r); paintDock(); }).catch((e) => page.toast(e.message));
        p.text = text;
        if (cur === p) { stopVoice(); page.setText(text); page.screen().refreshTL(false); }
      };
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
        + `<textarea class="fz-ct" rows="3" maxlength="8000" aria-label="Текст кусочка"${canNb ? "" : " disabled"}>${esc(x.text)}</textarea>`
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
      const run = () => put(`/factory/posts/${p.id}/notebook`, { parts: nbBody() }).then((r) => { p.stale = r.stale; }).catch((e) => page.toast(e.message));
      if (now) return run();
      st.nbT = setTimeout(run, 800);
    };

    // ----- Набор -----
    function poolPane() {
      if (!st.pool) { pane.innerHTML = `<div class="os-note">${st.poolErr ? esc(st.poolErr) : "Загружаю всё, что ИИ нашёл в книгах…"}</div>`; loadPool(); return; }
      const inNb = new Set(p.parts.map((x) => x.pid).filter(Boolean));
      const books = new Set(st.pool.map((x) => x.book)).size;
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
        + `<div class="os-note">${st.kept ? `Всё, что ИИ нашёл и перевёл к этим аятам: ${st.pool.length} ${st.pool.length % 10 === 1 && st.pool.length % 100 !== 11 ? "кусочек" : "кусочков"} из ${books} ${books === 1 ? "книги" : "книг"}. «＋ В блокнот» переносит кусочек целиком, лишнее можно убрать уже в блокноте.` : "Этот пост собран до того, как набор стал сохраняться: здесь только кусочки его блокнота. «Собрать всё заново» на вкладке «Пост» сохранит полный набор."}</div>`
        + [...by].map(([k, list]) => `<div class="os-sec">Аят ${esc(ayahNo(k))} · ${list.length}</div>` + list.map(card).join("")).join("");
    }

    const paint = () => { paintSeg(); (st.tab === "nb" ? nbPane : st.tab === "pool" ? poolPane : postPane)(); };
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

    seg.addEventListener("click", (e) => {
      const b = e.target.closest("[data-tab]"); if (!b || b.dataset.tab === st.tab) return;
      clearTimeout(t); pane.querySelector(".fz-text")?.blur();
      st.tab = b.dataset.tab; paint(); sh.body.scrollTop = 0;
    });
    pane.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.closest(".fz-find")) { e.preventDefault(); find(); } });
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
        const min = Number(lb.dataset.len), was = sizeNow();
        if (min === was) return;
        st.writing = true;
        pane.querySelectorAll("[data-len]").forEach((x) => { x.disabled = true; x.classList.toggle("on", x === lb); });
        lb.textContent = min > was ? "Дополняю…" : "Сокращаю…";
        api(`/factory/posts/${p.id}/length`, { method: "POST", body: JSON.stringify(once ? { talk: min } : { min }) }).then((r) => {
          Object.assign(p, r);
          if (cur === p) { stopVoice(); if (read) { setPost(p); page.screen().refreshTL(true); } else { page.setText(p.text); page.screen().refreshTL(false); } }
          paintDock(); st.writing = false; paint();
          page.toast(once ? `Разъяснение на ${TALKS.find(([v]) => v === min)?.[1] || `${min} с`} готово${min > was ? ": блокнот дополнен из набора" : ""}` : `Пост на ${min} мин готов${min > 1 ? ": блокнот дополнен из набора" : ""}`);
        }).catch((err) => { st.writing = false; paint(); page.toast(err.message || "Не получилось"); });
        return;
      }
      const b = e.target.closest("[data-a]"); if (!b || b.disabled) return;
      const a = b.dataset.a, card = b.closest("[data-i]"), i = card ? Number(card.dataset.i) : -1;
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
        clearTimeout(st.nbT);
        st.writing = true; nbPane();
        // Сначала блокнот (вдруг правка ещё не ушла), потом текст.
        Promise.resolve(put(`/factory/posts/${p.id}/notebook`, { parts: nbBody() }))
          .then(() => api(`/factory/posts/${p.id}/write`, { method: "POST", body: JSON.stringify({ wish }) }))
          .then((r) => {
            Object.assign(p, r);
            if (cur === p) { stopVoice(); if (read) { setPost(p); page.screen().refreshTL(true); } else { page.setText(p.text); page.screen().refreshTL(false); } }
            paintDock();
            st.writing = false; st.tab = "post"; paint(); sh.body.scrollTop = 0;
            page.toast("Текст написан из блокнота");
          })
          .catch((err) => { st.writing = false; if (st.tab === "nb") nbPane(); page.toast(err.message || "Не получилось написать текст"); });
        return;
      }
      if (a === "redo") {
        clearTimeout(t);
        const wish = pane.querySelector(".fz-redo-wish")?.value.trim() || "";
        api(`/factory/posts/${p.id}/redo`, { method: "POST", body: JSON.stringify({ wish }) }).then(() => { sh.close(); page.toast("Собираю заново. Пост вернётся в ленту через несколько минут"); return refresh(); }).catch((err) => page.toast(err.message));
      } else if (a === "skip") {
        clearTimeout(t);
        page.screen().ask("Пропустить пост?", "Он уйдёт из ленты, тред пойдёт дальше. Вернуть его можно на странице треда.", [["Отмена"], ["Пропустить", () => {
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
    clearTimeout(player.t); player = null; paintDock();
  }
  function playParts(parts, rate) {
    const run = { audio: new Audio(), i: 0, t: 0 };
    player = run;
    const step = () => {
      if (player !== run) return;
      if (run.i >= parts.length) { player = null; paintDock(); return; }
      run.audio.src = parts[run.i].url; run.audio.playbackRate = rate || 1;
      run.audio.onended = () => { const pause = parts[run.i].pause || 0; run.i++; run.t = setTimeout(step, pause * 1000); };
      run.audio.onerror = () => { run.i++; step(); };
      run.audio.play().catch(() => { player = null; paintDock(); page.toast("Нажмите «Послушать» ещё раз"); });
    };
    step(); paintDock();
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
   * ссылки живут час, поэтому через 50 минут просим заново.
   */
  const VOICE_TTL = 50 * 60e3;
  async function tailVoice() {
    const p = cur; if (!p || !p.text) return null;
    if (p.voiceRec?.text === p.text && Date.now() - p.voiceRec.at < VOICE_TTL) return p.voiceRec;
    const r = await page.voice(p.text);
    p.voiceRec = { text: p.text, parts: r.parts || [], rate: r.rate, at: Date.now() };
    return p.voiceRec;
  }
  async function voice() {
    const p = cur; if (!p) return;
    if (player) { stopVoice(); return; }
    page.screen().pause();
    voicing = true; paintDock();
    try {
      const r = await page.voice(p.text);
      p.voiceRec = { text: p.text, parts: r.parts || [], rate: r.rate, at: Date.now() };
      if (p.state === "review") Object.assign(p, await put(`/factory/posts/${p.id}`, { state: "voiced" }));
      voicing = false;
      // Полоска предпросмотра пересобирается: озвученный тафсир теперь звучит и в ней, после аятов.
      if (cur === p) { page.screen().refreshTL(false); playParts(r.parts || [], r.rate); }
    } catch (e) { page.toast(e.message || "Не получилось озвучить"); }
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
  /** Страница запустила сборку: пост уходит из ленты в готовые, в центре встаёт следующий. */
  function built() {
    const p = building; building = null;
    if (!p) return;
    put(`/factory/posts/${p.id}`, { state: "ready" }).catch(() => {});
    page.toast(`Пост №${p.n} собирается. Готовый ролик придёт в чат бота`);
    drop(p);
    const iv = setInterval(() => { if (!page.building()) { clearInterval(iv); paintDock(); } }, 1500);
  }
  let approving = false;
  async function approve() {
    if (approving) return;
    approving = true;
    try { await saveTemplate(lastPrefs || prefs || {}, false); home(); } catch (e) { approving = false; page.toast(e.message || "Не получилось сохранить вид"); }
  }

  let lastPrefs = null;
  return {
    tpl,
    /** С чем открыть страницу: шаблон цикла (у нового цикла — нынешний выбор раздела) и то, что нужно посту. */
    prefs() {
      const t = { ...(data.template || prefs || {}) };
      if (!tpl) Object.assign(t, { tafsirOn: !(read && !(posts[0] && posts[0].text)), tafsirMode: "quotes", tafsirShow: true, tafsirVoice: "tts", output: "reel" });
      // Шаблон уже есть: на его экране стоит первый аят цикла, а не аяты прошлого ролика.
      else if (data.template && cycle.settings?.start) t.rows = [{ surah: cycle.settings.start.surah, from: cycle.settings.start.ayah, to: cycle.settings.start.ayah }];
      return t;
    },
    card: () => (tpl ? "" : posts[0] ? cardOf(posts[0]) : `${CARD}none`),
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
    tail: () => (tpl || !cur || !cur.text ? null : tailLines(cur.text, page.tailSec())),
    tailVoiced: () => !tpl && !!cur && !!cur.text && cur.state === "voiced" && !plain(cur),
    tailVoice,
    makeLabel: () => (tpl ? "Одобрить вид" : ""),
    lead: () => (tpl ? (once ? "Вид ролика" : `Вид треда «${cycle.name}»`) : once ? "" : cur ? `№${cur.n}` : ""),
    make,
    built,
    sources,
    /** Выбор страницы поменялся. В шаблоне и под открытым замочком это правка шаблона; свои кадры поста — его содержимое. */
    save(all, leaving) {
      lastPrefs = all;
      if (tpl || !locked) saveTemplate(all, leaving).catch(() => {});
      if (!tpl && !locked && cur) {
        const now = JSON.stringify(all.picked || []);
        if (now !== JSON.stringify(cur.picked || [])) { cur.picked = all.picked || []; put(`/factory/posts/${cur.id}`, { picked: cur.picked }).catch(() => {}); }
      }
    },
    /** Экран собран: в ленте встаёт первый пост, появляются замочек и кнопки. */
    mounted() {
      if (tpl) { $("app").classList.add("fz-tpl"); webBack(); page.screen()?.layout(); return; }
      buildDock();
      showVoiceLine();
      show(posts[0] || null);
      watch();
      // Кадры по теме вида шаблона — только картинка соседних карточек ленты; в ролик они сами не встают.
      page.lookShots(page.look()).then((list) => {
        shots = (list || []).filter((x) => x && x.url);
        if (shots.length) page.screen()?.frames();
      }).catch(() => {});
    },
  };
}
