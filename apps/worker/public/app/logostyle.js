// The look of the user's logo: background removed, only the sign, a circle or rounded plate, a frame, a shadow.
// The Mini App draws it here, on a canvas, from the logo as it was uploaded, and uploads the finished picture:
// the video takes that picture as it is, so the frame of the style editor and the ready video show the same logo.
// The server keeps the original beside it (users/<id>/logo-src) and remembers the choice in the logo settings.

export const LOGO_MAX_SIDE = 800; // the video is 1080 px wide, a logo is never wider than 400
export const LOGO_SHADOW_PAD = 0.12; // room for the shadow on each side, as a part of the logo's width (shared LOGO_SHADOW_PAD)
export const LOGO_LOOK_KEYS = ["cut", "tint", "shape", "plate", "frame", "shadow"];
export const LOGO_CUTS = [["none", "Как есть"], ["bg", "Убрать фон"], ["mark", "Только знак"]];
export const LOGO_TINTS = [["", "Свой"], ["#ffffff", "Белый"], ["#e8c874", "Золотой"], ["#111111", "Чёрный"]];
export const LOGO_SHAPES = [["none", "Как есть"], ["rounded", "Скруглить"], ["circle", "Круг"]];
export const LOGO_PLATES = [["none", "Нет"], ["white", "Белая"], ["dark", "Тёмная"], ["glass", "Стекло"]];
export const LOGO_FRAMES = [["none", "Нет"], ["white", "Белая"], ["gold", "Золотая"], ["dark", "Тёмная"]];
const PLATE_FILL = { white: "#ffffff", dark: "#15151a", glass: "rgba(12,12,16,.5)" };
const FRAME_STROKE = { white: "#ffffff", gold: "#e8c874", dark: "#15151a" };

/** How much room the shadow takes on each side, as a part of the logo's width. */
export const logoPad = (l) => (l?.shadow ? LOGO_SHADOW_PAD : 0);
/** True when the logo is drawn in some way, not shown as uploaded. */
export const logoStyled = (l) => Boolean(l && ((l.cut && l.cut !== "none") || (l.shape && l.shape !== "none") || (l.plate && l.plate !== "none") || (l.frame && l.frame !== "none") || l.shadow));

/** What goes to PUT /api/logo: the settings and the chosen look, nothing else. */
export function logoBody(l) {
  const b = { enabled: Boolean(l.enabled), corner: l.corner, widthPx: l.widthPx, opacity: l.opacity };
  if (l.x !== undefined && l.y !== undefined) { b.x = l.x; b.y = l.y; }
  if (l.cut && l.cut !== "none") b.cut = l.cut;
  if (l.tint && b.cut === "mark") b.tint = l.tint;
  if (l.shape && l.shape !== "none") b.shape = l.shape;
  if (l.plate && l.plate !== "none") b.plate = l.plate;
  if (l.frame && l.frame !== "none") b.frame = l.frame;
  if (l.shadow) b.shadow = true;
  return b;
}

/** Left top corner and size of the logo picture in frame pixels, as the video puts it (pipeline.ts logoPos / logoWidth). */
export function logoPlace(l, W, H, ratio) {
  const pad = logoPad(l), w = Math.round(l.widthPx * (1 + 2 * pad)), h = w * ratio, p = Math.round(l.widthPx * pad);
  const cl = (v, a, b) => Math.min(b, Math.max(a, v));
  if (l.x !== undefined && l.y !== undefined) return { x: cl(l.x * W - w / 2, 0, Math.max(0, W - w)), y: cl(l.y * H - h / 2, 0, Math.max(0, H - h)), w, h };
  const mx = Math.max(0, 48 - p), top = Math.max(0, 120 - p), bottom = Math.max(0, 160 - p);
  return { x: l.corner.endsWith("Left") ? mx : W - w - mx, y: l.corner.startsWith("top") ? top : H - h - bottom, w, h };
}

const ramp = (v) => (v <= 0 ? 0 : v >= 1 ? 1 : v);

/**
 * Remove the background in place (RGBA bytes of a w × h picture). The background is the colour of the corners.
 * "bg": only what is joined to the edges goes, so a badge keeps its own inside. "mark": everything of that colour
 * goes, only the sign stays, and `tint` (#rrggbb) paints it one colour. A picture that is already transparent
 * at the corners keeps its shape; "mark" with a tint then only repaints it.
 */
export function cutPixels(d, w, h, mode, tint = "") {
  if (mode !== "bg" && mode !== "mark") return;
  const n = w * h;
  const corners = [0, w - 1, (h - 1) * w, n - 1].map((p) => p * 4).filter((i) => d[i + 3] > 200);
  if (corners.length >= 3) {
    const bg = [0, 1, 2].map((c) => corners.reduce((s, i) => s + d[i + c], 0) / corners.length);
    const dist = (i) => Math.sqrt(((d[i] - bg[0]) ** 2 + (d[i + 1] - bg[1]) ** 2 + (d[i + 2] - bg[2]) ** 2) / 3) / 255;
    // Where the colour is partly background, the sign's own colour is taken back out of the mix (no pale halo).
    const fade = (i, a) => {
      if (a >= 1) return;
      if (a > 0.02) for (let c = 0; c < 3; c++) d[i + c] = Math.min(255, Math.max(0, bg[c] + (d[i + c] - bg[c]) / a));
      d[i + 3] = Math.round(d[i + 3] * a);
    };
    if (mode === "mark") {
      for (let p = 0; p < n; p++) fade(p * 4, ramp((dist(p * 4) - 0.1) / 0.2));
    } else {
      const T1 = 0.06, T2 = 0.16;
      const seen = new Uint8Array(n), stack = new Int32Array(n);
      let top = 0;
      const push = (p) => { if (!seen[p]) { seen[p] = 1; stack[top++] = p; } };
      for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
      for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
      while (top) {
        const p = stack[--top], i = p * 4, a = ramp((dist(i) - T1) / (T2 - T1));
        fade(i, a);
        if (a >= 1) continue; // the sign starts here: the flood does not go through it
        const x = p % w;
        if (x > 0) push(p - 1);
        if (x < w - 1) push(p + 1);
        if (p >= w) push(p - w);
        if (p < n - w) push(p + w);
      }
    }
  }
  if (mode === "mark" && /^#[0-9a-f]{6}$/i.test(tint)) {
    const rgb = [1, 3, 5].map((k) => parseInt(tint.slice(k, k + 2), 16));
    for (let i = 0; i < n * 4; i += 4) { d[i] = rgb[0]; d[i + 1] = rgb[1]; d[i + 2] = rgb[2]; }
  }
}

/** The box of everything visible: [x, y, w, h], or null when nothing is left. */
export function visibleBox(d, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (d[(y * w + x) * 4 + 3] > 12) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  return x1 < 0 ? null : [x0, y0, x1 - x0 + 1, y1 - y0 + 1];
}

const canvas = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
const sizeOf = (s) => [s.naturalWidth || s.width, s.naturalHeight || s.height];

function shapePath(ctx, shape, x, y, w, h) {
  ctx.beginPath();
  if (shape === "circle") ctx.arc(x + w / 2, y + h / 2, Math.min(w, h) / 2, 0, Math.PI * 2);
  else if (shape === "rounded") {
    const r = Math.min(w, h) * 0.22;
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  } else ctx.rect(x, y, w, h);
  ctx.closePath();
}

/** The logo with its look: a canvas the video can take as it is. `src` is an image or a canvas. */
export function bakeLogo(src, look = {}) {
  const [sw, sh] = sizeOf(src);
  let c = canvas(sw, sh);
  c.getContext("2d").drawImage(src, 0, 0, c.width, c.height);
  const cut = look.cut === "bg" || look.cut === "mark" ? look.cut : "none";
  if (cut !== "none") {
    const ctx = c.getContext("2d"), id = ctx.getImageData(0, 0, c.width, c.height);
    cutPixels(id.data, c.width, c.height, cut, look.tint || "");
    ctx.putImageData(id, 0, 0);
    const box = visibleBox(id.data, c.width, c.height); // the empty edges go, so the sign sits in the middle
    if (box && (box[2] < c.width || box[3] < c.height)) {
      const t = canvas(box[2], box[3]);
      t.getContext("2d").drawImage(c, box[0], box[1], box[2], box[3], 0, 0, box[2], box[3]);
      c = t;
    }
  }
  const shape = ["rounded", "circle"].includes(look.shape) ? look.shape : "none";
  const plate = PLATE_FILL[look.plate], stroke = FRAME_STROKE[look.frame];
  if (shape !== "none" || plate || stroke) {
    // A cut-out sign is put inside the shape with air around it; a whole picture fills the shape.
    // A plate is seen around the picture, so with a plate the picture gets that air too.
    const inside = cut !== "none" || Boolean(plate);
    let W, H, dx, dy, dw = c.width, dh = c.height;
    if (shape === "circle") {
      W = H = inside ? Math.hypot(c.width, c.height) * 1.14 : Math.min(c.width, c.height);
    } else {
      const m = inside ? Math.min(c.width, c.height) * 0.2 : 0;
      W = c.width + 2 * m; H = c.height + 2 * m;
    }
    const k = Math.min(1, LOGO_MAX_SIDE / Math.max(W, H));
    W *= k; H *= k; dw *= k; dh *= k; dx = (W - dw) / 2; dy = (H - dh) / 2;
    const o = canvas(W, H), ctx = o.getContext("2d");
    W = o.width; H = o.height;
    ctx.save();
    shapePath(ctx, shape, 0, 0, W, H);
    ctx.clip();
    if (plate) { ctx.fillStyle = plate; ctx.fillRect(0, 0, W, H); }
    ctx.drawImage(c, dx, dy, dw, dh);
    ctx.restore();
    if (stroke) {
      const lw = Math.max(2, Math.min(W, H) * 0.04);
      ctx.lineWidth = lw; ctx.strokeStyle = stroke;
      if (shape === "rounded") {
        // the same corner as the clip, drawn inside it
        ctx.save(); shapePath(ctx, shape, 0, 0, W, H); ctx.clip(); ctx.lineWidth = lw * 2; shapePath(ctx, shape, 0, 0, W, H); ctx.stroke(); ctx.restore();
      } else { shapePath(ctx, shape, lw / 2, lw / 2, W - lw, H - lw); ctx.stroke(); }
    }
    c = o;
  }
  if (look.shadow) {
    const pad = Math.round(c.width * LOGO_SHADOW_PAD), o = canvas(c.width + 2 * pad, c.height + 2 * pad), ctx = o.getContext("2d");
    ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = pad * 0.6; ctx.shadowOffsetY = pad * 0.25;
    ctx.drawImage(c, pad, pad);
    c = o;
  }
  return c;
}

const loadImg = (url, bad) => new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error(bad)); i.src = url; });
export const canvasPng = (c) => new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error("Не получилось подготовить картинку."))), "image/png"));

/** Any picture file → a canvas no wider or taller than LOGO_MAX_SIDE, keeping transparency. */
export async function fileCanvas(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImg(url, "Не получилось открыть картинку. Нужен PNG, JPG или WebP.");
    const k = Math.min(1, LOGO_MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const c = canvas(img.naturalWidth * k, img.naturalHeight * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}

/** The logo as it was uploaded (for older logos: the logo itself), ready to draw a look from. */
export async function logoSource(api) {
  const { dataUrl } = await api("/logo/src");
  return loadImg(dataUrl, "Не получилось открыть логотип.");
}

async function putFile(api, kind, c) {
  const { uploadUrl } = await api("/logo", { method: "POST", body: JSON.stringify({ kind }) });
  const r = await fetch(uploadUrl, { method: "PUT", body: await canvasPng(c), headers: { "Content-Type": "image/png" } });
  if (!r.ok) throw new Error("Не получилось загрузить логотип. Попробуйте ещё раз.");
}

/**
 * Send the logo to the server: the original (when `withSrc`: a new logo, or the first look of an older one)
 * and the picture drawn from it with `look`. Returns that picture (a canvas).
 */
export async function sendLogo(api, src, look, withSrc) {
  if (withSrc) {
    const [w, h] = sizeOf(src), c = canvas(w, h);
    c.getContext("2d").drawImage(src, 0, 0, w, h);
    await putFile(api, "src", c);
  }
  const out = bakeLogo(src, look);
  await putFile(api, "styled", out);
  return out;
}
