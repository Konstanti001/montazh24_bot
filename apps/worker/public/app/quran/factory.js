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
  let posts = data.posts, cur = null, locked = true, shots = [], autoPicked = "", savedTpl = "", pollT = 0;
  const cardOf = (p) => `${CARD}${p.id}`;
  const postOf = (card) => posts.find((p) => cardOf(p) === card) || null;
  const rowsOf = (p) => [{ surah: p.surah, from: p.from, to: p.to }];
  const stateWord = (p) => ({ preparing: "готовится", failed: "не получилось", voiced: "озвучен" })[p.state] || "";
  // Подпись под телефоном короткая (сура и аяты уже стоят в строке наверху): на экране 320 px соседние подписи не сходятся.
  const titleOf = (p) => `Пост ${p.n}${stateWord(p) ? ` · ${stateWord(p)}` : ""}`;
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
    const picked = pickedOf(p);
    autoPicked = p.picked && p.picked.length ? "" : JSON.stringify(picked);
    page.setPost({ rows: rowsOf(p), text: p.text, picked, name: `${cycle.name} №${p.n}` });
  }
  function paintDock() {
    if (!dock) return;
    const app = $("app");
    app.classList.toggle("fz-locked", locked);
    $("fzLock").innerHTML = locked ? LOCK : UNLOCK;
    $("fzLock").setAttribute("aria-label", locked ? "Замочек закрыт. Открыть настройки шаблона" : "Замочек открыт. Закрыть настройки");
    $("fzLock").setAttribute("aria-pressed", String(!locked));
    const p = cur, st = p ? p.state : "";
    const note = !p ? (cycle.status === "done" ? "Аяты цикла закончились, все посты проверены" : cycle.counts.preparing || cycle.status === "active" ? "Посты готовятся. Первый появится через несколько минут" : "Цикл на паузе: новые посты не готовятся")
      : st === "preparing" ? "ИИ собирает текст из книг. Обычно это несколько минут" : st === "failed" ? p.error || "Пост не получился" : "";
    dock.querySelector(".fz-note").textContent = note;
    dock.querySelector(".fz-note").classList.toggle("hidden", !note || !locked);
    const ready = !!p && (st === "review" || st === "voiced");
    const [bText, bVoice, bMake] = dock.querySelectorAll(".fz-row.lk button");
    bText.disabled = !p;
    bVoice.disabled = !ready || voicing;
    bVoice.textContent = voicing ? "Озвучиваю…" : player ? "Стоп" : st === "voiced" ? "Послушать" : "Озвучить";
    bMake.disabled = st !== "voiced" || page.building();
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
    back.type = "button"; back.className = "gbtn fz-back"; back.setAttribute("aria-label", "К циклу"); back.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    back.onclick = home; $("hdr").before(back);
  }
  function buildDock() {
    const app = $("app");
    app.classList.add("fz");
    const lock = document.createElement("button");
    lock.type = "button"; lock.id = "fzLock"; lock.className = "gbtn";
    $("menuBtn").after(lock);
    lock.onclick = () => { locked = !locked; if (locked) page.screen()?.closePlate(); paintDock(); page.screen()?.layout(); };
    webBack();
    dock = document.createElement("div");
    dock.className = "fz-dock";
    dock.innerHTML = `<div class="fz-note hidden" role="status"></div>`
      + `<div class="fz-row lk"><button type="button" class="gl" data-a="text">Текст</button><button type="button" class="gl" data-a="voice">Озвучить</button><button type="button" class="make" data-a="make"><i></i><span>Смонтировать</span></button></div>`
      + `<div class="fz-row un"><button type="button" class="gl" data-a="look">Сменить вид</button><button type="button" class="make" data-a="lock"><span>Готово</span></button></div>`;
    $("dock").querySelector(".go").after(dock);
    dock.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b || b.disabled) return;
      const a = b.dataset.a;
      if (a === "text") openText();
      else if (a === "voice") voice();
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

  // ---------- «Текст»: описание поста шторкой снизу ----------
  function openText() {
    const p = cur; if (!p) return;
    page.screen().pause();
    const max = cycle.settings.maxChars, ok = p.state === "review" || p.state === "voiced";
    const words = p.parts.filter((x) => x.word).map((x) => `<div class="fz-word"><b lang="ar" dir="rtl">${esc(x.word)}</b><span>${esc(x.book)} · аят ${esc(x.k.split(":")[1])}</span></div>`).join("");
    // «Суть и доводы» (Mi 2026-12-20): видно, чьими словами дана суть аятов; остальное — доводы. В связке бывает
    // несколько тем: у каждой своя суть и свои доводы.
    const points = [...new Set(p.parts.filter((x) => x.point).map((x) => x.book))];
    const themes = new Set(p.parts.map((x) => x.g || 1)).size;
    const sh = page.screen().sheet("Текст поста", `№${p.n} · ${p.title}`,
      (p.state === "failed" ? `<div class="os-note fz-err">${esc(p.error || "Пост не получился")}</div>` : p.state === "preparing" ? `<div class="os-note">ИИ собирает текст из книг. Обычно это несколько минут.</div>` : "")
      + `<textarea class="fz-text" maxlength="6000" aria-label="Текст тафсира, который прочитает диктор"${ok ? "" : " disabled"}>${esc(p.text)}</textarea>`
      + `<div class="fz-meta"></div>`
      + (points.length ? `<div class="os-note">${themes > 1 ? `В связке ${themes} темы: у каждой сначала суть (${esc(points.join(", "))}), дальше доводы.` : `Сначала суть аятов (${esc(points.join(", "))}), дальше доводы.`}</div>` : "")
      + (words ? `<div class="os-sec">Разбор слов</div><div class="fz-words">${words}</div>` : "")
      + `<div class="os-sec">Пост</div><div class="os-grp">`
      + `<label class="li"><span class="nm" style="flex:none">Пожелание</span><input type="text" maxlength="200" placeholder="короче, больше про слово…" aria-label="Пожелание для ИИ" /></label>`
      + `<button type="button" class="li" data-a="redo"><span class="nm">Собрать текст заново</span></button>`
      + `<button type="button" class="li" data-a="skip"><span class="nm" style="color:#FF6961">Пропустить этот пост</span></button></div>`
      + `<div class="os-note">Текст читает диктор после аятов, а на экране он идёт строками: их видно, если довести полоску времени до золотого хвоста. Правка шрифта и места текста — под замочком, она меняет все посты.</div>`, true);
    const ta = sh.body.querySelector("textarea"), meta = sh.body.querySelector(".fz-meta");
    const paint = () => {
      const n = ta.value.trim().length;
      meta.textContent = `${n.toLocaleString("ru")} из ${max.toLocaleString("ru")} знаков${n ? ` · ≈ ${fmtSec(n / 14)}` : ""}`;
      meta.classList.toggle("over", n > max);
    };
    paint();
    let t = 0;
    const save = () => {
      const text = ta.value.replace(/\r/g, "").trim();
      if (!ok || !text || text === p.text) return;
      put(`/factory/posts/${p.id}`, { text }).then((r) => { Object.assign(p, r); paintDock(); }).catch((e) => page.toast(e.message));
      p.text = text;
      if (cur === p) { stopVoice(); page.setText(text); page.screen().refreshTL(false); }
    };
    ta.addEventListener("input", () => { paint(); clearTimeout(t); t = setTimeout(save, 900); });
    ta.addEventListener("blur", () => { clearTimeout(t); save(); });
    sh.body.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-a]"); if (!b) return;
      clearTimeout(t);
      if (b.dataset.a === "redo") {
        const wish = sh.body.querySelector('input[type="text"]').value.trim();
        api(`/factory/posts/${p.id}/redo`, { method: "POST", body: JSON.stringify({ wish }) }).then(() => { sh.close(); page.toast("Собираю текст заново. Пост вернётся в ленту через несколько минут"); return refresh(); }).catch((err) => page.toast(err.message));
      } else if (b.dataset.a === "skip") {
        page.screen().ask("Пропустить пост?", "Он уйдёт из ленты, цикл пойдёт дальше. Вернуть его можно на странице цикла.", [["Отмена"], ["Пропустить", () => {
          put(`/factory/posts/${p.id}`, { state: "skipped" }).then(() => { sh.close(); drop(p); }).catch((err) => page.toast(err.message));
        }]]);
      }
    });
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
  async function voice() {
    const p = cur; if (!p) return;
    if (player) { stopVoice(); return; }
    page.screen().pause();
    voicing = true; paintDock();
    try {
      const r = await page.voice(p.text);
      if (p.state === "review") Object.assign(p, await put(`/factory/posts/${p.id}`, { state: "voiced" }));
      voicing = false;
      if (cur === p) playParts(r.parts || [], r.rate);
    } catch (e) { page.toast(e.message || "Не получилось озвучить"); }
    voicing = false; paintDock();
  }
  let building = null;
  function make() {
    // Шаблон: кнопка внизу одобряет вид и ведёт к настройкам цикла.
    if (tpl) { approve(); return; }
    const p = cur; if (!p || p.state !== "voiced" || page.building()) return;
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
      if (!tpl) Object.assign(t, { tafsirOn: true, tafsirMode: "quotes", tafsirShow: true, tafsirVoice: "tts", output: "reel" });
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
    makeLabel: () => (tpl ? "Одобрить вид" : ""),
    lead: () => (tpl ? `Вид цикла «${cycle.name}»` : cur ? `№${cur.n}` : ""),
    make,
    built,
    /** Выбор страницы поменялся. В шаблоне и под открытым замочком это правка шаблона; свои кадры поста — его содержимое. */
    save(all, leaving) {
      lastPrefs = all;
      if (tpl || !locked) saveTemplate(all, leaving).catch(() => {});
      if (!tpl && !locked && cur) {
        const now = JSON.stringify(all.picked || []);
        if (now !== autoPicked && now !== JSON.stringify(cur.picked || [])) { cur.picked = all.picked || []; autoPicked = ""; put(`/factory/posts/${cur.id}`, { picked: cur.picked }).catch(() => {}); }
      }
    },
    /** Экран собран: в ленте встаёт первый пост, появляются замочек и кнопки. */
    mounted() {
      if (tpl) { $("app").classList.add("fz-tpl"); webBack(); page.screen()?.layout(); return; }
      buildDock();
      show(posts[0] || null);
      watch();
      // Кадры по теме вида шаблона: у каждого поста свои, по одному на аят.
      page.lookShots(page.look()).then((list) => {
        shots = (list || []).filter((x) => x && x.url);
        if (!shots.length) return;
        if (cur && !(cur.picked && cur.picked.length)) { const picked = pickedOf(cur); autoPicked = JSON.stringify(picked); page.setPicked(picked); }
        page.screen()?.frames();
      }).catch(() => {});
    },
  };
}
