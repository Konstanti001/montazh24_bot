// Full-screen viewer for photos and clips: the picture in its full stock size with pinch and
// double-tap zoom, swipe left/right for neighbours, down to close.
// A clip has our own controls (Mi 2026-12-24: «в предпросмотре нету паузы… нажал — пауза, отпустил, как обычно… крестик
// только один есть»): the system ones never showed in Telegram on iPhone under our gestures. A tap pauses and plays; a
// finger held on the picture pauses and hides everything (to catch a QR code with a camera), lifting it plays on; below
// are play/pause, the time line with the time, and sound. Numbers: touch targets 44 px (HIG), text 13 px, the line moves
// by transform only.
// The action bar is drawn by the caller for the current item and redrawn after every action.
//
// openViewer({ list: () => items, index, key: (item) => string, actions: (item, i) => [{ label, cls?, run }], onClose })
// `list` is read again after each action, so an action may remove the item: the viewer moves on. A clip may start from
// its `at` second; `onClose(second)` gets the place it was closed at.
//
// mountPlayer(box, { url, sec }): the same controls on a page, in the clip's own frame.
//
// Both take `layer`, the screen of a social network over the clip (`shortsLayer` in ytlayer.js). It is put into the clip's
// frame and dresses the frame itself; in the viewer a capsule beside ✕ switches it.
import { pushBack } from "./backstack.js";

const tg = window.Telegram?.WebApp;
let CSS_DONE = false;
const CSS = `
.mv { position: fixed; inset: 0; z-index: 1000; background: #000; display: flex; flex-direction: column;
  touch-action: none; user-select: none; -webkit-user-select: none; animation: mvIn .18s ease-out; }
@keyframes mvIn { from { opacity: 0; } to { opacity: 1; } }
.mv-top { position: absolute; top: 0; left: 0; right: 0; display: flex; align-items: center; gap: 8px;
  padding: calc(max(env(safe-area-inset-top, 0px), var(--tg-top, 0px)) + 10px) 12px 10px; z-index: 2; background: linear-gradient(rgba(0,0,0,.6), transparent); }
.mv-top .mv-n { margin-right: auto; color: #fff; font-size: 14px; opacity: .8; }
.mv-top .mv-lay { width: auto; height: 40px; margin: 0; padding: 0 14px; border: 0; border-radius: 20px; background: rgba(255,255,255,.14); color: #fff; font-size: 14px; font-weight: 600; }
.mv-top .mv-lay[aria-pressed="true"] { background: #fff; color: #0F0F0F; }
.mv-x { width: 40px; height: 40px; margin: 0; padding: 0; border-radius: 50%; background: rgba(255,255,255,.14); color: #fff; font-size: 20px; line-height: 1; border: 0; }
.mv-stage { flex: 1; position: relative; overflow: hidden; display: grid; place-items: center; }
.mv-stage img, .mv-stage video { max-width: 100%; max-height: 100%; object-fit: contain; transform-origin: 0 0; will-change: transform; }
.mv.lay .mv-stage { container-type: size; }
.mv-fr { position: relative; display: grid; place-items: center; width: 100%; height: 100%; }
.mv-fr.yt { width: min(100cqw, 100cqh * 440 / 956); height: auto; }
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
.mv { -webkit-touch-callout: none; }
.mv-bar.hidden { display: none; }
.mv-top, .mv-ctl, .mv-big { transition: opacity .2s cubic-bezier(.2, 0, 0, 1); }
.mv.held .mv-top, .mv.held .mv-ctl, .mv.held .mv-big { opacity: 0; }
.mv-ctl { position: absolute; left: 0; right: 0; bottom: 0; z-index: 2; display: flex; align-items: center; gap: 4px; box-sizing: border-box;
  padding: 24px 8px 4px; background: linear-gradient(transparent, rgba(0,0,0,.65)); color: #fff; }
.mv.nobar .mv-ctl { padding-bottom: calc(env(safe-area-inset-bottom, 0px) + 8px); }
.mv-ctl button { flex: none; width: 44px; height: 44px; margin: 0; padding: 0; border: 0; border-radius: 50%; background: none; color: #fff; display: grid; place-items: center; }
.mv-ctl svg, .mv-big svg { width: 24px; height: 24px; fill: currentColor; }
.mv-ctl .mv-t { flex: none; min-width: 78px; padding-right: 4px; font-size: 13px; font-variant-numeric: tabular-nums; text-align: right; opacity: .9; }
.mv-seek { flex: 1; min-width: 0; height: 44px; position: relative; touch-action: none; cursor: pointer; }
.mv-seek::before, .mv-seek i { content: ""; position: absolute; left: 0; right: 0; top: 20px; height: 4px; border-radius: 2px; background: rgba(255,255,255,.3); }
.mv-seek i { background: #fff; transform-origin: 0 50%; transform: scaleX(0); }
.mv-seek b { position: absolute; left: -7px; top: 15px; width: 14px; height: 14px; border-radius: 50%; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.4); will-change: transform; }
.mv-big { position: absolute; left: 50%; top: 50%; width: 64px; height: 64px; margin: -32px 0 0 -32px; border-radius: 50%; background: rgba(0,0,0,.45);
  color: #fff; display: grid; place-items: center; pointer-events: none; opacity: 0; }
.mv-big svg { width: 30px; height: 30px; }
.mv.paused .mv-big { opacity: 1; }
/* The player on a page: the frame takes the clip's own shape, a finger on the picture still scrolls the page. */
.mv-in { position: relative; overflow: hidden; border-radius: 12px; background: #000; color: #fff; container-type: inline-size;
  user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
.mv-in video { display: block; width: 100%; height: 100%; object-fit: contain; cursor: pointer; touch-action: manipulation; }
.mv-in.paused .mv-big { opacity: 1; }
.mv-in .mv-seek { touch-action: pan-y; }
.mv-in .mv-full { position: absolute; top: 0; right: 0; z-index: 3; width: 44px; height: 44px; margin: 0; padding: 0; border: 0; border-radius: 0;
  background: none; color: #fff; display: grid; place-items: center; }
.mv-in .mv-full::before { content: ""; position: absolute; inset: 4px; border-radius: 50%; background: rgba(0,0,0,.45); }
.mv-in .mv-full svg { position: relative; width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.mv-in button:active { opacity: .6; }
.mv-in .mv-wait { position: absolute; left: 50%; top: 50%; width: 32px; height: 32px; margin: -16px 0 0 -16px; box-sizing: border-box; border-radius: 50%;
  border: 3px solid rgba(255,255,255,.3); border-top-color: #fff; pointer-events: none; display: none; }
.mv-in.wait .mv-wait { display: block; animation: mvSpin .8s linear infinite; }
@keyframes mvSpin { to { transform: rotate(360deg); } }
@container (max-width: 250px) { .mv-in .mv-ctl .mv-t { display: none; } }
@media (prefers-reduced-motion: reduce) { .mv-top, .mv-ctl, .mv-big { transition: none; } .mv-in.wait .mv-wait { animation-duration: 2.4s; } }
`;
function addCss() {
  if (CSS_DONE) return;
  const st = document.createElement("style"); st.textContent = CSS; document.head.append(st); CSS_DONE = true;
}
const IC = {
  play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.1v13.8a1 1 0 0 0 1.5.9l11.3-6.9a1 1 0 0 0 0-1.8L9.5 4.2A1 1 0 0 0 8 5.1Z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4.5" width="4.5" height="15" rx="1.2"/><rect x="13.5" y="4.5" width="4.5" height="15" rx="1.2"/></svg>',
  sound: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5a1 1 0 0 0 1 1h3l4.3 3.7a1 1 0 0 0 1.7-.8V5.6a1 1 0 0 0-1.7-.8L8 8.5H5a1 1 0 0 0-1 1Z"/><path d="M16.5 8.2a5.4 5.4 0 0 1 0 7.6M18.9 5.8a8.8 8.8 0 0 1 0 12.4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  full: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7"/></svg>',
  mute: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.5v5a1 1 0 0 0 1 1h3l4.3 3.7a1 1 0 0 0 1.7-.8V5.6a1 1 0 0 0-1.7-.8L8 8.5H5a1 1 0 0 0-1 1Z"/><path d="m17 9.5 5 5m0-5-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
};
const clock = (s) => { const n = Math.max(0, Math.floor(s || 0)); return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`; };

/**
 * Our controls for a clip: play/pause, the time line, sound. Returns what the gestures need. `sec`: the length the page
 * knows before the file does; `ready`: whether the big «play» may already stand on the picture.
 */
function videoControls(root, stage, v, { sec = 0, ready = () => v.readyState >= 2 } = {}) {
  const ctl = document.createElement("div"); ctl.className = "mv-ctl";
  ctl.innerHTML = `<button type="button" class="mv-pp" aria-label="Пауза">${IC.pause}</button>`
    + `<div class="mv-seek" role="slider" tabindex="0" aria-label="Время ролика" aria-valuemin="0" aria-valuemax="0" aria-valuenow="0"><i></i><b></b></div>`
    + `<span class="mv-t">0:00 / 0:00</span><button type="button" class="mv-snd" aria-label="Выключить звук">${IC.sound}</button>`;
  const big = document.createElement("div"); big.className = "mv-big"; big.innerHTML = IC.play;
  stage.append(big, ctl);
  const pp = ctl.querySelector(".mv-pp"), seek = ctl.querySelector(".mv-seek"), fill = seek.querySelector("i"), knob = seek.querySelector("b"),
    time = ctl.querySelector(".mv-t"), snd = ctl.querySelector(".mv-snd");
  let raf = 0, drag = false;
  const dur = () => (Number.isFinite(v.duration) ? v.duration : sec);
  const line = (t = v.currentTime) => {
    const d = dur(), k = d ? Math.min(1, Math.max(0, t / d)) : 0;
    fill.style.transform = `scaleX(${k})`; knob.style.transform = `translateX(${k * seek.clientWidth}px)`;
    time.textContent = `${clock(t)} / ${clock(d)}`;
    seek.setAttribute("aria-valuemax", String(Math.round(d))); seek.setAttribute("aria-valuenow", String(Math.round(t)));
  };
  const tick = () => { raf = 0; if (!v.isConnected) return; if (!drag) line(); if (!v.paused) raf = requestAnimationFrame(tick); };
  const state = () => {
    root.classList.toggle("paused", v.paused && ready() && !root.classList.contains("held"));
    pp.innerHTML = v.paused ? IC.play : IC.pause; pp.setAttribute("aria-label", v.paused ? "Играть" : "Пауза");
    if (!v.paused && !raf) raf = requestAnimationFrame(tick);
  };
  const toggle = () => { if (v.paused) v.play().catch(() => {}); else v.pause(); };
  for (const ev of ["play", "pause", "loadeddata"]) v.addEventListener(ev, state);
  for (const ev of ["timeupdate", "durationchange", "loadedmetadata", "seeked"]) v.addEventListener(ev, () => { if (!drag) line(); });
  v.addEventListener("volumechange", () => { snd.innerHTML = v.muted ? IC.mute : IC.sound; snd.setAttribute("aria-label", v.muted ? "Включить звук" : "Выключить звук"); });
  pp.onclick = toggle;
  snd.onclick = () => { v.muted = !v.muted; };
  // The time line: the finger drags the knob, the picture follows.
  const at = (e) => { const r = seek.getBoundingClientRect(); return Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * dur(); };
  seek.addEventListener("pointerdown", (e) => { if (!dur()) return; drag = true; seek.setPointerCapture?.(e.pointerId); const t = at(e); line(t); v.currentTime = t; });
  seek.addEventListener("pointermove", (e) => { if (!drag) return; const t = at(e); line(t); v.currentTime = t; });
  const drop = () => { drag = false; };
  seek.addEventListener("pointerup", drop); seek.addEventListener("pointercancel", drop);
  seek.addEventListener("keydown", (e) => {
    const d = e.key === "ArrowRight" ? 5 : e.key === "ArrowLeft" ? -5 : 0;
    if (!d) return;
    e.preventDefault(); e.stopPropagation(); v.currentTime = Math.min(dur(), Math.max(0, v.currentTime + d));
  });
  state(); line();
  return { toggle, state };
}

/**
 * A clip on a page (Mi 2026-12-24: the trial reel opens right in its thread): a tap on the picture pauses and plays, the
 * button in the top right corner opens the viewer from the same second and brings the place back. Nothing plays by
 * itself; the page pauses the returned <video> when it hides it. `sec`: the length, when the page already knows it.
 */
export function mountPlayer(box, { url, sec = 0, layer = null }) {
  addCss();
  box.classList.add("mv-in");
  box.innerHTML = `<video playsinline webkit-playsinline preload="metadata"></video><i class="mv-wait"></i><button type="button" class="mv-full" aria-label="На весь экран">${IC.full}</button>`;
  const v = box.querySelector("video");
  v.disablePictureInPicture = true;
  const vc = videoControls(box, box, v, { sec, ready: () => true });
  // The still picture is taken from the end of the first second (the first frame may be empty), the clip starts from 0.
  let begun = false;
  const begin = () => { v.currentTime = 0; };
  v.addEventListener("play", () => {
    begun = true;
    if (v.currentTime < 1) { if (v.readyState) begin(); else v.addEventListener("loadedmetadata", begin, { once: true }); }
  }, { once: true });
  const wait = (on) => box.classList.toggle("wait", on);
  v.addEventListener("play", () => wait(v.readyState < 3));
  v.addEventListener("waiting", () => wait(!v.paused));
  for (const ev of ["playing", "pause", "error"]) v.addEventListener(ev, () => wait(false));
  v.onclick = () => { if (!layer?.about(false)) vc.toggle(); };
  layer?.mount(box);
  box.querySelector(".mv-full").onclick = () => {
    v.pause();
    openViewer({ list: () => [{ url, type: "video", at: begun ? v.currentTime : 0 }], layer, onClose: (t) => { begun = true; v.currentTime = t; } });
  };
  v.src = `${url}#t=0.9`;
  return v;
}

export function openViewer({ list, index = 0, key = (x) => x.url, actions = () => [], layer = null, onClose = () => {} }) {
  addCss();
  let i = index;
  let curKey = key(list()[i] ?? {});
  const root = document.createElement("div"); root.className = layer ? "mv lay" : "mv";
  root.innerHTML = `<div class="mv-top"><span class="mv-n"></span>${layer ? `<button type="button" class="mv-lay">${layer.name}</button>` : ""}<button type="button" class="mv-x" aria-label="Закрыть">✕</button></div>
    <div class="mv-stage"></div><div class="mv-bar"></div>
    <button type="button" class="mv-nav l" aria-label="Назад">‹</button><button type="button" class="mv-nav r" aria-label="Дальше">›</button>`;
  const stage = root.querySelector(".mv-stage"), bar = root.querySelector(".mv-bar"), num = root.querySelector(".mv-n");
  // Lock the page under the viewer and keep Telegram from pulling the window down.
  const y = window.scrollY, body = document.body.style.cssText;
  document.body.style.cssText += `;position:fixed;top:${-y}px;left:0;right:0;overflow:hidden`;
  try { tg?.disableVerticalSwipes?.(); } catch { /* old Telegram */ }
  const onBack = () => close();
  const releaseBack = pushBack(onBack);
  document.body.append(root);

  // `frame`: what the fingers move — the picture itself, or the clip together with the layer over it.
  let media = null, frame = null, z = { s: 1, x: 0, y: 0 }, vc = null, unlayer = null;
  const apply = () => { if (media) frame.style.transform = `translate(${z.x}px, ${z.y}px) scale(${z.s})`; };
  const lay = root.querySelector(".mv-lay");
  if (lay) lay.onclick = () => layer.toggle();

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
      unlayer?.(); unlayer = null;
      stage.innerHTML = ""; vc = null; root.classList.remove("paused", "held");
      const load = document.createElement("div"); load.className = "mv-load"; load.textContent = "Загружаю…";
      stage.append(load);
      if (it.type === "video") {
        media = document.createElement("video");
        Object.assign(media, { controls: false, playsInline: true, autoplay: true, loop: true, preload: "auto" });
        media.setAttribute("webkit-playsinline", ""); media.disablePictureInPicture = true;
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
      if (!media.src) media.src = it.at ? `${it.url}#t=${it.at.toFixed(2)}` : it.url;
      frame = media;
      if (layer && it.type === "video") { frame = document.createElement("div"); frame.className = "mv-fr"; frame.append(media); }
      stage.append(frame);
      // The tap that opened the viewer lets the clip play with sound, whatever the phone thinks of autoplay.
      if (it.type === "video") { vc = videoControls(root, frame === media ? stage : frame, media); media.play().catch(() => {}); }
      if (frame !== media) unlayer = layer.mount(frame, { full: true, onChange: (on) => lay.setAttribute("aria-pressed", String(on)) });
      z = { s: 1, x: 0, y: 0 }; apply();
    }
    bar.innerHTML = "";
    for (const a of actions(it, i)) {
      const b = document.createElement("button"); b.type = "button"; b.className = a.cls || ""; b.textContent = a.label;
      b.onclick = async (e) => { e.stopPropagation(); await a.run(it); if (root.isConnected) show(); };
      bar.append(b);
    }
    bar.classList.toggle("hidden", !bar.children.length);
    root.classList.toggle("nobar", !bar.children.length);
  }
  function go(d) {
    const items = list(), n = i + d;
    if (n < 0 || n >= items.length) { media && (frame.style.transition = "transform .2s"); z.x = 0; apply(); return; }
    try { tg?.HapticFeedback?.selectionChanged?.(); } catch { /* old Telegram */ }
    i = n; curKey = key(items[n]); show();
  }
  function close() {
    clearTimeout(holdT);
    const at = media?.tagName === "VIDEO" ? media.currentTime : 0;
    unlayer?.(); layer?.about(false);
    root.remove();
    document.body.style.cssText = body; window.scrollTo(0, y);
    releaseBack();
    document.removeEventListener("keydown", onKey);
    onClose(at);
  }
  const onKey = (e) => {
    if (e.key === "Escape") close(); else if (e.key === "ArrowLeft") go(-1); else if (e.key === "ArrowRight") go(1);
    else if (e.key === " " && vc && !e.target.closest?.("button")) { e.preventDefault(); vc.toggle(); }
  };
  document.addEventListener("keydown", onKey);
  root.querySelector(".mv-x").onclick = close;
  root.querySelector(".mv-nav.l").onclick = () => go(-1);
  root.querySelector(".mv-nav.r").onclick = () => go(1);

  // ---- gestures: pinch and pan to zoom, double tap, swipe to neighbours or down to close ----
  const pts = new Map();
  let start = null, lastTap = 0;
  // A finger held on a clip: pause and a clean picture while it is down (Mi: «нажал — пауза, отпустил»).
  const HOLD_MS = 220;
  let holdT = 0, held = null;
  const holdEnd = () => {
    clearTimeout(holdT); holdT = 0;
    if (!held) return false;
    const play = held.play; held = null;
    root.classList.remove("held");
    if (play && media?.tagName === "VIDEO") media.play().catch(() => {});
    vc?.state();
    return true;
  };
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
  stage.addEventListener("pointerdown", (e) => {
    if (e.target.closest(".mv-ctl, [data-own]")) return; // our controls of the clip and the layer's own work by themselves
    stage.setPointerCapture?.(e.pointerId);
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (media) frame.style.transition = "";
    if (pts.size === 1) start = { x: e.clientX, y: e.clientY, z: { ...z }, t: Date.now(), mode: null };
    clearTimeout(holdT); holdT = 0;
    if (pts.size === 1 && media?.tagName === "VIDEO") {
      holdT = setTimeout(() => {
        holdT = 0;
        if (!media || media.tagName !== "VIDEO" || pts.size !== 1 || start?.mode) return;
        held = { play: !media.paused }; root.classList.add("held"); media.pause();
      }, HOLD_MS);
    }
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
    if (held) return; // the finger holds the pause: the picture stays where it is
    if (!start.mode && Math.hypot(dx, dy) > 10) { start.mode = Math.abs(dx) > Math.abs(dy) ? "h" : "v"; clearTimeout(holdT); holdT = 0; }
    if (start.mode === "h") { z.x = dx; apply(); }
    if (start.mode === "v" && dy > 0) { z.y = dy; apply(); root.style.background = `rgba(0,0,0,${Math.max(0.3, 1 - dy / 400)})`; }
  });
  const up = (e) => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    if (holdEnd()) { start = null; return; }
    if (!start || !media) return;
    if (start.mode === "pinch") { if (pts.size === 0) { clampPan(); frame.style.transition = "transform .2s"; apply(); start = null; } return; }
    const dx = e.clientX - start.x, dy = e.clientY - start.y;
    frame.style.transition = "transform .2s";
    const tap = Math.hypot(dx, dy) < 10 && Date.now() - start.t < 300;
    if (tap && media.tagName === "IMG") {
      // double tap: zoom in where tapped, or back out
      if (Date.now() - lastTap < 320) { lastTap = 0; if (z.s > 1) z = { s: 1, x: 0, y: 0 }; else zoomAt(2.5, e.clientX, e.clientY); clampPan(); }
      else lastTap = Date.now();
      apply();
    } else if (tap && vc) { if (!layer?.about(false)) vc.toggle(); z = { s: 1, x: 0, y: 0 }; apply(); }
    else if (z.s > 1) { clampPan(); apply(); }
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
