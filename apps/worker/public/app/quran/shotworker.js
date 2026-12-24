// Помощник в стороне от экрана (Web Worker): раскодировать фото и покрасить его по пикселям. На телефоне средней силы это
// 0,15–0,3 с на кадр; на самой странице на это время застывало всё, и после каждого свайпа лента дёргалась (Mi 2026-12-23).
import { paintShot } from "./shotcolor.js?v=20261224speed";

const cv = new OffscreenCanvas(1, 1), x = cv.getContext("2d", { willReadFrequently: true });
// Раскодированные фото: ползунок «Сила цвета» красит одно и то же фото много раз подряд.
const open = new Map(), KEEP = 3;
async function picture(url, blob) {
  let im = open.get(url);
  if (im) { open.delete(url); open.set(url, im); return im; }
  im = await createImageBitmap(blob);
  open.set(url, im);
  while (open.size > KEEP) { const [k, old] = open.entries().next().value; open.delete(k); old.close(); }
  return im;
}

// Работы идут по одной, в порядке прихода: холст один на всех.
let line = Promise.resolve();
self.onmessage = ({ data }) => { line = line.then(() => work(data)); };
async function work({ id, url, blob, w, h, grade, k }) {
  try {
    const im = await picture(url, blob);
    cv.width = w; cv.height = h;
    paintShot(x, im, w, h, grade, k);
    const out = cv.transferToImageBitmap();
    self.postMessage({ id, out }, [out]);
  } catch (e) { self.postMessage({ id, error: String(e) }); }
}
