// Маленькие настройки, которые задаются один раз в «⚙ Настройки» и берутся во всех ветках:
// «Стоки» (откуда брать кадры), «Голос перевода» (озвучка перевода видео), «Моушн-дизайн» (цвета графики).
// Хранятся у пользователя на сервере (GET/PUT /api/ui-prefs, см. packages/shared/src/uiprefs.ts).
import { pushBack } from "./backstack.js";

const tg = window.Telegram?.WebApp;

export const STOCKS = [["pixabay", "Pixabay", "Фото и видео, есть теги"], ["pexels", "Pexels", "Фото и видео, кадры «подороже»"], ["both", "Оба по очереди", "Кадры двух стоков чередуются"]];
export const DUB_VOICES = [["onyx", "Мужской, низкий"], ["echo", "Мужской, спокойный"], ["fable", "Мужской, живой"], ["nova", "Женский, бодрый"], ["coral", "Женский, тёплый"], ["shimmer", "Женский, мягкий"]];
/** Ready palettes for motion graphics (same as on the server). */
export const PALETTES = [
  { id: "violet", title: "Фиолетовая", p: { primary: "#6C4DFF", accent: "#FFD23F", background: "#101018", text: "#FFFFFF" } },
  { id: "blue", title: "Синяя деловая", p: { primary: "#1E5BFF", accent: "#4FC3F7", background: "#0B1530", text: "#FFFFFF" } },
  { id: "red", title: "Красная", p: { primary: "#E53935", accent: "#FFE600", background: "#140808", text: "#FFFFFF" } },
  { id: "green", title: "Зелёная", p: { primary: "#00A86B", accent: "#C6FF00", background: "#06140E", text: "#FFFFFF" } },
  { id: "light", title: "Светлая", p: { primary: "#111111", accent: "#FF6B00", background: "#F5F3EE", text: "#111111" } },
];
const same = (a, b) => a && b && a.primary === b.primary && a.accent === b.accent && a.background === b.background;
export const paletteName = (p) => (p ? PALETTES.find((x) => same(x.p, p))?.title ?? "Свои цвета" : PALETTES[0].title);
export const stockName = (id) => STOCKS.find((s) => s[0] === id)?.[1] ?? "Pixabay";
export const dubName = (id) => DUB_VOICES.find((s) => s[0] === id)?.[1] ?? DUB_VOICES[0][1];

/** Text is dark on a light background and white otherwise. */
export function textOn(hex) {
  const n = parseInt(hex.slice(1), 16);
  return 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255) > 150 ? "#111111" : "#FFFFFF";
}

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
let current = null;
export function prefSheetOpen() { return Boolean(current); }

/**
 * Open one of the sheets. `prefs` is the saved set, `save(patch)` stores a part of it and resolves to the new set,
 * `stockSources` says which stock keys the bot has. Every tap saves at once; `onChange(prefs)` gets the result.
 */
export function openPrefSheet(kind, { prefs = {}, save, stockSources, owner = false, toast = () => {}, onChange = () => {}, onClose = () => {} } = {}) {
  if (current) return;
  const sheet = el("div", "sheet lg");
  sheet.setAttribute("role", "dialog");
  const box = el("div", "sheetbox");
  const head = el("div", "sheethead");
  const back = el("button", "secondary", "← Назад"); back.type = "button";
  const title = el("b");
  head.append(back, title);
  const note = el("p", "muted");
  const opts = el("div", "ps-opts");
  const state = el("p", "muted small");
  box.append(head, note, opts, state);
  sheet.append(box);

  let cur = prefs;
  const put = async (patch) => {
    state.textContent = "Сохраняю…";
    try { cur = await save(patch); onChange(cur); state.textContent = "Сохранено ✓"; tg?.HapticFeedback?.selectionChanged?.(); }
    catch (e) { state.textContent = `Не сохранилось: ${e.message}`; toast(e.message); }
    draw();
  };
  const option = (on, name, hint, pick, extra) => {
    const b = el("button", `ps-opt${on ? " on" : ""}`); b.type = "button";
    const t = el("span"); t.style.flex = "1"; t.append(name); if (hint) t.append(el("small", null, hint));
    b.append(t); if (extra) b.append(extra);
    b.onclick = pick;
    return b;
  };
  function draw() {
    opts.innerHTML = "";
    if (kind === "stock") {
      title.textContent = "🏞 Стоки";
      const both = stockSources?.pixabay && stockSources?.pexels, any = stockSources?.pixabay || stockSources?.pexels;
      if (!both) {
        note.textContent = any
          ? `Сейчас подключён один сток: ${stockSources.pixabay ? "Pixabay" : "Pexels"}. Кадры для вставок в видео и для роликов из текста берутся из него.`
          : "Стоки пока не подключены, поэтому кадры берутся только из ваших фото и видео.";
      } else {
        note.textContent = "Откуда брать стоковые кадры: вставки по смыслу в «Видео» и кадры в «Текст или аудио». Выбирается один раз.";
        const v = cur.stockSource || "pixabay";
        for (const [id, name, hint] of STOCKS) opts.append(option(v === id, name, hint, () => put({ stockSource: id })));
      }
      // «Автоподбор» (Mi 2026-12-20): кадры по смыслу каждого аята в «Reels Коран», когда в «Фоне» ничего не выбрано.
      // Пока только владельцу; по умолчанию включён.
      if (owner && any) {
        const on = cur.autoPick !== false;
        const sw = el("input", "switch"); sw.type = "checkbox"; sw.checked = on; sw.tabIndex = -1; sw.style.pointerEvents = "none"; sw.setAttribute("aria-hidden", "true");
        const b = option(false, "Автоподбор кадров по смыслу", "Коран: под каждый аят свой кадр (про горы — горы), когда в «Фоне» ничего не выбрано. Пока только у вас", () => put({ autoPick: !on }), sw);
        b.setAttribute("role", "switch"); b.setAttribute("aria-checked", String(on));
        opts.append(el("div", "bsec", "Кадры в Коране"), b);
      }
    } else if (kind === "dub") {
      title.textContent = "Голос перевода видео";
      note.textContent = "Этим голосом озвучивается перевод в ветке «Видео», когда включено «Озвучить перевод». Ваш голос остаётся тихим фоном.";
      const v = cur.dubVoice || "onyx";
      for (const [id, name] of DUB_VOICES) opts.append(option(v === id, name, "", () => put({ dubVoice: id })));
    } else {
      title.textContent = "✦ Моушн-дизайн";
      note.textContent = "Цвета анимированных заголовков, цифр и графиков. Берутся в каждый ролик, где включена моушн-графика.";
      const p = cur.motionPalette || PALETTES[0].p;
      for (const x of PALETTES) {
        const sw = el("span", "ps-sw");
        for (const c of [x.p.primary, x.p.accent, x.p.background]) { const i = el("i"); i.style.background = c; sw.append(i); }
        opts.append(option(same(x.p, p), x.title, "", () => put({ motionPalette: x.p }), sw));
      }
      const own = el("div", "ps-colors");
      const inputs = {};
      for (const [k, name] of [["primary", "Основной"], ["accent", "Акцент"], ["background", "Фон"]]) {
        const l = el("label", null, name); const i = el("input"); i.type = "color"; i.value = p[k].toLowerCase(); inputs[k] = i;
        i.onchange = () => { const background = inputs.background.value.toUpperCase(); put({ motionPalette: { primary: inputs.primary.value.toUpperCase(), accent: inputs.accent.value.toUpperCase(), background, text: textOn(background) } }); };
        l.append(i); own.append(l);
      }
      opts.append(el("div", "bsec", "Свои цвета"), own);
    }
  }
  const close = () => {
    if (!current) return;
    current = null;
    releaseBack();
    sheet.remove();
    document.body.classList.remove("noscroll");
    onClose(cur);
  };
  back.onclick = close;
  sheet.addEventListener("click", (e) => { if (e.target === sheet) close(); });
  current = { close };
  draw();
  document.body.append(sheet);
  document.body.classList.add("noscroll");
  const releaseBack = pushBack(close);
}
