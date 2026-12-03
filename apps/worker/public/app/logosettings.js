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
  return `Включён · ${CORNERS[info.corner].toLowerCase()}`;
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
  const st = { enabled: info.enabled, corner: info.corner, widthPx: info.widthPx, opacity: info.opacity };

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
      <div class="sheetbtns"><button type="button" class="primary" data-save>✓ Сохранить</button></div>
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
    img.style.left = img.style.right = img.style.top = img.style.bottom = "";
    img.style[st.corner.endsWith("Left") ? "left" : "right"] = `${Math.round(48 * s)}px`;
    img.style[st.corner.startsWith("top") ? "top" : "bottom"] = `${Math.round((st.corner.startsWith("top") ? 120 : 160) * s)}px`;
    q("[data-uplabel]").textContent = info.has ? "🔄 Заменить логотип" : "＋ Загрузить логотип";
    q("[data-del]").classList.toggle("hidden", !info.has);
    q("[data-opts]").classList.toggle("lg-off", !info.has);
    k("enabled").disabled = !info.has;
    k("enabled").checked = info.has && st.enabled;
    k("widthPx").value = st.widthPx;
    k("opacity").value = st.opacity;
    q('[data-out="widthPx"]').textContent = String(st.widthPx);
    q('[data-out="opacity"]').textContent = `${Math.round(st.opacity * 100)}%`;
    q("[data-corners]").querySelectorAll("button").forEach((b) => b.classList.toggle("on", b.dataset.v === st.corner));
    q("[data-sizes]").querySelectorAll("button").forEach((b) => b.classList.toggle("on", Number(b.dataset.v) === st.widthPx));
  };
  const saved = (x) => { info = x; Object.assign(st, { enabled: x.enabled, corner: x.corner, widthPx: x.widthPx, opacity: x.opacity }); onChange?.(x); render(); };
  const save = () => api("/logo", { method: "PUT", body: JSON.stringify({ enabled: info.has && st.enabled, corner: st.corner, widthPx: st.widthPx, opacity: st.opacity }) });

  q("[data-file]").onclick = (e) => { e.target.value = ""; };
  q("[data-file]").onchange = async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const lab = q("[data-uplabel]"); lab.textContent = "⏳ Загружаю…";
    try {
      const png = await toPng(f);
      const { uploadUrl } = await api("/logo", { method: "POST", body: "{}" });
      const r = await fetch(uploadUrl, { method: "PUT", body: png, headers: { "Content-Type": "image/png" } });
      if (!r.ok) throw new Error("Не получилось загрузить логотип. Попробуйте ещё раз.");
      info.has = true;
      st.enabled = true; // a new logo is meant to be used
      saved(await save());
      tg?.HapticFeedback?.notificationOccurred?.("success");
    } catch (err) { toast(err.message); render(); }
  };
  q("[data-del]").onclick = async () => {
    try { saved(await api("/logo", { method: "DELETE" })); } catch (err) { toast(err.message); }
  };
  k("enabled").onchange = () => { st.enabled = k("enabled").checked; render(); };
  q("[data-corners]").querySelectorAll("button").forEach((b) => (b.onclick = () => { st.corner = b.dataset.v; tg?.HapticFeedback?.selectionChanged?.(); render(); }));
  q("[data-sizes]").querySelectorAll("button").forEach((b) => (b.onclick = () => { st.widthPx = Number(b.dataset.v); tg?.HapticFeedback?.selectionChanged?.(); render(); }));
  k("widthPx").addEventListener("input", () => { st.widthPx = Number(k("widthPx").value); render(); });
  k("opacity").addEventListener("input", () => { st.opacity = Number(k("opacity").value); render(); });

  const onTgBack = () => close();
  function close() {
    if (current !== handle) return;
    current = null;
    sheet.remove();
    document.body.classList.remove("noscroll");
    tg?.BackButton?.offClick?.(onTgBack);
    tg?.BackButton?.hide?.();
    onClose?.();
  }
  const handle = { close };
  q("[data-close]").onclick = close;
  q("[data-save]").onclick = async () => {
    const btn = q("[data-save]"); btn.disabled = true; btn.textContent = "Сохраняю…";
    try {
      saved(await save());
      tg?.HapticFeedback?.notificationOccurred?.("success");
      close();
    } catch (err) { toast(err.message); btn.disabled = false; btn.textContent = "✓ Сохранить"; }
  };

  current = handle;
  document.body.append(sheet);
  document.body.classList.add("noscroll");
  tg?.BackButton?.onClick?.(onTgBack);
  tg?.BackButton?.show?.();
  render();
}
