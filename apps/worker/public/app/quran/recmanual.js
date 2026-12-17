// «Указать аяты» своей записи на весь экран (просьба Mi 2026-12-17): «чтобы указать аяты самому, нужно же прослушать
// хотя бы или посмотреть, что распознано… приложить все материалы, которые можно посмотреть, и потом уже указать аяты».
// Страница поверх шторки, как тафсир: сверху оригинал записи (играть, перематывать), ниже описание файла (название,
// исполнитель, альбом, папка), что услышала нейросеть (строки со временем, тап — запись переходит туда), подсказки
// «Похоже на» (сура из названия и места, куда указывают куски записи), выбор суры и аятов и текст суры с переводом:
// тап по первому аяту отрывка, потом по последнему. Внизу «Нарезать по этим аятам».
import { pushBack } from "../backstack.js";

const tg = () => globalThis.Telegram?.WebApp;
const haptic = () => tg()?.HapticFeedback?.selectionChanged?.();
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const svg = (path, cls) => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
const ICON_PLAY = svg('<path d="M8.5 5.8v12.4a.8.8 0 0 0 1.2.7l9.9-6.2a.8.8 0 0 0 0-1.4L9.7 5.1a.8.8 0 0 0-1.2.7z"/>', "cc-ic cc-fill");
const ICON_PAUSE = svg('<rect x="6.5" y="5" width="4" height="14" rx="1.2"/><rect x="13.5" y="5" width="4" height="14" rx="1.2"/>', "cc-ic cc-fill");
const ICON_BACK = svg('<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M6.7 2.8v3.9h3.9"/>', "cc-ic");
const ICON_FWD = svg('<path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M17.3 2.8v3.9h-3.9"/>', "cc-ic");

/** Перемотка кнопками: искать место в записи на несколько минут удобнее шагом побольше, чем в плеере нарезки. */
export const SKIP_SEC = 5;
/** Новая строка услышанного: пауза длиннее этой или слов уже столько. */
const LINE_GAP = 1.2, LINE_WORDS = 6;

export function clock(t) {
  const s = Math.max(0, Math.floor(Number(t) || 0));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Слова, которые услышала нейросеть ([секунды, буквы]), строками: новая строка на паузе чтеца или через 6 слов. */
export function heardLines(words, gap = LINE_GAP, most = LINE_WORDS) {
  const out = [];
  let cur = null, last = -Infinity;
  for (const [t, w] of words || []) {
    if (!cur || t - last > gap || cur.words.length >= most) { cur = { t, words: [] }; out.push(cur); }
    cur.words.push(w);
    last = t;
  }
  return out.map((l) => ({ t: l.t, text: l.words.join(" ") }));
}

/** Строка, которая звучит в момент `t` (последняя начавшаяся), или -1. */
export function lineAt(lines, t) {
  let lo = 0, hi = lines.length - 1, ans = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (lines[m].t <= t + 0.05) { ans = m; lo = m + 1; } else hi = m - 1; }
  return ans;
}

/**
 * Тап по аяту в тексте суры: первый тап ставит отрывок из одного аята и ждёт второго, второй тап — другой край
 * (в любую сторону). Возвращает новый отрывок и кого ждём дальше.
 */
export function tapAyah(r, anchor, n) {
  if (anchor == null) return { r: { ...r, from: n, to: n }, anchor: n };
  return { r: { ...r, from: Math.min(anchor, n), to: Math.max(anchor, n) }, anchor: null };
}

/** С чего начать выбор: свои аяты записи, иначе сура из названия, иначе лучшая подсказка нейросети, иначе Аль-Фатиха. */
export function startRanges(start, look, surahs) {
  if (start?.length) return start.map((r) => ({ ...r }));
  const g = look?.guess?.[0];
  const h = look?.heard?.hints?.[0];
  if (g && h?.surah === g) return [{ surah: g, from: h.ayah, to: h.to }];
  if (g) return [{ surah: g, from: 1, to: Math.min(7, surahs[g - 1]?.ayahs ?? 7) }];
  if (h) return [{ surah: h.surah, from: h.ayah, to: h.to }];
  return [{ surah: 1, from: 1, to: 7 }];
}

let open = null;

/**
 * Открыть страницу. `rec` — запись; `start` — отрывки, с которых начать (уже найденные), или пусто;
 * `onDone(rec)` — сервер принял аяты (или начал слушать запись заново): страница закрывается, шторка показывает работу.
 */
export function openRecManual({ api, rec, surahs, toast, start = null, onDone }) {
  if (open) return;
  const root = el("div", "rm-page or-sheet");
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-label", "Указать аяты");
  const head = el("div", "tfp-h");
  const back = el("button", "tfp-back", "Назад");
  back.type = "button";
  head.append(back, el("b", "", "Указать аяты"), el("span"));
  const player = el("div", "rm-pl");
  const body = el("div", "rm-b");
  const foot = el("div", "rm-foot");
  root.append(head, player, body, foot);
  document.body.append(root);
  document.documentElement.classList.add("tfp-open");
  requestAnimationFrame(() => root.classList.add("in"));
  open = root;
  const audio = new Audio();
  audio.preload = "metadata";
  const release = pushBack(() => close());
  back.onclick = () => { haptic(); close(); };

  function close() {
    if (open !== root) return;
    open = null;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    cancelAnimationFrame(raf);
    root.remove();
    if (!document.querySelector(".tfp.open")) document.documentElement.classList.remove("tfp-open");
    release();
  }

  const wait = el("p", "or-note rm-wait", "Загружаю запись…");
  body.append(wait);

  let look = null, rs = [], cur = 0, anchor = null, lines = [], lineEls = [], raf = 0;
  const texts = new Map(); // сура → аяты с переводом (одна загрузка на суру)

  (async () => {
    try { look = await api(`/quran/rec/${rec.id}/look`); }
    catch (e) { wait.textContent = e.message || "Не получилось открыть запись."; return; }
    if (open !== root) return;
    wait.remove();
    rs = startRanges(start, look, surahs);
    buildPlayer();
    buildInfo();
    buildHints();
    buildHeard();
    buildPick();
    buildFoot();
    drawPick();
  })();

  // ---------- оригинал ----------
  let playBtn, fill, knob, tCur, tAll, track;
  function buildPlayer() {
    audio.src = look.src;
    const row = el("div", "rm-pl-row");
    const btn = (icon, label, cls, fn) => { const b = el("button", `cc-b ${cls}`); b.type = "button"; b.innerHTML = icon; b.setAttribute("aria-label", label); b.onclick = () => { haptic(); fn(); }; return b; };
    playBtn = btn(ICON_PLAY, "Играть оригинал", "cc-play rm-play", () => (audio.paused ? play() : audio.pause()));
    track = el("div", "rm-track");
    track.setAttribute("role", "slider");
    track.setAttribute("aria-label", "Место в записи");
    track.tabIndex = 0;
    const line = el("div", "rm-line");
    fill = el("i", "rm-fill");
    knob = el("i", "rm-knob");
    line.append(fill);
    track.append(line, knob);
    const times = el("div", "rm-times");
    tCur = el("span", "", "0:00");
    tAll = el("span", "", look.duration ? clock(look.duration) : "");
    times.append(tCur, tAll);
    const mid = el("div", "rm-mid");
    mid.append(track, times);
    row.append(btn(ICON_BACK, `Назад на ${SKIP_SEC} секунд`, "rm-skip", () => seek(audio.currentTime - SKIP_SEC)), playBtn, btn(ICON_FWD, `Вперёд на ${SKIP_SEC} секунд`, "rm-skip", () => seek(audio.currentTime + SKIP_SEC)), mid);
    player.append(row);
    audio.onplay = () => { playBtn.innerHTML = ICON_PAUSE; playBtn.setAttribute("aria-label", "Пауза"); loop(); };
    audio.onpause = () => { playBtn.innerHTML = ICON_PLAY; playBtn.setAttribute("aria-label", "Играть оригинал"); cancelAnimationFrame(raf); paint(); };
    audio.onloadedmetadata = () => { if (Number.isFinite(audio.duration)) tAll.textContent = clock(audio.duration); paint(); };
    audio.onerror = () => toast("Оригинал не играет в этом браузере.");
    // Схватить и тянуть по полосе, как в плеере нарезки.
    let drag = false;
    const at = (e) => { const b = track.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - b.left) / Math.max(1, b.width))); };
    track.addEventListener("pointerdown", (e) => { drag = true; track.setPointerCapture?.(e.pointerId); root.classList.add("rm-drag"); seek(at(e) * dur()); });
    track.addEventListener("pointermove", (e) => { if (drag) seek(at(e) * dur()); });
    const up = () => { drag = false; root.classList.remove("rm-drag"); };
    track.addEventListener("pointerup", up);
    track.addEventListener("pointercancel", up);
    track.onkeydown = (e) => {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); seek(audio.currentTime + (e.key === "ArrowLeft" ? -SKIP_SEC : SKIP_SEC)); }
    };
  }
  const dur = () => (Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : Number(look?.duration) || 0);
  function play() { audio.play().catch(() => toast("Оригинал не играет в этом браузере.")); }
  function seek(t) {
    const d = dur();
    audio.currentTime = Math.max(0, d ? Math.min(d - 0.05, t) : t);
    paint();
  }
  function loop() { paint(); raf = requestAnimationFrame(loop); }
  function paint() {
    const d = dur(), t = audio.currentTime || 0;
    const f = d ? Math.min(1, t / d) : 0;
    fill.style.transform = `scaleX(${f})`;
    knob.style.left = `${f * 100}%`;
    tCur.textContent = clock(t);
    track.setAttribute("aria-valuetext", clock(t));
    lightLine(t);
  }

  // ---------- описание файла ----------
  function buildInfo() {
    const g = section("Запись");
    const rows = [
      ["Название", look.title || look.tags.title],
      ["Исполнитель", look.tags.artist],
      ["Альбом", look.tags.album],
      ["Файл", look.fileName],
      ["Папка", look.folder],
    ];
    for (const [k, v] of rows) {
      if (!v) continue;
      const r = el("div", "rc-row rm-kv");
      r.append(el("span", "rm-k", k));
      const val = el("span", "rm-v", v);
      val.dir = "auto";
      r.append(val);
      g.append(r);
    }
    if (!g.children.length) g.append(el("div", "rc-row rm-kv", "Без названия"));
  }

  // ---------- подсказки ----------
  function buildHints() {
    const hints = look.heard?.hints || [];
    const guess = (look.guess || []).filter((s) => surahs[s - 1]);
    if (!hints.length && !guess.length) return;
    const g = section("Похоже на");
    for (const s of guess) {
      const r = row(g, `Сура ${surahs[s - 1].name}`, "по названию", () => {
        const max = surahs[s - 1].ayahs;
        const h = hints.find((x) => x.surah === s);
        rs[cur] = h ? { surah: s, from: h.ayah, to: h.to } : { surah: s, from: 1, to: Math.min(7, max) };
        anchor = null;
        drawPick(true);
        if (h) { seek(h.t); play(); }
      });
      r.classList.add("or-link");
    }
    for (const h of hints) {
      if (guess.includes(h.surah) && hints.indexOf(h) > 0) continue;
      const name = surahs[h.surah - 1]?.name ?? h.surah;
      const r = row(g, `${name} ${h.ayah}${h.to > h.ayah ? `–${h.to}` : ""}`, `с ${clock(h.t)}`, () => {
        rs[cur] = { surah: h.surah, from: h.ayah, to: h.to };
        anchor = null;
        drawPick(true);
        seek(h.t);
        play();
      });
      r.classList.add("or-link");
    }
    if (hints.length) note(g.parentNode, "Нейросеть не уверена: проверьте на слух.");
  }

  // ---------- что услышала нейросеть ----------
  function buildHeard() {
    lines = heardLines(look.heard?.words);
    if (!lines.length) {
      const g = section("Что услышала нейросеть");
      g.append(el("div", "rc-row rm-kv rm-none", "Этой записи нет: её разбирали до обновления."));
      if (rec.status === "empty" || rec.status === "error") {
        const r = row(g, "Разобрать запись ещё раз", "", async () => {
          try { const x = await api(`/quran/rec/${rec.id}/start`, { method: "POST" }); close(); onDone(x); }
          catch (e) { toast(e.message); }
        });
        r.classList.add("or-link");
      }
      return;
    }
    section("Что услышала нейросеть").remove();
    note(body, "Буквы без огласовок и с ошибками. Нажмите на строку, и запись перейдёт туда.");
    const box = el("div", "rm-heard");
    lineEls = lines.map((l) => {
      const b = el("button", "rm-hl");
      b.type = "button";
      b.append(el("span", "rm-ht", clock(l.t)));
      const t = el("span", "rm-hx", l.text);
      t.dir = "rtl";
      t.lang = "ar";
      b.append(t);
      b.onclick = () => { haptic(); seek(l.t); if (audio.paused) play(); };
      box.append(b);
      return b;
    });
    body.append(box);
    heardBox = box;
  }
  let heardBox = null, lit = -1;
  function lightLine(t) {
    if (!lineEls.length) return;
    const i = lineAt(lines, t);
    if (i === lit) return;
    lineEls[lit]?.classList.remove("on");
    lit = i;
    const e = lineEls[i];
    if (!e) return;
    e.classList.add("on");
    // Звучащая строка держится в окошке услышанного; сама страница не прыгает.
    const top = e.offsetTop - heardBox.offsetTop, h = heardBox.clientHeight;
    if (top < heardBox.scrollTop || top + e.offsetHeight > heardBox.scrollTop + h) heardBox.scrollTo({ top: Math.max(0, top - h / 3), behavior: "smooth" });
  }

  // ---------- выбор аятов ----------
  let pickHost, textHead, textHint, textBox, goBtn;
  function buildPick() {
    pickHost = el("div");
    body.append(pickHost);
    textHead = el("div", "rc-sec");
    textHint = el("p", "or-note rm-thint");
    textBox = el("div", "rm-text");
    body.append(textHead, textHint, textBox);
  }
  function drawPick(scroll = false) {
    pickHost.innerHTML = "";
    rs.forEach((r, i) => {
      const title = rs.length > 1 ? `Отрывок ${i + 1}` : "Какие аяты в записи";
      pickHost.append(el("div", "rc-sec", title));
      const g = el("div", "rc-grp rm-grp");
      if (rs.length > 1) g.classList.toggle("on", i === cur);
      pickHost.append(g);
      g.addEventListener("pointerdown", () => { if (cur !== i) { cur = i; anchor = null; drawPick(); } }, true);
      const max = () => surahs[r.surah - 1]?.ayahs ?? 1;
      const sel = (label, items, value, onChange) => {
        const w = el("label", "rc-row or-pick");
        w.append(el("span", "rc-name", label));
        const s = el("select");
        for (const [v, t] of items) { const o = el("option", "", t); o.value = String(v); s.append(o); }
        s.value = String(value);
        s.onchange = () => { haptic(); cur = i; anchor = null; onChange(Number(s.value)); drawPick(true); };
        w.append(s);
        g.append(w);
      };
      sel("Сура", surahs.map((s) => [s.n, `${s.n}. ${s.name}`]), r.surah, (v) => { r.surah = v; r.from = 1; r.to = Math.min(max(), 7); });
      const nums = (a) => Array.from({ length: max() - a + 1 }, (_, k) => [a + k, String(a + k)]);
      sel("С аята", nums(1), r.from, (v) => { r.from = v; if (r.to < v) r.to = v; });
      sel("По аят", nums(r.from), r.to, (v) => { r.to = v; });
      if (rs.length > 1) {
        const x = row(g, "Убрать отрывок", "", () => { rs.splice(i, 1); cur = Math.min(cur, rs.length - 1); anchor = null; drawPick(); });
        x.classList.add("or-link");
      }
    });
    if (rs.length < 6) {
      const g = el("div", "rc-grp rm-add");
      pickHost.append(g);
      const x = row(g, "＋ ещё отрывок", "", () => { rs.push({ surah: rs[rs.length - 1].surah, from: 1, to: 1 }); cur = rs.length - 1; anchor = null; drawPick(); });
      x.classList.add("or-link");
    }
    if (goBtn) goBtn.textContent = `Нарезать: ${label()}`;
    drawText(scroll);
  }
  const label = () => rs.map((r) => `${surahs[r.surah - 1]?.name ?? r.surah} ${r.from}${r.to > r.from ? `–${r.to}` : ""}`).join(" · ");

  let shown = 0;
  async function drawText(scroll) {
    const r = rs[cur];
    const s = r.surah;
    textHead.textContent = `Текст суры ${surahs[s - 1]?.name ?? s}`;
    textHint.textContent = anchor == null ? "Нажмите на первый аят отрывка, потом на последний." : "Теперь нажмите на последний аят.";
    if (shown !== s) {
      shown = s;
      textBox.innerHTML = "";
      textBox.append(el("p", "or-note", "Загружаю текст суры…"));
      let ayahs = texts.get(s);
      if (!ayahs) {
        try { ayahs = (await api(`/quran/surah/${s}`)).ayahs || []; texts.set(s, ayahs); }
        catch (e) { if (shown === s) { textBox.innerHTML = ""; textBox.append(el("p", "or-note", e.message || "Текст не загрузился.")); shown = 0; } return; }
      }
      if (shown !== s || open !== root) return;
      textBox.innerHTML = "";
      for (const a of ayahs) {
        const b = el("button", "rm-ay");
        b.type = "button";
        b.dataset.n = String(a.n);
        b.append(el("span", "rm-an", String(a.n)));
        const t = el("span", "rm-at");
        const ar = el("span", "rm-ar", a.ar);
        ar.dir = "rtl";
        ar.lang = "ar";
        t.append(ar);
        if (a.tr) t.append(el("span", "rm-tr", a.tr));
        b.append(t);
        b.onclick = () => {
          haptic();
          const x = tapAyah(rs[cur], anchor, a.n);
          rs[cur] = x.r;
          anchor = x.anchor;
          drawPick();
        };
        textBox.append(b);
      }
    }
    for (const b of textBox.querySelectorAll(".rm-ay")) {
      const n = Number(b.dataset.n);
      b.classList.toggle("on", n >= r.from && n <= r.to);
      b.classList.toggle("anchor", n === anchor);
    }
    if (scroll) textBox.querySelector(`.rm-ay[data-n="${r.from}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  // ---------- нарезать ----------
  function buildFoot() {
    goBtn = el("button", "or-done rm-go", `Нарезать: ${label()}`);
    goBtn.type = "button";
    goBtn.onclick = async () => {
      haptic();
      goBtn.disabled = true;
      try { const x = await api(`/quran/rec/${rec.id}`, { method: "PUT", body: JSON.stringify({ ranges: rs }) }); close(); onDone(x); }
      catch (e) { toast(e.message); goBtn.disabled = false; }
    };
    foot.append(goBtn);
  }

  // ---------- мелочи ----------
  function section(title) {
    body.append(el("div", "rc-sec", title));
    const g = el("div", "rc-grp");
    body.append(g);
    return g;
  }
  function row(grp, text, hint, onClick) {
    const b = el("button", "rc-row");
    b.type = "button";
    b.append(el("span", "rc-name", text));
    if (hint) b.append(el("span", "rc-miss", hint));
    b.onclick = () => { haptic(); onClick(); };
    grp.append(b);
    return b;
  }
  function note(host, text) { host.append(el("p", "or-note", text)); }
}
