// «Настройки → Логотип»: the user's logo, uploaded once, and a switch that puts it on every new video.
// Saved on the server (GET/PUT/DELETE /api/logo); every branch (Видео, Текст или аудио, Коран) takes it when
// the video is built. Opened from the main app's «Настройки» and from the logo line in each branch.

const tg = window.Telegram?.WebApp;

export const CORNERS = { topLeft: "Вверху слева", topRight: "Вверху справа", bottomLeft: "Внизу слева", bottomRight: "Внизу справа" };
const SIZES = [[120, "Маленький"], [180, "Средний"], [260, "Крупный"]];
const MAX_SIDE = 800; // the logo is shrunk to this before upload: the video is 1080 px wide

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

/** «Включён · вверху справа» / «Выключен» / «Не загружен»: the short line in «Настройки» and in a branch. */
export function logoSummary(info) {
  if (!info) return "…";
  if (!info.has) return "Не загружен: нажмите, чтобы загрузить";
  if (!info.enabled) return "Выключен";
  return `Включён · ${info.x !== undefined && info.y !== undefined ? "своё место" : CORNERS[info.corner].toLowerCase()}`;
}

/** Any picture → PNG no wider or taller than MAX_SIDE, keeping transparency. */
async function toPng(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error("Не получилось открыть картинку. Нужен PNG, JPG или WebP.")); i.src = url; });
    const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return await new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error("Не получилось подготовить картинку."))), "image/png"));
  } finally { URL.revokeObjectURL(url); }
}

let current = null;
export function logoSettingsOpen() { return Boolean(current); }
export function closeLogoSettings() { if (!current) return false; current.close(); return true; }

/** Open the sheet. `api(path, opts)` and `toast(msg)` come from the page; `onChange(info)` gets every saved state. */
export async function openLogoSettings({ api, toast, onChange, onClose } = {}) {
  if (current) return;
  let info = await api("/logo");
  // x, y: a place set by hand in the style editor; it is kept until a corner is chosen here.
  const st = { enabled: info.enabled, corner: info.corner, widthPx: info.widthPx, opacity: info.opacity, x: info.x, y: info.y };
  const free = () => st.x !== undefined && st.y !== undefined;

  const sheet = el("div", "sheet lg");
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-label", "Логотип");
  sheet.innerHTML = `
    <div class="sheetbox">
      <div class="sheethead"><button type="button" class="secondary" data-close>← Назад</button><b>🖼 Логотип</b></div>
      <p class="muted">Загрузите логотип один раз. Пока переключатель включён, он ставится на каждый новый ролик во всех ветках: Видео, Текст или аудио, Коран.</p>
      <div class="lg-row">
        <div class="lg-frame" data-frame><span class="lg-sub">Ваш ролик</span><img data-img alt="Логотип" /></div>
        <div class="lg-side">
          <label class="file small lg-up"><input data-file type="file" accept="image/png,image/jpeg,image/webp" /><span data-uplabel>＋ Загрузить логотип</span></label>
          <p class="muted small">Лучше PNG с прозрачным фоном.</p>
          <button type="button" class="secondary small danger hidden" data-del>🗑 Удалить логотип</button>
        </div>
      </div>
      <div data-opts>
        <label class="fxhead lg-switch"><span>Ставить логотип на ролики</span><input data-k="enabled" type="checkbox" class="switch" /></label>
        <div class="flabel">Где</div>
        <div class="lg-corners" data-corners>${Object.entries(CORNERS).map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join("")}</div>
        <div class="flabel">Размер</div>
        <div class="lg-corners lg-sizes" data-sizes>${SIZES.map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join("")}</div>
        <label>Точнее: <b data-out="widthPx"></b> px из 1080
          <input data-k="widthPx" type="range" min="60" max="400" step="10" />
        </label>
        <label>Прозрачность: <b data-out="opacity"></b>
          <input data-k="opacity" type="range" min="0.1" max="1" step="0.05" />
        </label>
      </div>
      <div class="sheetbtns"><p class="lg-msg muted small" data-msg></p><button type="button" class="primary" data-save>✓ Готово</button></div>
    </div>`;
  const q = (s) => sheet.querySelector(s);
  const k = (name) => q(`[data-k="${name}"]`);

  const render = () => {
    const img = q("[data-img]");
    img.classList.toggle("hidden", !info.has);
    if (info.has && info.url && img.dataset.src !== info.url) { img.src = info.url; img.dataset.src = info.url; }
    // The frame stands for a 1080 px wide video; margins as in the render (48 px from the side, 120 / 160 px from top / bottom).
    const fw = q("[data-frame]").clientWidth || 120;
    const s = fw / 1080;
    img.style.width = `${Math.round(st.widthPx * s)}px`;
    img.style.opacity = String(st.opacity);
    img.style.left = img.style.right = img.style.top = img.style.bottom = img.style.transform = "";
    if (free()) {
      // its own place from the style editor: the logo's middle as parts of the frame
      img.style.left = `${st.x * 100}%`; img.style.top = `${st.y * 100}%`; img.style.transform = "translate(-50%, -50%)";
    } else {
      img.style[st.corner.endsWith("Left") ? "left" : "right"] = `${Math.round(48 * s)}px`;
      img.style[st.corner.startsWith("top") ? "top" : "bottom"] = `${Math.round((st.corner.startsWith("top") ? 120 : 160) * s)}px`;
    }
    q("[data-uplabel]").textContent = info.has ? "🔄 Заменить логотип" : "＋ Загрузить логотип";
    q("[data-del]").classList.toggle("hidden", !info.has);
    q("[data-opts]").classList.toggle("lg-off", !info.has);
    k("enabled").disabled = !info.has;
    k("enabled").checked = info.has && st.enabled;
    k("widthPx").value = st.widthPx;
    k("opacity").value = st.opacity;
    q('[data-out="widthPx"]').textContent = String(st.widthPx);
    q('[data-out="opacity"]').textContent = `${Math.round(st.opacity * 100)}%`;
    q("[data-corners]").querySelectorAll("button").forEach((b) => b.classList.toggle("on", !free() && b.dataset.v === st.corner));
    q("[data-sizes]").querySelectorAll("button").forEach((b) => b.classList.toggle("on", Number(b.dataset.v) === st.widthPx));
  };
  // Every change is saved by itself a moment later; «Готово» only waits for the last save. A save that does not
  // answer in 20 s shows an error here in the sheet (a Telegram alert can fail to open), and the buttons never stay stuck.
  const msg = (text, bad = false) => { const m = q("[data-msg]"); m.textContent = text; m.classList.toggle("bad", bad); };
  const timeout = (p, what) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(`${what} не ответило. Проверьте интернет и попробуйте ещё раз.`)), 20000))]);
  const put = () => timeout(api("/logo", { method: "PUT", body: JSON.stringify({ enabled: info.has && st.enabled, corner: st.corner, widthPx: st.widthPx, opacity: st.opacity, ...(free() ? { x: st.x, y: st.y } : {}) }) }), "Сохранение");
  let timer = 0, seq = 0, dirty = false, last = Promise.resolve(true);
  const persist = () => {
    clearTimeout(timer); timer = 0;
    const my = ++seq;
    msg("Сохраняю…");
    last = put().then((x) => {
      info = { ...info, has: x.has, url: x.url };
      onChange?.(x);
      if (my === seq) { dirty = false; msg("✓ Сохранено"); }
      return true;
    }).catch((err) => { if (my === seq) msg(err.message, true); return false; });
    return last;
  };
  const changed = () => { dirty = true; render(); clearTimeout(timer); msg(""); timer = setTimeout(persist, 500); };

  q("[data-file]").onclick = (e) => { e.target.value = ""; };
  q("[data-file]").onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const lab = q("[data-uplabel]"); lab.textContent = "⏳ Загружаю…";
    try {
      msg("Загружаю логотип…");
      const png = await toPng(f);
      const { uploadUrl } = await timeout(api("/logo", { method: "POST", body: "{}" }), "Сервер");
      const r = await timeout(fetch(uploadUrl, { method: "PUT", body: png, headers: { "Content-Type": "image/png" } }), "Загрузка");
      if (!r.ok) throw new Error("Не получилось загрузить логотип. Попробуйте ещё раз.");
      info.has = true;
      st.enabled = true; // a new logo is meant to be used
      render();
      if (await persist()) tg?.HapticFeedback?.notificationOccurred?.("success");
    } catch (err) { msg(err.message, true); }
    render();
  };
  q("[data-del]").onclick = async () => {
    clearTimeout(timer); timer = 0; seq++;
    msg("Удаляю…");
    try {
      const x = await timeout(api("/logo", { method: "DELETE" }), "Удаление");
      info = x; st.enabled = false; dirty = false; onChange?.(x); render(); msg("Логотип удалён");
    } catch (err) { msg(err.message, true); }
  };
  k("enabled").onchange = () => { st.enabled = k("enabled").checked; changed(); };
  q("[data-corners]").querySelectorAll("button").forEach((b) => (b.onclick = () => { st.corner = b.dataset.v; st.x = st.y = undefined; tg?.HapticFeedback?.selectionChanged?.(); changed(); }));
  q("[data-sizes]").querySelectorAll("button").forEach((b) => (b.onclick = () => { st.widthPx = Number(b.dataset.v); tg?.HapticFeedback?.selectionChanged?.(); changed(); }));
  k("widthPx").addEventListener("input", () => { st.widthPx = Number(k("widthPx").value); changed(); });
  k("opacity").addEventListener("input", () => { st.opacity = Math.round(Number(k("opacity").value) * 100) / 100; changed(); });

  const onTgBack = () => close();
  function close() {
    if (current !== handle) return;
    current = null;
    clearTimeout(timer);
    sheet.remove();
    unlock();
    tg?.BackButton?.offClick?.(onTgBack);
    tg?.BackButton?.hide?.();
    onClose?.();
  }
  const handle = { close };
  q("[data-close]").onclick = close;
  q("[data-save]").onclick = async () => {
    const btn = q("[data-save]"); btn.disabled = true; btn.textContent = "Сохраняю…";
    try {
      const ok = timer || dirty ? await persist() : await last;
      if (ok) { tg?.HapticFeedback?.notificationOccurred?.("success"); close(); }
    } finally { btn.disabled = false; btn.textContent = "✓ Готово"; }
  };

  // A real modal: the page under it neither scrolls nor takes taps, and a swipe does not pull the Mini App down.
  const scrollY = window.scrollY;
  function lock() {
    Object.assign(document.body.style, { position: "fixed", top: `-${scrollY}px`, left: "0", right: "0" });
    document.body.classList.add("noscroll");
    tg?.disableVerticalSwipes?.();
  }
  function unlock() {
    Object.assign(document.body.style, { position: "", top: "", left: "", right: "" });
    document.body.classList.remove("noscroll");
    window.scrollTo(0, scrollY);
  }

  current = handle;
  document.body.append(sheet);
  lock();
  tg?.BackButton?.onClick?.(onTgBack);
  tg?.BackButton?.show?.();
  render();
}
