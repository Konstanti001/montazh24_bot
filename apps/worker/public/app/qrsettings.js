// «Настройки → QR-код» — редактор QR-кода в роликах «Коран → Reels» (Mi 2026-12-21: «редактор QR-кода… размер…
// где отображать… шрифт, вот этот арабский, надпись можно менять… просто QR-код… или с motion графикой… вертикально…
// горизонтально»). Одни настройки на человека (GET/PUT /api/ui-prefs, поле `qr`, схема packages/shared/src/qrstyle.ts):
// их берут карточка вида, продвинутый редактор и ролик. Открывается из «Настроек» и тапом по коду на карточке.
// Каждое нажатие сохраняется само; образец сверху рисуется теми же числами, что ролик (quran/qrlook.js).

import { pushBack } from "./backstack.js";
import {
  QR_AR_FONTS, QR_CTA_COLORS, QR_RU_FONTS, QR_STYLE_DEFAULT, qrArFont, qrGeom, qrHTML, qrLayoutOfStyle, qrLinesFor, qrMeasure,
  qrModuleFor, qrRuFont, qrSpot, qrStyleOf,
} from "./quran/qrlook.js?v=20261221qre";

const tg = window.Telegram?.WebApp;
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

const SIZES = [["s", "Маленький"], ["m", "Средний"], ["l", "Большой"]];
const PLACES = [["tl", "Вверху слева"], ["tc", "Вверху по центру"], ["tr", "Вверху справа"], ["bl", "Внизу слева"], ["bc", "Внизу по центру"], ["auto", "Как в виде"]];
/** Сетка «Где»: строка «Вверху» и строка «Внизу»; справа внизу пусто — там кнопки YouTube и Instagram. */
const PLACE_GRID = [[["tl", "Слева"], ["tc", "По центру"], ["tr", "Справа"]], [["bl", "Слева"], ["bc", "По центру"]]];
const WHEN = [["all", "Весь ролик"], ["start", "В начале"], ["end", "В конце"]];
const COLORS = [["gold", "Золотой"], ["white", "Белый"], ["red", "Красный"], ["blue", "Синий"]];
/** Сведения для образца, когда редактор открыт из «Настроек» (сура не выбрана): как на скриншоте Mi. */
const SAMPLE_INFO = { ar: "سورة الشرح", ru: "АШ-ШАРХ", place: "МЕККАНСКАЯ", surah: 94, juz: 30 };

/** Короткая строка в «Настройках»: «Со сведениями · средний · вверху слева». */
export function qrSummary(st) {
  const s = qrStyleOf(st);
  const place = PLACES.find((p) => p[0] === s.place)?.[1] || "";
  return `${s.look === "code" ? "Только код" : "Со сведениями"} · ${SIZES.find((x) => x[0] === s.size)[1].toLowerCase()} · ${place.toLowerCase()}`;
}

let current = null;
export function qrSettingsOpen() { return Boolean(current); }
export function closeQrSettings() { if (!current) return false; current.close(); return true; }

/**
 * Открыть окно. `style` — настройки, если страница их уже знает (иначе спросим сервер); `info` — сведения о суре
 * первого аята, `kind` — куда ведёт код («sources» — источники тафсира, «bot» — в бот), `logoUrl` — логотип для центра
 * кода (null — логотипа нет; не задан — спросим «/logo»). `onChange(style)` получает каждое изменение сразу.
 */
export async function openQrSettings({ api, toast = () => {}, style, info, kind = "sources", logoUrl, onChange, onClose } = {}) {
  if (current) return;
  const [ui, lg] = await Promise.all([
    style ? Promise.resolve(null) : api("/ui-prefs").catch(() => ({})),
    logoUrl !== undefined ? Promise.resolve(null) : api("/logo").catch(() => null),
  ]);
  const st = qrStyleOf(style || ui?.qr);
  const logo = logoUrl !== undefined ? logoUrl : lg && lg.has && lg.enabled && lg.url ? lg.url : null;
  const inf = info || SAMPLE_INFO;

  const sheet = el("div", "sheet lg qe");
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-label", "QR-код");
  const seg = (k, opts) => `<div class="qe-seg" data-seg="${k}" role="radiogroup">${opts.map(([v, t]) => `<button type="button" role="radio" data-v="${v}">${t}</button>`).join("")}</div>`;
  const sw = (k, t, sub) => `<label class="setitem qe-sw"><span class="si-t"><b>${t}</b>${sub ? `<small>${sub}</small>` : ""}</span><input type="checkbox" class="switch" data-sw="${k}" /></label>`;
  sheet.innerHTML = `
    <div class="sheetbox">
      <div class="sheethead"><button type="button" class="secondary" data-close>← Назад</button><b>QR-код</b></div>
      <div class="qe-pv"><div class="qe-big" data-big></div><div class="qe-loc" data-loc aria-hidden="true"><i></i></div></div>
      <p class="set-foot qe-note">Так код выглядит в ролике. Справа — где он стоит в кадре.</p>
      <div class="set-cap">Вид</div>${seg("look", [["info", "Со сведениями"], ["code", "Только код"]])}
      <div data-only="info"><div class="set-cap">Строки</div>${seg("layout", [["row", "Горизонтально"], ["column", "Вертикально"]])}</div>
      <div class="set-cap">Размер</div>${seg("size", SIZES)}
      <div class="set-cap">Где</div>
      <div class="qe-places" data-places role="radiogroup" aria-label="Где">
        <span>Вверху</span>${PLACE_GRID[0].map(([v, t]) => `<button type="button" role="radio" data-v="${v}" aria-label="Вверху ${t.toLowerCase()}">${t}</button>`).join("")}
        <span>Внизу</span>${PLACE_GRID[1].map(([v, t]) => `<button type="button" role="radio" data-v="${v}" aria-label="Внизу ${t.toLowerCase()}">${t}</button>`).join("")}<i aria-hidden="true"></i>
        <button type="button" role="radio" class="qe-auto" data-v="auto">Как в виде</button>
      </div>
      <p class="set-foot">Справа внизу кнопки YouTube и Instagram, туда код не ставим. У видов с чёрными полосами код стоит на границе полосы, здесь выбирается сторона. Код на карточке можно двигать пальцем.</p>
      <div class="set-cap">Когда</div>${seg("when", WHEN)}
      <div data-only="info">
        <div class="set-cap">Сведения о суре</div>
        <div class="setlist">${sw("ar", "Название по-арабски")}${sw("ru", "Название по-русски")}${sw("origin", "Мекканская или мединская")}${sw("num", "Номер суры и джуз")}</div>
      </div>
      <div class="set-cap">Подпись</div>${seg("cta", [["auto", "Сама"], ["own", "Своя"], ["none", "Без подписи"]])}
      <div class="qe-own" data-own>
        <input type="text" class="qe-text" data-text maxlength="24" placeholder="Например: СКАНИРУЙ" autocomplete="off" enterkeyhint="done" />
        <div class="qe-colors" data-colors>${COLORS.map(([v, t]) => `<button type="button" data-v="${v}" aria-label="${t}" style="--c:${QR_CTA_COLORS[v]}"></button>`).join("")}</div>
      </div>
      <p class="set-foot" data-ctanote></p>
      <div data-only="ar"><div class="set-cap">Шрифт арабского названия</div><div class="qe-fonts" data-fonts="ar">${QR_AR_FONTS.map((f) => `<button type="button" data-v="${esc(f.id)}"><b dir="rtl" style="font-family:'${f.family}';font-weight:${f.weight}">${esc(inf.ar)}</b><small>${f.label}</small></button>`).join("")}</div></div>
      <div data-only="ru"><div class="set-cap">Шрифт строк</div><div class="qe-fonts" data-fonts="ru">${QR_RU_FONTS.map((f) => `<button type="button" data-v="${esc(f.id)}"><b style="font-family:'${f.family}';font-weight:${f.weight}">${esc(inf.ru)}</b><small>${f.label}</small></button>`).join("")}</div></div>
      <div class="set-cap">Ещё</div>
      <div class="setlist">${sw("motion", "Анимация появления", "Строки въезжают по одной")}${sw("logo", "Логотип в центре кода", "Ваш логотип из «Настройки → Логотип»")}</div>
      <div class="setlist set-reset"><button type="button" class="setitem" data-reset>Вернуть как было</button></div>
      <p class="lg-msg muted small" data-msg></p>
    </div>`;
  const q = (s) => sheet.querySelector(s);
  const qa = (s) => sheet.querySelectorAll(s);

  // ---------- образец ----------
  // Код рисуется в пикселях кадра 1080 × 1920 и уменьшается до окошка; появление играет заново на каждое изменение,
  // так видно и анимацию. Место в кадре — маленькая рамка справа (qrSpot, как в ролике).
  const W = 1080, H = 1920;
  let uid = 0;
  const paint = () => {
    const fonts = { ar: qrArFont(st.arFont), ru: qrRuFont(st.ruFont) };
    const lines = qrLinesFor(inf, kind, st);
    const g = qrGeom(lines, qrModuleFor(W, st.size), qrLayoutOfStyle(st), qrMeasure(fonts));
    const big = q("[data-big]"), bw = big.clientWidth || 240, bh = big.clientHeight || 180;
    const k = Math.min(0.62, (bw - 16) / g.w, (bh - 16) / g.h);
    const cq = (px) => `${(px * k).toFixed(2)}px`;
    big.innerHTML = qrHTML({ g, W, uid: `qe${++uid}`, logoUrl: st.logo ? logo || "" : "", cq, label: "QR-код", fonts, still: !st.motion });
    const lw = q("[data-loc]").clientWidth || 74, s = lw / W;
    const sp = qrSpot({ window: false, top: 0 }, W, H, g.w, g.h, false, null, st.place);
    Object.assign(q("[data-loc] i").style, { left: `${(sp.x * s).toFixed(1)}px`, top: `${(sp.y * s).toFixed(1)}px`, width: `${Math.max(3, g.w * s).toFixed(1)}px`, height: `${Math.max(3, g.h * s).toFixed(1)}px` });
  };
  // Шрифты строк подгружаются по требованию: до прихода шрифта мерки запасные, потом образец перерисовывается.
  const fontsReady = () => {
    if (!document.fonts?.load) return;
    const a = qrArFont(st.arFont), r = qrRuFont(st.ruFont);
    Promise.all([document.fonts.load(`${a.weight} 40px "${a.family}"`, inf.ar), document.fonts.load(`${r.weight} 40px "${r.family}"`, "СУРА")]).then(() => { if (current === handle) paint(); }, () => {});
  };

  // ---------- состояние кнопок ----------
  const render = () => {
    qa("[data-seg]").forEach((g) => g.querySelectorAll("button").forEach((b) => { const on = String(st[g.dataset.seg]) === b.dataset.v; b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on)); }));
    qa("[data-places] button").forEach((b) => { const on = b.dataset.v === st.place; b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on)); });
    qa("[data-sw]").forEach((x) => { x.checked = !!st[x.dataset.sw]; });
    q('[data-sw="logo"]').closest(".setitem").classList.toggle("qe-dim", !logo);
    qa("[data-colors] button").forEach((b) => b.classList.toggle("on", b.dataset.v === st.ctaColor));
    qa("[data-fonts]").forEach((g) => g.querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === st[g.dataset.fonts === "ar" ? "arFont" : "ruFont"])));
    const info = st.look === "info";
    const hasRu = (info && (st.ru || st.origin || st.num)) || (st.cta === "own" && st.ctaText) || (st.cta === "auto" && kind === "sources");
    qa('[data-only="info"]').forEach((x) => { x.hidden = !info; });
    q('[data-only="ar"]').hidden = !(info && st.ar);
    q('[data-only="ru"]').hidden = !hasRu;
    q("[data-own]").hidden = st.cta !== "own";
    if (document.activeElement !== q("[data-text]")) q("[data-text]").value = st.ctaText;
    q("[data-ctanote]").textContent = st.cta === "auto"
      ? "«Источники тафсира» красным, когда в ролике тафсир из «Цитат». Без тафсира подписи нет."
      : st.cta === "own" ? "До 24 знаков, в кадре заглавными. Подпись стоит и с тафсиром, и без него." : "Только код и сведения, без последней строки.";
    paint();
  };

  // ---------- сохранение ----------
  const msg = (text, bad = false) => { const m = q("[data-msg]"); m.textContent = text; m.classList.toggle("bad", bad); };
  let timer = 0, seq = 0;
  const persist = () => {
    clearTimeout(timer); timer = 0;
    const my = ++seq;
    msg("Сохраняю…");
    return api("/ui-prefs", { method: "PUT", body: JSON.stringify({ qr: st }) })
      .then(() => { if (my === seq) msg("✓ Сохранено"); return true; })
      .catch((e) => { if (my === seq) msg(`Не сохранилось: ${e.message}`, true); toast(e.message); return false; });
  };
  const changed = (haptic = true) => {
    if (haptic) tg?.HapticFeedback?.selectionChanged?.();
    render();
    onChange?.({ ...st });
    clearTimeout(timer); msg(""); timer = setTimeout(persist, 400);
  };

  qa("[data-seg]").forEach((g) => g.querySelectorAll("button").forEach((b) => (b.onclick = () => {
    if (st[g.dataset.seg] === b.dataset.v) return;
    st[g.dataset.seg] = b.dataset.v;
    if (g.dataset.seg === "cta" && b.dataset.v === "own" && !st.ctaText) setTimeout(() => q("[data-text]").focus(), 50);
    changed();
  })));
  qa("[data-places] button").forEach((b) => (b.onclick = () => {
    // Выбранное место сильнее сдвига пальцем на карточках: тот забывается (placeAt новее).
    st.place = b.dataset.v; st.placeAt = Date.now(); changed();
  }));
  qa("[data-sw]").forEach((x) => (x.onchange = () => { st[x.dataset.sw] = x.checked; changed(); }));
  qa("[data-colors] button").forEach((b) => (b.onclick = () => { st.ctaColor = b.dataset.v; changed(); }));
  qa("[data-fonts]").forEach((g) => g.querySelectorAll("button").forEach((b) => (b.onclick = () => {
    st[g.dataset.fonts === "ar" ? "arFont" : "ruFont"] = b.dataset.v; fontsReady(); changed();
  })));
  const text = q("[data-text]");
  text.addEventListener("input", () => {
    // Только буквы, цифры и простые знаки (как проверяет сервер); лишнее просто не печатается.
    const v = text.value.replace(/[^\u0400-\u04FFA-Za-z0-9 ·\-:!?.,«»"'@#/+&]/g, "").slice(0, 24);
    if (v !== text.value) text.value = v;
    st.ctaText = v; changed(false);
  });
  text.addEventListener("keydown", (e) => { if (e.key === "Enter") text.blur(); });
  q("[data-reset]").onclick = () => { Object.assign(st, QR_STYLE_DEFAULT, { placeAt: Date.now() }); fontsReady(); changed(); };

  // ---------- открыть и закрыть ----------
  const scrollY = window.scrollY;
  const lock = () => { Object.assign(document.body.style, { position: "fixed", top: `-${scrollY}px`, left: "0", right: "0" }); document.body.classList.add("noscroll"); tg?.disableVerticalSwipes?.(); };
  const unlock = () => { Object.assign(document.body.style, { position: "", top: "", left: "", right: "" }); document.body.classList.remove("noscroll"); window.scrollTo(0, scrollY); };
  let releaseBack = () => {};
  function close() {
    if (current !== handle) return;
    current = null;
    if (timer) persist();
    sheet.remove();
    unlock();
    releaseBack();
    onClose?.({ ...st });
  }
  const handle = { close };
  q("[data-close]").onclick = close;
  current = handle;
  document.body.append(sheet);
  lock();
  releaseBack = pushBack(close);
  render();
  fontsReady();
}
