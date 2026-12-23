// «Текст для диктора» (Mi 2026-12-23): «нужно сделать предпросмотр, где можно либо редактировать вручную, либо нажать
// кнопочку, чтобы нейросеть прошлась по тексту и его переделала таким образом, чтобы диктор его правильно читал».
//
// Страница поверх тафсира, «Ролика» и ленты «Контент-завода». Текст стоит крупно, как его прочитает диктор: ударения
// золотом, пометки интонации капсулами. Нажали на слово — снизу панель: ударная гласная, интонация предложения или
// абзаца, пауза, «Убрать слово», прослушать одно предложение. «Править» — обычное поле с теми же знаками на кнопках.
// Обычный текст (для кадра, паспорта и сноски) не меняется: подготовленный хранится рядом, правила — shared/say.ts.
import { pushBack } from "../backstack.js";
import { MIC, readFree, STOP as SQUARE } from "./say.js?v=20261223prep";

const STRESS = "\u0301";
const VOWEL = /[аеёиоуыэюя]/i;
const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const END = /[.!?…؟۔]/;
const low = (s) => s.toLowerCase().replaceAll(STRESS, "").replace(/ё/g, "е").trim();

/**
 * Текст по строкам, фразам и словам, с местами в исходной строке. Фраза — предложение; прямая речь после двоеточия и всё,
 * что стоит после пометки, — своя фраза: ей ставится своя интонация. `sent` — номер предложения, как его режет озвучка
 * (splitSentences): точка, «!», «?» или «…», за которыми пробел или конец строки.
 */
export function parseSay(text, tones, pauses) {
  const T = new Map(tones.map((t) => [low(t), t])), P = new Map(pauses.map((t) => [low(t), t]));
  const lines = [], words = [], units = [];
  let sent = 0, at = 0;
  for (const raw of text.split("\n")) {
    const line = { a: at, b: at + raw.length, units: [] };
    let u = null, quote = false, last = "";
    const open = (first) => { quote = false; u = { a: -1, sent, line: lines.length, first, tone: null, words: 0, toks: [] }; line.units.push(u); units.push(u); };
    open(true);
    const re = /\[([^[\]\n]{1,60})\]|[\p{L}\p{M}\p{N}]+(?:-[\p{L}\p{M}\p{N}]+)*|\s+|[^]/gu;
    for (const m of raw.matchAll(re)) {
      const tok = { t: "x", a: at + m.index, b: at + m.index + m[0].length, s: m[0] };
      if (m[1] !== undefined) {
        const k = low(m[1]);
        if (P.has(k)) { tok.t = "pause"; tok.label = P.get(k); u.toks.push(tok); continue; }
        if (T.has(k) || (/^[a-z][a-z ,'-]{1,58}$/.test(k) && /[а-яё]/i.test(text))) {
          if (u.words) open(false);
          tok.t = "tone"; tok.label = T.get(k) || k; u.tone = tok; u.toks.push(tok);
          continue;
        }
        tok.t = "x";
      } else if (/^\s/.test(m[0])) tok.t = "s";
      else if (/^[\p{L}\p{M}\p{N}]/u.test(m[0])) { tok.t = "w"; tok.ar = ARABIC.test(m[0]); }
      if (tok.t === "x" && /[«„“]/.test(tok.s) && last === ":" && u.words) open(false);
      if (tok.t === "x" && /[«„“]/.test(tok.s) && (last === ":" || (u.tone && !u.words))) quote = true;
      if (tok.t !== "s" && u.a < 0) u.a = tok.a;
      if (tok.t === "w" || tok.s.length > 1 && tok.t === "x") { u.words++; if (tok.t === "w") { tok.u = units.length - 1; tok.i = words.length; words.push(tok); } }
      u.toks.push(tok);
      if (tok.t !== "s") last = tok.s;
      const next = raw[m.index + m[0].length];
      if (tok.t === "x" && END.test(tok.s) && (next === undefined || /\s/.test(next)) && u.words) { sent++; open(true); }
      else if (tok.t === "x" && tok.s === "»" && quote) open(false);
    }
    line.units = line.units.filter((x) => x.toks.length);
    lines.push(line);
    at += raw.length + 1;
    sent++;
  }
  return { lines, words, units };
}

/** Обычный текст: без пометок и знаков ударения (то же, что plainSay на сервере). */
export const plainOf = (text, tones, pauses) => parseSay(text, tones, pauses).lines
  .map((l) => l.units.flatMap((u) => u.toks.filter((x) => x.t !== "tone" && x.t !== "pause").map((x) => x.s)).join("").replace(/[ \t]{2,}/g, " ").trim())
  .join("\n").replaceAll(STRESS, "").trim();
/** Интонация фразы: пометка встаёт перед первым словом (или открывающей кавычкой); пустая — убирается. */
export function setTone(text, unit, label) {
  const put = label ? `[${label}] ` : "";
  if (unit.tone) {
    const gap = /^[ \t]*/.exec(text.slice(unit.tone.b))[0].length;
    return text.slice(0, unit.tone.a) + put + text.slice(unit.tone.b + gap);
  }
  return put && unit.a >= 0 ? text.slice(0, unit.a) + put + text.slice(unit.a) : text;
}
/** Чья пометка звучит на этой фразе: своя, иначе последняя раньше в том же предложении (диктор держит её до точки). */
export const toneFrom = (units, u) => units.slice(0, units.indexOf(u) + 1).reverse().find((x) => x.tone && x.sent === u.sent && x.line === u.line) || null;
/** Интонация всего абзаца («куплет»): у каждого его предложения своя пометка, прежние убираются. */
export function setLineTone(text, line, label) {
  let out = text;
  for (const u of [...line.units].reverse()) if (u.tone || (u.first && u.words)) out = setTone(out, u, u.first ? label : "");
  return out;
}
/** Ударение на букву `k` слова (без знака ударения), `null` — убрать. */
export function setStress(text, word, k) {
  const plain = word.s.replaceAll(STRESS, "");
  return text.slice(0, word.a) + (k === null ? plain : plain.slice(0, k + 1) + STRESS + plain.slice(k + 1)) + text.slice(word.b);
}
/** Буквы слова: гласные — места для ударения. У слова с одной гласной и с «ё» ударение и так ясно. */
export function letters(s) {
  const out = [];
  for (const ch of s) { if (ch === STRESS) { if (out.length) out[out.length - 1].on = true; } else out.push({ ch, v: VOWEL.test(ch), on: false }); }
  const n = out.filter((x) => x.v).length;
  return { list: out, free: n > 1 && !/ё/i.test(s) };
}
/** Слово вон, вместе со своим двоеточием, если оно начинало фразу («Третье: он сидел» → «Он сидел», «Ар-Рази: Третье: он
 *  сидел» → «Ар-Рази: он сидел»). */
export function dropWord(text, word, unit) {
  const before = text.slice(0, word.a), after = text.slice(word.b);
  if (/:[ \t]*$/.test(before) && /^[ \t]*:/.test(after)) return before + after.replace(/^[ \t]*:[ \t]*/, "");
  const lead = unit.first && !unit.toks.some((t) => t.t === "w" && t.a < word.a);
  if (!lead) return before.replace(/[ \t]+$/, "") + after;
  const rest = after.replace(/^[:,.)\s—–-]+/, "");
  return before.replace(/\($/, "") + (rest ? rest[0].toUpperCase() + rest.slice(1) : "");
}
/** Пауза после слова: встаёт за его знаками препинания; уже стоит — убирается. */
export function togglePause(text, word, label) {
  const m = /^[,.;:!?…»)"]*/.exec(text.slice(word.b))[0].length, at = word.b + m;
  const has = new RegExp(`^\\s*\\[${label}\\]`, "i").exec(text.slice(at));
  return has ? text.slice(0, at) + text.slice(at + has[0].length) : `${text.slice(0, at)} [${label}]${text.slice(at)}`;
}
export const pausedAfter = (text, word, label) => new RegExp(`^[,.;:!?…»)"]*\\s*\\[${label}\\]`, "i").test(text.slice(word.b));
/** Куда встанет ударение в поле правки: гласная перед курсором, а внутри слова — ближайшая слева. */
export function caretStress(text, at) {
  let i = at;
  while (i > 0 && /[а-яё\u0301]/i.test(text[i - 1])) {
    if (VOWEL.test(text[i - 1])) {
      if (/ё/i.test(text[i - 1])) return null;
      const a = /[а-яё\u0301]*$/i.exec(text.slice(0, i))[0].length, b = /^[а-яё\u0301]*/i.exec(text.slice(i))[0].length;
      const word = text.slice(i - a, i + b), start = i - a, plain = word.replaceAll(STRESS, "");
      const k = text.slice(start, i).replaceAll(STRESS, "").length;
      return { a: start, b: i + b, s: plain.slice(0, k) + STRESS + plain.slice(k), caret: start + k + 1 };
    }
    i--;
  }
  return null;
}
/** Абзацы: ими текст готовится и хранится (тот же разрез, что sayBlocks на сервере). */
export const blocksOf = (text) => text.replace(/\r/g, "").split(/\n[ \t]*\n+/).map((x) => x.trim()).filter(Boolean);

const plural = (n, a, b, c) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c);
const cap = (s) => s[0].toUpperCase() + s.slice(1);
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ic = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const SPARK = ic('<path d="M11 4l1.7 4.6a3 3 0 0 0 1.7 1.7L19 12l-4.6 1.7a3 3 0 0 0-1.7 1.7L11 20l-1.7-4.6a3 3 0 0 0-1.7-1.7L3 12l4.6-1.7a3 3 0 0 0 1.7-1.7zM19 3v4M17 5h4"/>');
const PLAY = ic('<path d="M8 5.5v13l10.5-6.5z"/>'), STOP = ic('<path d="M7 7h10v10H7z"/>'), UNDO = ic('<path d="M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'), CROSS = ic('<path d="M6 6l12 12M18 6L6 18"/>');

/** Что сделано с текстом — словами для владельца. */
export function changesOf(d) {
  const out = [], some = (list) => list.slice(0, 3).map((x) => x.replace(/^[«("]+|[»)":;,.\s]+$/g, "")).filter(Boolean).map((x) => `«${x}»`).join(", ") + (list.length > 3 ? ` и ещё\u00A0${list.length - 3}` : "");
  // Число не отрывается от своего слова.
  const n = (k, ...w) => { if (k) out.push(`${k}\u00A0${plural(k, ...w)}`); };
  if (d.removed.length) out.push(`убрано ${some(d.removed)}`);
  if (d.added.length) out.push(`вписано ${some(d.added)}`);
  n(d.stresses, "ударение", "ударения", "ударений");
  n(d.arabic, "арабское\u00A0слово с\u00A0огласовками", "арабских\u00A0слова с\u00A0огласовками", "арабских\u00A0слов с\u00A0огласовками");
  n(d.tones, "интонация", "интонации", "интонаций");
  n(d.pauses, "пауза", "паузы", "пауз");
  return out;
}

/**
 * Открыть страницу. `o`: api, toast, haptic; `text` — обычный текст тафсира, `state` — что о нём знает сервер, `ref` —
 * аяты словами; `start` — сразу подготовить; `goLabel` («Озвучить», «Собрать ролик» или пусто — тогда просто «Готово»), `onGo` — дальше;
 * `onState(state)` — подготовленный текст поменялся; `hear(text, say)` — диктор читает одно предложение; `secOf(plain)`.
 */
export function openSay(o) {
  const { api, toast, text } = o;
  let st = o.state, say = st.say ?? text, by = st.by, missing = [...(st.missing || [])];
  let sel = null, scope = "s", edit = false, busy = null, tree = null, timer = 0, saving = Promise.resolve(), dirty = false, run = null, closed = false;
  const past = [];
  const root = document.createElement("section");
  root.className = "sy";
  root.setAttribute("role", "dialog"); root.setAttribute("aria-modal", "true"); root.setAttribute("aria-label", "Текст для диктора");
  root.innerHTML = `<div class="tfp-h sy-h"><button type="button" class="tfp-back" data-a="back">Назад</button><b>Текст для диктора</b><button type="button" class="sy-link" data-a="edit">Править</button></div>`
    + `<div class="sy-b"><div class="sy-top"><button type="button" class="sy-free" data-a="free"></button><button type="button" class="sy-ic" data-a="undo" aria-label="Отменить">${UNDO}</button></div><p class="sy-state" aria-live="polite"></p>`
    + `<div class="sy-text"></div><p class="sy-note">Нажмите на слово, чтобы поправить ударение, интонацию или паузу. В кадре будет обычный текст, без ударений и пометок.</p><button type="button" class="sy-link sy-src" data-a="source">Вернуть исходный текст</button></div>`
    + `<div class="sy-e" hidden><div class="sy-bar"></div><textarea class="sy-ta" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label="Текст для диктора"></textarea></div>`
    + `<div class="sy-pan" hidden></div>`
    + `<div class="sy-f"><button type="button" class="sy-go" data-a="main"></button><button type="button" class="sy-link" data-a="second"></button></div>`;
  document.body.append(root);
  const q = (s) => root.querySelector(s);
  const box = q(".sy-text"), pan = q(".sy-pan"), ta = q(".sy-ta"), foot = q(".sy-f");
  const secs = () => mmss(o.secOf(plainNow()));
  const plainNow = () => plainOf(say, st.tones, st.pauses);

  // ----- сохранение: каждая правка уходит сама, по одной и по порядку -----
  const push = () => {
    clearTimeout(timer); timer = 0;
    if (!dirty) return saving;
    dirty = false;
    const mine = say, how = by, left = missing;
    saving = saving.then(() => api("/quran/tafsir/say", { method: "PUT", body: JSON.stringify({ text, say: how === "asis" ? null : mine, by: how, missing: left }) })).then((r) => {
      st = r; o.onState?.(r);
      if (say === mine) missing = [...r.missing];
      // Сервер приводит знаки к одному виду; пока поле открыто или слово выбрано, строка под пальцем не меняется.
      if (say === mine && !edit && sel === null) { say = r.say ?? text; paint(); }
      return true;
    }, (e) => { dirty = true; toast(e.message); return false; });
    return saving;
  };
  const touch = (how = "hand") => { by = how; dirty = true; clearTimeout(timer); timer = setTimeout(push, 700); };
  const change = (next, how) => {
    if (next === say) return;
    past.push({ say, by, missing }); if (past.length > 60) past.shift();
    say = next; touch(how); paint();
  };

  // ----- текст -----
  function paint() {
    tree = parseSay(say, st.tones, st.pauses);
    if (sel !== null && !tree.words[sel]) sel = null;
    const su = sel === null ? null : tree.units[tree.words[sel].u];
    const word = (t) => `<span class="sy-w${t.i === sel ? " on" : ""}" data-w="${t.i}">${t.s.includes(STRESS) ? esc(t.s).replace(new RegExp(`.${STRESS}`, "g"), "<b>$&</b>") : esc(t.s)}</span>`;
    const unit = (u) => {
      let out = "", ar = "", gap = "";
      // Арабские слова подряд стоят одним куском справа налево, пробелы между ними внутри.
      const flush = () => { if (ar) out += `<bdi class="sy-ar" lang="ar" dir="rtl">${ar}</bdi>`; out += gap; ar = ""; gap = ""; };
      for (const t of u.toks) {
        if (t.t === "w" && t.ar) { ar += gap + word(t); gap = ""; continue; }
        if (t.t === "x" && ARABIC.test(t.s)) { ar += gap + esc(t.s); gap = ""; continue; }
        if (ar && t.t === "s") { gap += esc(t.s); continue; }
        flush();
        out += t.t === "w" ? word(t) : t.t === "tone" ? `<button type="button" class="sy-t" data-u="${tree.units.indexOf(u)}">${esc(t.label)}</button>` : t.t === "pause" ? `<span class="sy-t p">${esc(t.label)}</span>` : esc(t.s);
      }
      flush();
      return `<span class="sy-u${u === su || (su && scope === "p" && u.line === su.line) ? " on" : ""}">${out}</span>`;
    };
    box.innerHTML = tree.lines.map((l) => (l.a === l.b ? `<div class="sy-gap"></div>` : `<p>${l.units.map(unit).join("")}</p>`)).join("");
    paintState(); paintPan(); paintFoot();
  }
  function paintState() {
    const d = st.diff || { removed: [], added: [] }, list = changesOf(d);
    const el = q(".sy-state");
    if (busy) el.textContent = busy;
    else if (missing.length) el.textContent = `Добавлен новый кусок, он ещё не подготовлен. Остальное осталось как было.`;
    // Пока правка сохраняется, стоят прежние числа: строка не прыгает и текст под пальцем стоит на месте.
    else if (by === "ai" || by === "hand") el.textContent = [by === "ai" ? "Подготовлено" : "Поправлено", ...list].join(" · ");
    else if (by === "asis") el.textContent = "Диктор прочитает текст как есть.";
    else el.textContent = st.ai ? "Нейросеть уберёт чужие номера вроде «Третье:», расставит ударения, огласует арабские слова и отметит интонацию." : "Так диктор прочитает текст. Поправьте ударения и интонацию, если нужно.";
    paintFree();
    q('[data-a="undo"]').disabled = !past.length || !!busy;
    q('[data-a="source"]').hidden = say === text || !!busy;
  }
  function paintFoot() {
    const main = q('[data-a="main"]'), second = q('[data-a="second"]');
    // Длина стоит у «Озвучить»: у сборки ролика она другая (с аятами), её показывает своё окно.
    const go = !o.goLabel ? "Готово" : o.goLabel === "Озвучить" ? `${o.goLabel} · ≈ ${secs()}` : o.goLabel;
    const ready = !missing.length && by;
    foot.hidden = sel !== null || edit;
    const ask = `${SPARK}<span>${missing.length ? "Подготовить новый кусок" : "Подготовить для диктора"}</span>`;
    main.dataset.do = !busy && (ready || !st.ai) ? "go" : "ask";
    main.innerHTML = busy ? `<i class="sy-spin" aria-hidden="true"></i><span>${esc(busy)}</span>` : main.dataset.do === "go" ? `<span>${esc(go)}</span>` : ask;
    main.disabled = !!busy;
    second.dataset.do = main.dataset.do === "go" ? "ask" : "go";
    second.hidden = !!busy || (second.dataset.do === "ask" && !st.ai);
    second.textContent = second.dataset.do === "ask" ? (by === "asis" ? "Подготовить для диктора" : "Подготовить заново") : o.goLabel ? (missing.length ? o.goLabel : `${o.goLabel} как есть`) : "Оставить как есть";
    box.classList.toggle("wait", !!busy);
  }

  // ----- слово -----
  function paintPan() {
    pan.hidden = sel === null || edit;
    if (pan.hidden) return;
    const w = tree.words[sel], u = tree.units[w.u], L = letters(w.s), now = (scope === "p" ? tree.lines[u.line].units[0] : toneFrom(tree.units, u))?.tone?.label || "";
    const wd = w.ar ? `<div class="sy-wd ar" lang="ar" dir="rtl">${esc(w.s)}</div>`
      : `<div class="sy-wd" role="group" aria-label="Ударение">${L.list.map((x, k) => (x.v && L.free ? `<button type="button" data-k="${k}" class="${x.on ? "on" : ""}" aria-pressed="${x.on}" aria-label="Ударение на «${esc(x.ch)}»">${esc(x.ch)}${x.on ? STRESS : ""}</button>` : `<span>${esc(x.ch)}</span>`)).join("")}</div>`;
    const hint = w.ar ? "Огласовки правятся кнопкой «Править» наверху." : L.free ? "Нажмите на ударную гласную. Ещё раз — убрать." : "Ударение здесь и так ясно.";
    const chips = [["", "Без пометки"], ...st.tones.map((t) => [t, cap(t)])].concat(now && !st.tones.includes(now) ? [[now, now]] : []);
    const x0 = pan.querySelector(".sy-chips")?.scrollLeft ?? null;
    pan.innerHTML = `<div class="sy-ph"><span>Слово</span><button type="button" class="sy-ic" data-a="unsel" aria-label="Закрыть">${CROSS}</button></div>${wd}<p class="sy-note">${hint}</p>`
      + `<div class="sy-ph"><span>Интонация</span><div class="sy-seg" role="group" aria-label="На что действует интонация">${[["s", "Фраза"], ["p", "Абзац"]].map(([k, t]) => `<button type="button" data-scope="${k}" class="${scope === k ? "on" : ""}" aria-pressed="${scope === k}">${t}</button>`).join("")}</div></div>`
      + `<div class="sy-chips">${chips.map(([v, t]) => `<button type="button" data-tone="${esc(v)}" class="${v === now ? "on" : ""}" aria-pressed="${v === now}">${esc(t)}</button>`).join("")}</div>`
      + `<div class="sy-acts"><button type="button" data-a="hear">${run ? STOP : PLAY}<span>${run ? "Стоп" : "Озвучить"}</span></button><button type="button" data-a="pause" class="${pausedAfter(say, w, st.pauses[0]) ? "on" : ""}"><span>Пауза после</span></button><button type="button" data-a="drop" class="red"><span>Убрать слово</span></button></div>`;
    const row = pan.querySelector(".sy-chips"), on = row.querySelector(".on");
    row.scrollLeft = x0 ?? Math.max(0, on.offsetLeft - row.offsetLeft - 60);
  }
  const select = (i) => {
    stop(); sel = i; paint();
    if (i === null) return;
    // Слово остаётся видным над панелью.
    const el = box.querySelector(`[data-w="${i}"]`), body = q(".sy-b");
    if (!el) return;
    const r = el.getBoundingClientRect(), v = body.getBoundingClientRect();
    if (r.bottom > v.bottom - 12) body.scrollTop += r.bottom - v.bottom + 40; else if (r.top < v.top + 12) body.scrollTop -= v.top - r.top + 40;
  };

  // ----- одно предложение голосом диктора -----
  // Бесплатный диктор: весь текст голосом телефона, до платной озвучки. Ударений и интонаций он не знает, читает слова.
  let free = null;
  const paintFree = () => { const b = q('[data-a="free"]'); b.classList.toggle("on", !!free); b.disabled = !!busy; b.innerHTML = `${free ? SQUARE : MIC}<span>${free ? "Стоп" : "Прослушать бесплатно"}</span>`; };
  const stopFree = () => { if (!free) return; const r = free; free = null; r.stop(); paintFree(); };
  function listenFree() {
    if (free) return stopFree();
    if (run) { stop(); paintPan(); }
    free = readFree(plainNow(), { service: o.freeVoice, onEnd(e) { free = null; paintFree(); if (e) toast(e.message); } });
    paintFree();
  }
  function stop() { if (!run) return; const r = run; run = null; clearTimeout(r.t); r.audio.pause(); }
  async function hear() {
    if (run) { stop(); paintPan(); return; }
    stopFree();
    const u = tree.units[tree.words[sel].u], mine = tree.units.filter((x) => x.sent === u.sent && x.toks.length);
    const a = mine[0].toks[0].a, last = mine.at(-1).toks.at(-1).b;
    const piece = say.slice(a, last).trim(), plain = plainOf(piece, st.tones, st.pauses);
    const audio = new Audio(), r = { audio, t: 0 };
    run = r; paintPan();
    const b = pan.querySelector('[data-a="hear"] span'); if (b) b.textContent = "Озвучиваю…";
    try {
      const got = await o.hear(plain, piece);
      if (run !== r || closed) return;
      paintPan();
      let i = 0;
      const next = () => {
        if (run !== r) return;
        const p = got.parts[i++];
        if (!p) { run = null; paintPan(); return; }
        audio.src = p.url; audio.playbackRate = got.rate || 1;
        audio.onended = () => { r.t = setTimeout(next, i < got.parts.length ? (p.pause || 0) * 1000 : 0); };
        audio.onerror = next;
        audio.play().catch(() => { if (run === r) { run = null; paintPan(); toast("Нажмите «Озвучить» ещё раз"); } });
      };
      next();
    } catch (e) { if (run === r) { run = null; paintPan(); } if (!closed) toast(e.message); }
  }

  // ----- нейросеть -----
  async function ask() {
    if (busy) return;
    stopFree();
    const src = blocksOf(text), was = blocksOf(say);
    // Добавили цитату — готовим только её, проверенное раньше остаётся.
    const part = missing.length && was.length === src.length ? missing : null, again = !part && by === "ai";
    const t0 = Date.now(), tick = () => { busy = `Готовлю текст… ${Math.round((Date.now() - t0) / 1000)} с`; if (!closed) { paintState(); paintFoot(); } };
    tick(); const iv = setInterval(tick, 1000);
    try {
      const r = await api("/quran/tafsir/say/prepare", { method: "POST", body: JSON.stringify({ blocks: part ? part.map((i) => src[i]) : src, ref: o.ref || "", ...(again ? { again: true } : {}) }) });
      clearInterval(iv); busy = null;
      const next = part ? was.map((b, i) => (part.includes(i) ? r.blocks[part.indexOf(i)] : b)) : r.blocks;
      past.push({ say, by, missing });
      say = next.join("\n\n"); missing = []; touch("ai"); await push();
      if (!closed) { q(".sy-b").scrollTop = 0; paint(); o.haptic?.(); }
    } catch (e) { clearInterval(iv); busy = null; if (!closed) { paint(); toast(e.message); } }
  }

  // ----- правка полем -----
  const bar = q(".sy-bar");
  bar.innerHTML = [`<button type="button" data-ins="stress"><b>а${STRESS}</b> Ударение</button>`, ...st.pauses.map((p) => `<button type="button" data-ins="pause">${cap(p)}</button>`), ...st.tones.map((t) => `<button type="button" data-ins="${esc(t)}">${cap(t)}</button>`)].join("");
  // Кнопки над полем не забирают фокус: клавиатура остаётся открытой.
  bar.addEventListener("pointerdown", (e) => e.preventDefault());
  bar.addEventListener("click", (e) => {
    const b = e.target.closest("[data-ins]"); if (!b) return;
    const v = b.dataset.ins, at = ta.selectionStart, keep = ta.scrollTop;
    if (v === "stress") {
      const x = caretStress(ta.value, at);
      if (!x) return toast("Поставьте курсор сразу после ударной гласной");
      ta.setRangeText(x.s, x.a, x.b); ta.setSelectionRange(x.caret, x.caret);
    } else if (v === "pause") ta.setRangeText(` [${st.pauses[0]}] `, at, at, "end");
    else {
      // Интонация встаёт в начало фразы, где стоит курсор.
      const t = parseSay(ta.value, st.tones, st.pauses), us = t.units.filter((x) => x.words);
      const u = [...us].reverse().find((x) => x.a <= at) || us[0]; if (!u) return;
      const next = setTone(ta.value, u, v), d = next.length - ta.value.length;
      ta.value = next; ta.setSelectionRange(at + d, at + d);
    }
    ta.scrollTop = keep; ta.focus({ preventScroll: true }); typed();
  });
  const typed = () => { say = ta.value; if (say.trim()) touch(); };
  ta.addEventListener("input", typed);
  /** Клавиатура iPhone накрывает низ окна: на время правки страница занимает только видимую часть. */
  const vv = window.visualViewport;
  const fit = () => { root.style.height = edit && vv ? `${Math.round(vv.height)}px` : ""; root.style.top = edit && vv ? `${Math.round(vv.offsetTop)}px` : ""; };
  vv?.addEventListener("resize", fit); vv?.addEventListener("scroll", fit);
  async function setEdit(on) {
    if (on === edit || busy) return;
    if (on) { stop(); stopFree(); sel = null; past.push({ say, by, missing }); ta.value = say; }
    edit = on;
    q(".sy-e").hidden = !on; q(".sy-b").hidden = on;
    q('[data-a="edit"]').textContent = on ? "Готово" : "Править";
    fit();
    if (!on) {
      ta.blur();
      const back = past.at(-1);
      if (!say.trim()) { say = back.say; by = back.by; missing = back.missing; past.pop(); dirty = false; clearTimeout(timer); toast("Текст не может быть пустым"); } else if (say === back.say) past.pop();
    }
    paint();
    if (!on) { await push(); if (!closed && !edit) paint(); }
  }

  // ----- кнопки -----
  let closing = null;
  const close = () => (closing ??= (async () => {
    if (edit && !ta.value.trim()) { say = past.at(-1).say; by = past.at(-1).by; dirty = false; }
    closed = true; stop(); stopFree(); vv?.removeEventListener("resize", fit); vv?.removeEventListener("scroll", fit);
    const ok = push();
    release();
    root.classList.remove("in");
    setTimeout(() => root.remove(), 260);
    return ok;
  })());
  // «Назад» Telegram сначала закрывает панель слова, потом правку, потом страницу.
  const release = pushBack(() => { if (sel !== null) select(null); else if (edit) setEdit(false); else close(); });
  async function go() {
    // «Как есть» — тоже решение: второй раз страница сама не откроется.
    if (!by || missing.length) { by = by && by !== "asis" ? "hand" : "asis"; missing = []; dirty = true; }
    foot.querySelectorAll("button").forEach((b) => { b.disabled = true; });
    if (!(await push())) { foot.querySelectorAll("button").forEach((b) => { b.disabled = false; }); return; }
    await close();
    o.onGo?.();
  }
  root.addEventListener("click", (e) => {
    const b = e.target.closest("button"), w = e.target.closest("[data-w]");
    if (busy && b?.dataset.a !== "back") return;
    if (w && box.contains(w)) { o.haptic?.(); const i = Number(w.dataset.w); select(i === sel ? null : i); return; }
    if (!b) { if (sel !== null && q(".sy-b").contains(e.target)) select(null); return; }
    if (b.disabled || bar.contains(b)) return;
    const d = b.dataset, word = sel === null ? null : tree.words[sel], u = word && tree.units[word.u];
    if (d.u !== undefined) { const first = tree.units[Number(d.u)].toks.find((t) => t.t === "w"); if (first) { o.haptic?.(); select(first.i); } }
    else if (d.k !== undefined) { o.haptic?.(); const L = letters(word.s).list[Number(d.k)]; change(setStress(say, word, L.on ? null : Number(d.k))); }
    else if (d.scope) { scope = d.scope; paint(); }
    else if (d.tone !== undefined) { o.haptic?.(); change(scope === "p" ? setLineTone(say, tree.lines[u.line], d.tone) : setTone(say, d.tone ? u : toneFrom(tree.units, u) || u, d.tone)); }
    else if (d.a === "back") { if (edit) setEdit(false).then(close); else close(); }
    else if (d.a === "edit") setEdit(!edit);
    else if (d.a === "undo") { const p = past.pop(); if (p) { sel = null; say = p.say; missing = p.missing; touch(p.by || "asis"); paint(); } }
    else if (d.a === "source") { sel = null; change(text, "asis"); }
    else if (d.a === "unsel") select(null);
    else if (d.a === "hear") hear();
    else if (d.a === "free") { o.haptic?.(); listenFree(); }
    else if (d.a === "pause") change(togglePause(say, word, st.pauses[0]));
    else if (d.a === "drop") { const next = dropWord(say, word, u); if (/\p{L}/u.test(next)) { sel = null; change(next); } }
    else if (d.a === "main" || d.a === "second") { if (d.do === "go") go(); else ask(); }
  });
  paint();
  requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add("in")));
  // Сюда пришли кнопкой «Подготовить для диктора»: второй раз её нажимать не нужно.
  if (o.start && st.ai && (!by || missing.length)) ask();
  return { close, root };
}
