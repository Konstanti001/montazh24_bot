// «Библиотека тафсиров» (Mi 2026-12-22): «вводишь тему, пишешь, допустим, Адам, и уже выдаётся»; «вводим аят, связку,
// нажимаем раздел фикх — что учёные из этого аята вывели… есть ли там что-то по фикху или нету». Ищет код на сервере
// (api/library.ts), без нейросети. Арабские книги просматриваются одна за другой своими скриптами; ИИ зовёт только кнопка
// «Перевести» у арабского места, и перевод остаётся в библиотеке навсегда.
import { initTelegramWindow } from "../tgwindow.js";
import { goPage, setPageBack } from "../backstack.js";
import { authHeader, webLogin, webReady } from "../webpass.js";

const tg = window.Telegram?.WebApp;
initTelegramWindow(tg);
const $ = (id) => document.getElementById(id);
const root = $("lb"), field = $("lbQ");
const q0 = new URLSearchParams(location.search);
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
// Арабские слова внутри русской строки — отдельным островком: иначе кавычки и скобки вокруг них переворачиваются.
const AR_RUN = /[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]+(?:[\s\u200c]+[\u0600-\u06FF\uFB50-\uFDFF\uFE70-\uFEFF]+)*/g;
const escAr = (t) => esc(t).replace(AR_RUN, (m) => (m === "ﷺ" || m === "ﷻ" ? m : `<bdi dir="rtl" lang="ar">${m}</bdi>`));
/** Короткое слово не остаётся одно в конце строки, тире не начинает её; **главное слово** вычитанного места жирное. */
const rich = (t) => escAr(t.replace(/(^|[\s(«„*])([а-яё]{1,2}|для|или|над|под|при|без|что|как) (?=\S)/giu, "$1$2\u00a0").replace(/([\s\u00a0(«„*])([а-яё]{1,2}) (?=\S)/giu, "$1$2\u00a0").replace(/ (?=[—ﷺ])/g, "\u00a0").replace(/([а-яё])-(?=[а-яё])/gi, "$1\u2011")).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>");
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
/** «Аль-Бакара» не рвётся по дефису. */
const name = (t) => esc(t).replace(/([а-яё])-(?=[а-яё])/gi, "$1\u2011").replace(/\(ум\. (\d+) г\. х\.\)/g, "(ум.\u00a0$1\u00a0г.\u00a0х.)");
const many = (n, one, few, lots) => { const d = n % 10, h = n % 100; return `${n.toLocaleString("ru-RU")}\u00a0${d === 1 && h !== 11 ? one : d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : lots}`; };
const places = (n) => many(n, "место", "места", "мест");
const buzz = () => { try { tg?.HapticFeedback?.selectionChanged?.(); } catch { /* старый Telegram */ } };
let toastT = 0;
function toast(text) { const t = $("fzToast"); t.textContent = text; t.classList.add("in"); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("in"), 3200); }

const ERR = {
  unauthorized: "Вход не выполнен. Напишите боту /zavod и откройте ссылку из его ответа.", forbidden: "Этот раздел открыт только владельцу бота.",
  no_ai: "Нет ключа ИИ: перевести нечем.", refused: "ИИ отказался переводить это место.", translate_too_long: "Место слишком длинное для перевода.", not_found: "Это место в книге не нашлось.",
};
async function api(path, opts = {}) {
  await webReady;
  const res = await fetch(`/api/library${path}`, { ...opts, ...(opts.body ? { body: JSON.stringify(opts.body) } : {}), headers: { "Content-Type": "application/json", "X-Telegram-Init-Data": authHeader() } });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(ERR[j.error] || "Не получилось. Попробуйте ещё раз."); e.code = j.error; throw e; }
  return j;
}

// ---------- что спрошено ----------
let M = null; // разделы, темы, книги
const S = { q: q0.get("q") || "", section: q0.get("section") || "", theme: q0.get("theme") || "" };
let R = null; // ответ поиска
let turn = 0; // номер вопроса: ответ на прошлый вопрос не рисуется поверх нового
const themeTitle = new Map(), bookOf = new Map();
const query = (extra = {}) => new URLSearchParams(Object.entries({ q: S.q, section: S.theme ? "" : S.section, theme: S.theme, ...extra }).filter(([, v]) => v !== "" && v != null)).toString();
const remember = () => { const u = new URLSearchParams(Object.entries({ from: q0.get("from") || "", ...S }).filter(([, v]) => v)); history.replaceState(null, "", u.size ? `?${u}` : location.pathname); };
const sectionNow = () => R?.section || S.section || (R?.theme || S.theme ? M.sections.find((s) => s.themes.some((t) => t.id === (R?.theme || S.theme)))?.id : "") || "";

function paintChips() {
  const counts = R?.themes ?? null, sec = sectionNow(), th = R?.theme || S.theme;
  const asked = Boolean(S.q);
  // Сколько мест у раздела, точно не сказать (одно место бывает в двух темах), поэтому числа стоят только у тем.
  const has = (s) => !counts || !asked || s.themes.some((t) => counts[t.id]);
  $("lbSec").innerHTML = `<button type="button" data-sec="" class="${sec ? "" : "on"}" aria-pressed="${!sec}">Все</button>`
    + M.sections.map((s) => `<button type="button" data-sec="${s.id}" class="${s.id === sec ? "on" : ""}" aria-pressed="${s.id === sec}">${esc(s.title)}</button>`).join("");
  const cur = M.sections.find((s) => s.id === sec);
  // Раздел без вопроса: темы стоят строками на странице, второй раз капсулами их не показываем.
  const list = cur && has(cur) && (asked || th) ? cur.themes.filter((t) => !counts || counts[t.id] || t.id === th).sort((a, b) => (counts ? (counts[b.id] ?? 0) - (counts[a.id] ?? 0) : 0)) : [];
  $("lbThemes").innerHTML = list.length > 1 || th ? list.map((t) => `<button type="button" data-th="${t.id}" class="${t.id === th ? "on" : ""}" aria-pressed="${t.id === th}">${esc(t.title)}${counts?.[t.id] ? `<i>${counts[t.id].toLocaleString("ru-RU")}</i>` : ""}</button>`).join("") : "";
  $("lbSec").querySelector(".on")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  for (const b of $("lbSec").children) b.onclick = () => { buzz(); dropGenre(); S.section = b.dataset.sec; S.theme = ""; ask(); };
  for (const b of $("lbThemes").children) b.onclick = () => { buzz(); const on = b.dataset.th === th; dropGenre(); S.section = sec; S.theme = on ? "" : b.dataset.th; ask(); };
}
/** «73:1–5 фикх»: раздел назван словом. Нажали другой — слово из вопроса убирается, иначе оно спорит с кнопкой. */
function dropGenre() {
  if (!R || !(R.section || R.theme) || S.section || S.theme || !R.rest) return;
  S.q = R.rest; field.value = S.q; $("lbClear").hidden = !S.q;
}

// ---------- карточка места ----------
const GRADE = { sahih: '<span class="ok">достоверный</span>', hasan: '<span class="ok">хороший</span>', weak: '<span class="warn">слабый</span>' };
function card(p, { ayah = true } = {}) {
  const [main, ...rest] = p.themes.map((t) => themeTitle.get(t)).filter(Boolean);
  const from = [`<b>${name(p.title)}</b>${p.name && p.name !== p.title ? `, «${name(p.name)}»` : ""}`,
    p.who?.length ? `слова: ${name(p.who.slice(0, 4).join(", "))}` : "",
    p.refs?.length ? `хадис: ${name(p.refs.join(", "))}${p.grade ? `, ${GRADE[p.grade]}` : ""}` : p.grade ? `хадис: ${GRADE[p.grade]}` : "",
    p.own ? "вывод самого автора" : "", p.israil ? '<span class="warn">из преданий людей Писания</span>' : ""].filter(Boolean).join("<br>");
  const word = p.word && !(p.paras ?? []).some((t) => t.startsWith(p.word)) ? `<div class="wd" dir="rtl" lang="ar">${esc(p.word)}</div>` : "";
  return `<article class="pc" data-id="${esc(p.id ?? "")}"><div class="tp"><b>${esc(main ?? "")}${rest.length ? `<span> · ${esc(rest.slice(0, p.read ? 1 : 2).join(" · "))}</span>` : ""}</b>${ayah ? `<button type="button" data-at="${esc(p.key)}" aria-label="Все места к аятам ${esc(p.ref)}">${esc(p.key)}</button>` : ""}</div>`
    + word
    + (p.stamp ? `<div class="st"><p>${rich(p.stamp)}${p.by ? `<small>${name(cap(p.by))}</small>` : ""}</p><button type="button" data-stamp aria-label="Скопировать короткую фразу"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M15 6V5.5A2.5 2.5 0 0 0 12.5 3h-7A2.5 2.5 0 0 0 3 5.5v7A2.5 2.5 0 0 0 5.5 15H6"/></svg></button></div>` : "")
    + (p.paras?.length ? `<div class="tx">${p.paras.map((t) => `<p>${rich(t)}</p>`).join("")}</div>` : "")
    + (p.ar ? `<div class="ar" dir="rtl" lang="ar"${p.paras?.length ? " hidden" : ""}>${esc(p.ar)}</div>` : "")
    + (p.why ? `<p class="why">${escAr(p.why)}</p>` : "")
    + `<div class="from">${from}</div>`
    + `<div class="act"><button type="button" data-more hidden>Читать дальше</button>`
    + (p.paras?.length ? `${p.ar ? '<button type="button" data-ar>Оригинал</button>' : ""}<button type="button" data-copy>Копировать</button>` : p.start != null ? '<button type="button" data-tr>Перевести</button>' : "")
    + `</div></article>`;
}
/** Кнопки карточек: одна карточка — один объект места. */
function wire(box, list) {
  const els = [...box.querySelectorAll(":scope > .pc, :scope .pcs > .pc")].filter((x) => !x.wired);
  els.forEach((el, i) => { const p = list[i]; if (p) { el.wired = true; one(el, p); } });
}
function one(el, p) {
  const body = el.querySelector(p.paras?.length ? ".tx" : ".ar"), more = el.querySelector("[data-more]");
  // Длинное место свёрнуто примерно до двенадцати строк, чтобы ответ можно было просмотреть глазами.
  if (body && body.scrollHeight > 400) { body.classList.add("cut"); more.hidden = false; }
  more.onclick = () => { const cut = body.classList.toggle("cut"); more.textContent = cut ? "Читать дальше" : "Свернуть"; if (cut) el.scrollIntoView({ block: "nearest" }); };
  const at = el.querySelector("[data-at]");
  if (at) at.onclick = () => { buzz(); set(p.key.replace("–", "-")); };
  const ar = el.querySelector("[data-ar]");
  if (ar) ar.onclick = () => { const x = el.querySelector(".ar"); x.hidden = !x.hidden; ar.textContent = x.hidden ? "Оригинал" : "Скрыть оригинал"; };
  const take = async (text, done) => { try { await navigator.clipboard.writeText(text); toast(done); } catch { toast("Не получилось скопировать. Выделите текст пальцем."); } };
  const copy = el.querySelector("[data-copy]");
  if (copy) copy.onclick = () => take(`${p.paras.join("\n\n").replace(/\*\*/g, "")}\n\n${p.title}${p.name && p.name !== p.title ? `, «${p.name}»` : ""}, ${p.ref}`, "Скопировано");
  const stamp = el.querySelector("[data-stamp]");
  if (stamp) stamp.onclick = () => { buzz(); take(p.by ? `${p.stamp}\n${cap(p.by)}` : p.stamp, "Короткая фраза скопирована"); };
  const tr = el.querySelector("[data-tr]");
  if (tr) tr.onclick = async () => {
    tr.disabled = true; tr.textContent = "Перевожу…";
    try {
      const r = await api("/translate", { method: "POST", body: { book: p.book, surah: p.surah, ayah: p.ayah, file: p.file, start: p.start, end: p.end } });
      Object.assign(p, r, { start: null });
      const box = document.createElement("div"); box.innerHTML = card(p);
      const next = box.firstElementChild; el.replaceWith(next); one(next, p);
      toast("Сохранено в библиотеке");
    } catch (e) { tr.disabled = false; tr.textContent = "Перевести"; toast(e.message); }
  };
}

// ---------- арабские книги ----------
/** Что уже просмотрено: вопрос → книга → места. Вернулись к разделу — ответ сразу. */
const seen = new Map();
async function scan(my) {
  const at = R.at, box = $("lbBooks");
  if (!at || !box) return;
  const books = M.books.filter((b) => b.lang !== "ru"), key = `${at.surah}:${at.from}-${at.to}|${R.section || S.section}|${R.theme || S.theme}`;
  if (!seen.has(key)) seen.set(key, new Map());
  const got = seen.get(key), what = R.theme || S.theme ? `theme=${R.theme || S.theme}` : `section=${sectionNow()}`;
  const paint = () => {
    if (my !== turn) return;
    const done = got.size, found = books.filter((b) => got.get(b.id)?.places?.length), none = books.filter((b) => got.get(b.id) && !got.get(b.id).error && !got.get(b.id).places.length), bad = books.filter((b) => got.get(b.id)?.error);
    const open = new Set([...box.querySelectorAll('[aria-expanded="true"]')].map((x) => x.dataset.book));
    const head = done < books.length ? `Просматриваю книги: ${done} из ${books.length}` : found.length ? `Есть в ${many(found.length, "книге", "книгах", "книгах")} из ${books.length}. Текст пока арабский, нужное место можно перевести.` : "Ни в одной арабской книге к этим аятам такого не нашлось.";
    // Раскрытая книга не перерисовывается: в ней уже могут читать или ждать перевода.
    if (open.size && box.querySelector(".cnt")) box.querySelector(".cnt").textContent = head;
    else {
      box.innerHTML = `<div class="sec">Арабские тафсиры</div><div class="cnt" style="padding-top:0">${esc(head)}</div>${done < books.length ? `<div class="bar"><i style="width:${Math.round((done / books.length) * 100)}%"></i></div>` : ""}`
        + (found.length ? `<div class="grp" style="margin-top:12px">${found.map((b) => `<button type="button" class="li" data-book="${b.id}" aria-expanded="false"><span class="nm">${name(b.title)}<small>${name(b.author)}</small></span><span class="bk-n">${got.get(b.id).places.length}</span><i class="chev"></i></button>`).join("")}</div>` : "")
        + (done === books.length && none.length ? `<p class="note">Просмотрены, об этом не нашлось: ${name(none.map((b) => b.title).join(", "))}.</p>` : "")
        + (done === books.length && bad.length ? `<p class="note">Не открылись: ${name(bad.map((b) => b.title).join(", "))}.</p><button type="button" class="gl" id="lbAgain">Попробовать ещё раз</button>` : "");
      for (const b of box.querySelectorAll("[data-book]")) b.onclick = () => toggleBook(b, got.get(b.dataset.book).places);
      if ($("lbAgain")) $("lbAgain").onclick = () => { for (const b of bad) got.delete(b.id); void scan(my); };
    }
  };
  const left = books.filter((b) => !got.has(b.id));
  paint();
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let b = left.shift(); b && my === turn; b = left.shift()) {
      try { const r = await api(`/scan?book=${b.id}&surah=${at.surah}&from=${at.from}&to=${at.to}&${what}`); got.set(b.id, { places: r.places.map((p) => ({ ...p, book: b.id, title: b.title, name: b.name })) }); }
      catch { got.set(b.id, { places: [], error: true }); }
      paint();
    }
  }));
}
const FIRST = 5;
function toggleBook(btn, list) {
  const on = btn.getAttribute("aria-expanded") !== "true";
  btn.setAttribute("aria-expanded", String(on));
  if (!on) { btn.nextElementSibling?.classList.contains("inbk") && btn.nextElementSibling.remove(); return; }
  const box = document.createElement("div"); box.className = "inbk"; box.innerHTML = '<div class="pcs"></div>';
  btn.after(box);
  const pcs = box.firstElementChild;
  let shown = 0;
  const add = () => {
    const part = list.slice(shown, shown + FIRST); shown += part.length;
    pcs.insertAdjacentHTML("beforeend", part.map((p) => card(p)).join(""));
    wire(box, part);
    box.querySelector(".gl")?.remove();
    if (shown < list.length) { box.insertAdjacentHTML("beforeend", `<button type="button" class="gl">Ещё ${Math.min(FIRST, list.length - shown)} из ${list.length - shown}</button>`); box.querySelector(".gl").onclick = add; }
  };
  add();
}

// ---------- ответ ----------
const EXAMPLES = [["Адам", "тема"], ["2:228-232 фикх", "аяты и раздел"], ["хадис о терпении", "вид текста и тема"], ["قَوْلًا ثَقِيلًا", "слова аята"]];
function home() {
  const c = M.counts;
  root.innerHTML = `<p class="cnt">${c.places ? `В библиотеке ${places(c.places)}${c.read ? `, вычитано ${c.read.toLocaleString("ru-RU")}` : ""}.` : "Библиотека только наполняется."}${M.filled < 100 ? ` Сейчас она наполняется сама: готово ${M.filled} %.` : ""} Поиск бесплатный: ищет программа, а не нейросеть.</p>`
    + (c.read ? `<div class="sec">Вычитано</div><p class="note top">Прочитано по-арабски и переведено целыми мыслями. У каждой есть короткая фраза для подписи под аятом.</p><div class="grp">${M.read.map((r) => `<button type="button" class="li" data-read="${r.q}"><span class="nm">${name(r.name)}${r.part ? `<small>${r.part}</small>` : ""}</span><span class="val">${r.places}</span><i class="chev"></i></button>`).join("")}</div>` : "")
    + `<div class="sec">Например</div><div class="grp">${EXAMPLES.map(([t, w], i) => `<button type="button" class="li" data-ex="${i}"><span class="nm">${escAr(t)}</span><span class="val">${esc(w)}</span></button>`).join("")}</div>`
    + `<p class="note">Введите аят или несколько подряд и нажмите раздел: бот покажет, что об этом сказано в русских книгах, и просмотрит все арабские.</p>`;
  for (const b of root.querySelectorAll("[data-ex]")) b.onclick = () => set(EXAMPLES[b.dataset.ex][0]);
  for (const b of root.querySelectorAll("[data-read]")) b.onclick = () => { buzz(); set(b.dataset.read); };
}
/** Нажат раздел, а вопроса ещё нет: не вся библиотека подряд, а темы раздела. */
function shelf() {
  const s = M.sections.find((x) => x.id === S.section), list = s.themes.filter((t) => M.counts.themes[t.id]).sort((a, b) => M.counts.themes[b.id] - M.counts.themes[a.id]);
  root.innerHTML = `<p class="cnt">Введите аят или слово, и останется только раздел «${esc(s.title)}». Или выберите тему, чтобы посмотреть её по порядку Корана.</p>`
    + (list.length ? `<div class="grp">${list.map((t) => `<button type="button" class="li" data-shelf="${t.id}"><span class="nm">${esc(t.title)}</span><span class="val">${M.counts.themes[t.id].toLocaleString("ru-RU")}</span><i class="chev"></i></button>`).join("")}</div>` : `<p class="note">В этом разделе пока пусто.</p>`);
  for (const b of root.querySelectorAll("[data-shelf]")) b.onclick = () => { buzz(); S.theme = b.dataset.shelf; scrollTo(0, 0); ask(); };
}
function paint(my) {
  const at = R.at, sec = sectionNow(), th = R.theme || S.theme;
  const about = th ? themeTitle.get(th) : sec ? M.sections.find((s) => s.id === sec)?.title : "";
  const canScan = Boolean(at && (sec || th) && !R.words);
  let html = "";
  if (R.topics?.length) html += `<div class="sec">Темы Корана</div><div class="grp">${R.topics.map((t, i) => `<button type="button" class="li" data-topic="${i}"><span class="nm">${esc(t.name)}<small>${name(t.ref)}</small></span><i class="chev"></i></button>`).join("")}</div>`;
  const where = [at ? name(at.ref) : "", about ? esc(about) : ""].filter(Boolean).join(", "), rest = R.total - R.read;
  html += `<div class="${R.topics?.length ? "sec" : "cnt"}">${R.read ? `${where ? `${where}: вычитано` : "Вычитано"} ${places(R.read)}` : R.total ? `${where ? `${where}: ` : ""}${places(R.total)}${canScan ? " в русских книгах и переводах" : ""}` : canScan ? `${where}: в русских книгах и переводах об этом нет` : "Ничего не нашлось"}${R.total && !R.words && !at ? ", по порядку Корана" : ""}</div>`;
  if (!R.read && R.total) html += `<p class="note top">${RAW}</p>`;
  if (R.loose) html += `<p class="note" style="padding:0 4px 10px">Всех слов вместе нигде нет, показаны места с частью слов.</p>`;
  if (!R.total && !canScan) html += `<p class="note" style="padding-top:0">Попробуйте другое слово${S.section || S.theme ? " или раздел «Все»" : ""}. Аяты пишутся так: 73:1-5 или «Аль-Бакара 255».</p>`;
  html += `<div id="lbCards"></div><div id="lbMore"></div>`;
  if (R.read && rest) html += `<div class="sec">Ещё не вычитано</div><p class="note top">${RAW}</p><div id="lbRest"></div><div id="lbRestMore"><button type="button" class="gl">Показать ${places(rest)}</button></div>`;
  if (canScan) html += at.to - at.from >= M.scanAyahs ? `<p class="note" style="padding-top:16px">Чтобы просмотреть и арабские тафсиры, выберите не больше ${M.scanAyahs} аятов.</p>` : `<div id="lbBooks"></div>`;
  else if (at && !R.words) html += `<p class="note" style="padding-top:16px">Нажмите раздел выше, например «Фикх»: бот просмотрит и ${many(M.books.filter((b) => b.lang !== "ru").length, "арабскую книгу", "арабские книги", "арабских книг")}.</p>`;
  root.innerHTML = html;
  for (const b of root.querySelectorAll("[data-topic]")) b.onclick = () => set(R.topics[b.dataset.topic].q);
  const first = R.read || R.total;
  feed($("lbCards"), $("lbMore"), 0, first)(R.cards.slice(0, first));
  if ($("lbRestMore")) feed($("lbRest"), $("lbRestMore"), R.read, rest);
  if (canScan && $("lbBooks")) void scan(my);
}
const RAW = "Эти места бот нарезал из книг сам: встречаются обрывки и ошибки распознавания.";
/**
 * Лента мест: `skip` мест ответа стоит раньше неё, `total` — сколько в ней самой. Кнопка под лентой приносит следующие.
 * В вопросе об аятах места идут по аятам, под именем аята и его темы.
 */
function feed(box, more, skip, total) {
  const my = turn;
  let last = "", shown = 0;
  const next = (b) => {
    if (b) b.onclick = async () => {
      b.disabled = true;
      try { const r = await api(`/search?${query({ offset: skip + shown })}`); if (my === turn) add(r.cards.slice(0, total - shown)); } catch (e) { b.disabled = false; toast(e.message); }
    };
  };
  const add = (list) => {
    for (const p of list) {
      if (R.at && p.key !== last) { last = p.key; box.insertAdjacentHTML("beforeend", `<div class="day">${name(p.ref)}${p.topic ? `<small>${esc(p.topic)}</small>` : ""}</div>`); }
      box.insertAdjacentHTML("beforeend", card(p, { ayah: !R.at }));
    }
    wire(box, list);
    shown += list.length;
    more.innerHTML = shown < total ? `<button type="button" class="gl">Показать ещё (осталось ${(total - shown).toLocaleString("ru-RU")})</button>` : "";
    next(more.firstElementChild);
  };
  next(more.firstElementChild);
  return add;
}
async function ask() {
  const my = ++turn;
  remember();
  if (!S.q && !S.section && !S.theme) { R = null; paintChips(); return home(); }
  if (!S.q && !S.theme) { R = null; paintChips(); return shelf(); }
  if (R) R = { ...R, section: undefined, theme: undefined };
  paintChips();
  const wait = setTimeout(() => { if (my === turn) root.innerHTML = '<div class="load"><i></i></div>'; }, 250);
  try {
    const r = await api(`/search?${query()}`);
    if (my !== turn) return;
    R = r; clearTimeout(wait); paintChips(); paint(my);
  } catch (e) { clearTimeout(wait); if (my === turn) root.innerHTML = `<p class="empty">${esc(e.message)}</p>`; }
}
/** Новый вопрос с начала (пример, тема Корана, аят карточки). */
function set(text) { S.q = text; S.section = ""; S.theme = ""; R = null; field.value = text; $("lbClear").hidden = !text; scrollTo(0, 0); ask(); }

let typing = 0;
field.addEventListener("input", () => {
  $("lbClear").hidden = !field.value;
  clearTimeout(typing);
  typing = setTimeout(() => { const v = field.value.trim(); if (v !== S.q && (v.length !== 1)) { S.q = v; ask(); } }, 450);
});
$("lbForm").addEventListener("submit", (e) => { e.preventDefault(); clearTimeout(typing); field.blur(); if (field.value.trim() !== S.q) { S.q = field.value.trim(); ask(); } });
$("lbClear").onclick = () => { set(""); field.focus(); };

// ---------- открытие ----------
async function start() {
  await webReady;
  setPageBack(() => goPage(q0.get("from") === "quran" ? "/app/quran/" : "/app/factory/"));
  root.innerHTML = '<div class="load"><i></i></div>';
  try {
    M = await api("/meta");
    for (const s of M.sections) for (const t of s.themes) themeTitle.set(t.id, t.title);
    for (const b of M.books) bookOf.set(b.id, b);
    field.value = S.q; $("lbClear").hidden = !S.q;
    await ask();
  } catch (e) {
    if (e.code === "unauthorized" && !tg?.initData) return showLogin();
    root.innerHTML = `<p class="empty">${esc(e.message)}</p>`;
  }
}
/** Браузер без Telegram: вход по ссылке из бота, как в «Контент-заводе». */
function showLogin() {
  setPageBack(null);
  $("lbForm").hidden = true;
  root.innerHTML = `<p class="lead">Чтобы войти, напишите боту /zavod, нажмите «Ссылка для браузера» и вставьте её сюда. Ссылка действует 10 минут, вход запоминается на 30 дней.</p>`
    + `<div class="grp"><label class="li"><span class="nm" style="flex:none">Ссылка</span><input id="lnk" type="text" inputmode="url" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="вставьте ссылку из бота" aria-label="Ссылка из бота" /></label></div>`
    + `<button type="button" id="enter" class="make">Войти</button>`;
  $("enter").onclick = async () => {
    $("enter").disabled = true;
    if (await webLogin($("lnk").value)) { $("lbForm").hidden = false; return start(); }
    $("enter").disabled = false; toast("Ссылка не подошла. Возьмите в боте новую: она действует 10 минут.");
  };
}
start();
