// Кадр карточки «Reels Коран»: фото обрезано под формат и покрашено видом кадра. Одно место для двух исполнителей:
// помощника в стороне от экрана (shotworker.js) и самой страницы, если помощника нет (shotpaint.js).
import { makeGrade } from "./lookmath.js?v=20261215d";

/** Фото на весь холст, лишнее по краям обрезано (как object-fit: cover). */
export function cover(x, img, w, h) {
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height, k = Math.max(w / iw, h / ih);
  x.drawImage(img, (w - iw * k) / 2, (h - ih * k) / 2, iw * k, ih * k);
}

/** Кадр с цветом вида: `grade` — вид, `k` — его сила (1 = 100 %). Цвет считается по пикселям, как в ролике. */
export function paintShot(x, img, w, h, grade, k) {
  cover(x, img, w, h);
  const g = makeGrade(grade, k);
  if (!g) return;
  const im = x.getImageData(0, 0, w, h);
  g(im.data, im.data);
  x.putImageData(im, 0, 0);
}
