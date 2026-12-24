// Мягкий отсвет: то же, что CSS `filter: blur(σ) saturate(k)`, но один раз на крошечной картинке, а не видеокартой на весь
// экран при каждом кадре (`.claude/rules/speed.md`). Картинка потом просто растягивается, браузер сглаживает её сам.

/** Веса размытия по Гауссу на 3σ в обе стороны. */
function gauss(sigma) {
  const r = Math.max(1, Math.ceil(sigma * 3)), k = [];
  let sum = 0;
  for (let i = -r; i <= r; i++) { const v = Math.exp(-(i * i) / (2 * sigma * sigma)); k.push(v); sum += v; }
  return { r, k: k.map((v) => v / sum) };
}

/**
 * Размыть картинку (`im` — ImageData) с радиусами `sx`, `sy` в её точках и усилить цвет в `sat` раз. Снаружи картинки
 * пусто, как у фильтра CSS: края становятся прозрачнее.
 */
export function softGlow(im, sx, sy, sat) {
  const { width: w, height: h, data: d } = im;
  let a = new Float32Array(w * h * 4), b = new Float32Array(w * h * 4);
  for (let i = 0; i < a.length; i += 4) {
    const al = d[i + 3] / 255;
    a[i] = d[i] * al; a[i + 1] = d[i + 1] * al; a[i + 2] = d[i + 2] * al; a[i + 3] = d[i + 3];
  }
  const pass = (from, to, n, step, lines, stride, { r, k }) => {
    for (let l = 0; l < lines; l++) for (let x = 0; x < n; x++) {
      const at = l * stride + x * step;
      for (let c = 0; c < 4; c++) {
        let v = 0;
        for (let i = Math.max(-r, -x); i <= Math.min(r, n - 1 - x); i++) v += from[at + i * step + c] * k[i + r];
        to[at + c] = v;
      }
    }
  };
  pass(a, b, w, 4, h, w * 4, gauss(sx));
  pass(b, a, h, w * 4, w, 4, gauss(sy));
  // Матрица `saturate` из CSS Filter Effects.
  const lr = 0.213, lg = 0.715, lb = 0.072;
  for (let i = 0; i < a.length; i += 4) {
    const al = a[i + 3] / 255 || 1, R = a[i] / al, G = a[i + 1] / al, B = a[i + 2] / al, y = (lr * R + lg * G + lb * B) * (1 - sat);
    d[i] = y + R * sat; d[i + 1] = y + G * sat; d[i + 2] = y + B * sat; d[i + 3] = a[i + 3];
  }
  return im;
}
