// Full-screen viewer for photos and clips: the picture in its full stock size with pinch and
// double-tap zoom, clips play with sound controls, swipe left/right for neighbours, down to close.
// The action bar is drawn by the caller for the current item and redrawn after every action.
//
// openViewer({ list: () => items, index, key: (item) => string, actions: (item, i) => [{ label, cls?, run }] })
// `list` is read again after each action, so an action may remove the item: the viewer moves on.

const tg = window.Telegram?.WebApp;
let CSS_DONE = false;
const CSS = `
.mv { position: fixed; inset: 0; z-index: 1000; background: #000; display: flex; flex-direction: column;
  touch-action: none; user-select: none; -webkit-user-select: none; animation: mvIn .18s ease-out; }
@keyframes mvIn { from { opacity: 0; } to { opacity: 1; } }
.mv-top { position: absolute; top: 0; left: 0; right: 0; display: flex; align-items: center; justify-content: space-between;
  padding: calc(env(safe-area-inset-top, 0px) + 10px) 12px 10px; z-index: 2; background: linear-gradient(rgba(0,0,0,.6), transparent); }
.mv-top .mv-n { color: #fff; font-size: 14px; opacity: .8; }
.mv-x { width: 40px; height: 40px; margin: 0; padding: 0; border-radius: 50%; background: rgba(255,255,255,.14); color: #fff; font-size: 20px; line-height: 1; border: 0; }
.mv-stage { flex: 1; position: relative; overflow: hidden; display: grid; place-items: center; }
.mv-stage img, .mv-stage video { max-width: 100%; max-height: 100%; object-fit: contain; transform-origin: 0 0; will-change: transform; }
.mv-load { position: absolute; color: #fff; opacity: .6; font-size: 14px; }
.mv-bar, .mv-bar button { box-sizing: border-box; }
.mv-bar { display: flex; gap: 8px; padding: 10px 12px calc(env(safe-area-inset-bottom, 0px) + 12px); background: rgba(0,0,0,.75); }
.mv-bar button { flex: 1; min-width: 0; margin: 0; padding: 12px 6px; border-radius: 14px; font-size: 14px; font-weight: 700; border: 1px solid rgba(255,255,255,.14);
  background: rgba(255,255,255,.08); color: #fff; }
.mv-bar button.main { background: linear-gradient(135deg, #E2C27A, #C5A059 55%, #A98544); color: #111; border: 0; }
.mv-bar button.on { background: rgba(197,160,89,.2); border-color: #C5A059; color: #E3C886; }
.mv-nav { position: absolute; top: 50%; transform: translateY(-50%); width: 40px; height: 56px; margin: 0; padding: 0; border: 0;
  background: rgba(255,255,255,.08); color: #fff; font-size: 22px; z-index: 2; }
.mv-nav.l { left: 0; border-radius: 0 12px 12px 0; } .mv-nav.r { right: 0; border-radius: 12px 0 0 12px; }
@media (hover: none) { .mv-nav { display: none; } }
`;

export function openViewer({ list, index = 0, key = (x) => x.url, actions = () => [] }) {
  if (!CSS_DONE) { const st = document.createElement("style"); st.textContent = CSS; document.head.append(st); CSS_DONE = true; }
  let i = index;
  let curKey = key(list()[i] ?? {});
  const root = document.createElement("div"); root.className = "mv";
  root.innerHTML = `<div class="mv-top"><span class="mv-n"></span><button type="button" class="mv-x" aria-label="Закрыть">✕</button></div>
    <div class="mv-stage"></div><div class="mv-bar"></div>
    <button type="button" class="mv-nav l" aria-label="Назад">‹</button><button type="button" class="mv-nav r" aria-label="Дальше">›</button>`;
  const stage = root.querySelector(".mv-stage"), bar = root.querySelector(".mv-bar"), num = root.querySelector(".mv-n");
  // Lock the page under the viewer and keep Telegram from pulling the window down.
  const y = window.scrollY, body = document.body.style.cssText;
  document.body.style.cssText += `;position:fixed;top:${-y}px;left:0;right:0;overflow:hidden`;
  try { tg?.disableVerticalSwipes?.(); } catch { /* old Telegram */ }
  const onBack = () => close();
  try { tg?.BackButton?.show?.(); tg?.BackButton?.onClick?.(onBack); } catch { /* old Telegram */ }
  document.body.append(root);

  let media = null, z = { s: 1, x: 0, y: 0 };
  const apply = () => { if (media) media.style.transform = `translate(${z.x}px, ${z.y}px) scale(${z.s})`; };

  function show() {
    const items = list();
    if (!items.length) return close();
    const found = items.findIndex((x) => key(x) === curKey);
    i = found >= 0 ? found : Math.min(i, items.length - 1);
    const it = items[i]; curKey = key(it);
    num.textContent = items.length > 1 ? `${i + 1} из ${items.length}` : "";
    root.querySelector(".mv-nav.l").style.visibility = i > 0 ? "" : "hidden";
    root.querySelector(".mv-nav.r").style.visibility = i < items.length - 1 ? "" : "hidden";
    if (!media || media.dataset.key !== curKey) {
      stage.innerHTML = "";
      const load = document.createElement("div"); load.className = "mv-load"; load.textContent = "Загружаю…";
      stage.append(load);
      if (it.type === "video") {
        media = document.createElement("video");
        Object.assign(media, { controls: true, playsInline: true, autoplay: true, loop: true, preload: "auto" });
        media.setAttribute("playsinline", "");
        if (it.thumb) media.poster = it.thumb;
        media.onloadeddata = () => load.remove();
      } else {
        media = document.createElement("img");
        media.decoding = "async";
        // The preview shows at once; the full picture replaces it when it arrives.
        if (it.thumb && it.thumb !== it.url) { media.src = it.thumb; const full = new Image(); full.onload = () => { if (media?.dataset.key === curKey) media.src = it.url; load.remove(); }; full.onerror = () => load.remove(); full.src = it.url; }
        else { media.onload = () => load.remove(); }
        media.draggable = false;
      }
      media.onerror = () => { load.textContent = "Не удалось открыть"; };
      media.dataset.key = curKey;
      if (!media.src) media.src = it.url;
      stage.append(media);
      z = { s: 1, x: 0, y: 0 }; apply();
    }
    bar.innerHTML = "";
    for (const a of actions(it, i)) {
      const b = document.createElement("button"); b.type = "button"; b.className = a.cls || ""; b.textContent = a.label;
      b.onclick = async (e) => { e.stopPropagation(); await a.run(it); if (root.isConnected) show(); };
      bar.append(b);
    }
    bar.classList.toggle("hidden", !bar.children.length);
  }
  function go(d) {
    const items = list(), n = i + d;
    if (n < 0 || n >= items.length) { media && (media.style.transition = "transform .2s"); z.x = 0; apply(); return; }
    try { tg?.HapticFeedback?.selectionChanged?.(); } catch { /* old Telegram */ }
    i = n; curKey = key(items[n]); show();
  }
  function close() {
    root.remove();
    document.body.style.cssText = body; window.scrollTo(0, y);
    try { tg?.enableVerticalSwipes?.(); tg?.BackButton?.offClick?.(onBack); tg?.BackButton?.hide?.(); } catch { /* old Telegram */ }
    document.removeEventListener("keydown", onKey);
  }
  const onKey = (e) => { if (e.key === "Escape") close(); else if (e.key === "ArrowLeft") go(-1); else if (e.key === "ArrowRight") go(1); };
  document.addEventListener("keydown", onKey);
  root.querySelector(".mv-x").onclick = close;
  root.querySelector(".mv-nav.l").onclick = () => go(-1);
  root.querySelector(".mv-nav.r").onclick = () => go(1);

  // ---- gestures: pinch and pan to zoom, double tap, swipe to neighbours or down to close ----
  const pts = new Map();
  let start = null, lastTap = 0;
  const box = () => stage.getBoundingClientRect();
  const clampPan = () => {
    if (!media) return;
    if (z.s <= 1) { z = { s: 1, x: 0, y: 0 }; return; }
    const r = box();
    const fit = (size, room, off, v) => (size <= room ? (room - size) / 2 - off : Math.max(room - off - size, Math.min(-off, v)));
    z.x = fit(media.offsetWidth * z.s, r.width, media.offsetLeft, z.x);
    z.y = fit(media.offsetHeight * z.s, r.height, media.offsetTop, z.y);
  };
  const zoomAt = (s, cx, cy) => {
    // keep the point under the fingers in place: local point p = (c - offset - t) / s
    const r = box(), px = cx - r.left - media.offsetLeft, py = cy - r.top - media.offsetTop;
    const lx = (px - z.x) / z.s, ly = (py - z.y) / z.s;
    z.s = Math.max(1, Math.min(5, s)); z.x = px - lx * z.s; z.y = py - ly * z.s;
  };
  const isVideoCtl = (e) => media?.tagName === "VIDEO" && e.target === media && z.s === 1;
  stage.addEventListener("pointerdown", (e) => {
    if (isVideoCtl(e) && e.clientY > box().bottom - 70) return; // the video's own controls
    stage.setPointerCapture?.(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (media) media.style.transition = "";
    if (pts.size === 1) start = { x: e.clientX, y: e.clientY, z: { ...z }, t: Date.now(), mode: null };
    if (pts.size === 2) {
      const [a, b] = [...pts.values()];
      start = { d: Math.hypot(a.x - b.x, a.y - b.y), z: { ...z }, mode: "pinch" };
    }
  });
  stage.addEventListener("pointermove", (e) => {
    if (!pts.has(e.pointerId) || !start || !media) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pts.size === 2 && media.tagName === "IMG") {
      const [a, b] = [...pts.values()];
      z = { ...start.z }; zoomAt(start.z.s * Math.hypot(a.x - b.x, a.y - b.y) / start.d, (a.x + b.x) / 2, (a.y + b.y) / 2); apply();
      return;
    }
    if (pts.size !== 1 || start.mode === "pinch") return;
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    if (z.s > 1) { z.x = start.z.x + dx; z.y = start.z.y + dy; apply(); return; }
    if (!start.mode && Math.hypot(dx, dy) > 10) start.mode = Math.abs(dx) > Math.abs(dy) ? "h" : "v";
    if (start.mode === "h") { z.x = dx; apply(); }
    if (start.mode === "v" && dy > 0) { z.y = dy; apply(); root.style.background = `rgba(0,0,0,${Math.max(0.3, 1 - dy / 400)})`; }
  });
  const up = (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (!start || !media) return;
    if (start.mode === "pinch") { if (pts.size === 0) { clampPan(); media.style.transition = "transform .2s"; apply(); start = null; } return; }
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    media.style.transition = "transform .2s";
    const tap = Math.hypot(dx, dy) < 10 && Date.now() - start.t < 300;
    if (tap && media.tagName === "IMG") {
      // double tap: zoom in where tapped, or back out
      if (Date.now() - lastTap < 320) { lastTap = 0; if (z.s > 1) z = { s: 1, x: 0, y: 0 }; else zoomAt(2.5, e.clientX, e.clientY); clampPan(); }
      else lastTap = Date.now();
      apply();
    } else if (z.s > 1) { clampPan(); apply(); }
    else if (start.mode === "h" && Math.abs(dx) > 60) go(dx < 0 ? 1 : -1);
    else if (start.mode === "v" && dy > 100) return close();
    else { z = { s: 1, x: 0, y: 0 }; apply(); }
    root.style.background = "";
    start = null;
  };
  stage.addEventListener("pointerup", up);
  stage.addEventListener("pointercancel", up);
  stage.addEventListener("wheel", (e) => { if (media?.tagName !== "IMG") return; e.preventDefault(); zoomAt(z.s * (e.deltaY < 0 ? 1.15 : 0.87), e.clientX, e.clientY); clampPan(); apply(); }, { passive: false });

  show();
  return { close, refresh: show };
}
