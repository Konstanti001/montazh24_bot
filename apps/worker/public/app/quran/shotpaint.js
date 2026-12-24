// Кто рисует кадры карточек «Reels Коран». Раскодировать и покрасить фото — тяжёлая работа (0,15–0,3 с на телефоне средней
// силы), её делает помощник в стороне от экрана (shotworker.js), а страница только кладёт готовую картинку на холст.
// Помощника нет или он не справился (старый телефон) — страница красит сама, как раньше.

const COOKED = 3, FIRST_ANSWER_MS = 5000;

/**
 * `now(cv, job)` — нарисовать самим и сразу. Работа `job`: { key, shot, pic: { url, blob } | null, w, h, grade, k }, где
 * `key` — чем этот кадр отличается от других, `shot` — какое это фото. У холста `cv._key` — ключ того, что на нём сейчас.
 */
export function shotPainter(now) {
  const slots = new WeakMap(), waits = new Map(), cooked = new Map();
  let worker = null, n = 0, watch = 0;
  try {
    if (typeof Worker === "function" && typeof OffscreenCanvas === "function" && OffscreenCanvas.prototype.transferToImageBitmap && typeof createImageBitmap === "function") {
      worker = new Worker(new URL("./shotworker.js?v=20261224speed", import.meta.url), { type: "module" });
      worker.onmessage = answer;
      worker.onerror = (e) => { e.preventDefault?.(); broken(); };
    }
  } catch { worker = null; }

  /** Помощник не работает: всё, что он должен был нарисовать, страница рисует сама. */
  function broken() {
    if (!worker) return;
    worker.terminate(); worker = null; clearTimeout(watch);
    const left = [...waits.values()]; waits.clear();
    for (const s of left) { const job = s.next || s.run; s.run = s.next = null; if (s.cv && !job.dead) own(s.cv, job); }
  }
  const own = (cv, job) => { now(cv, job); job.done?.(); };
  function put(cv, out, job) {
    if (cv.width !== job.w || cv.height !== job.h) { cv.width = job.w; cv.height = job.h; }
    cv.style.filter = "";
    cv.getContext("2d", { willReadFrequently: true }).drawImage(out, 0, 0);
    cv._key = job.key;
  }
  function send(slot, job) {
    const id = ++n;
    slot.run = job; slot.next = null; waits.set(id, slot);
    if (!watch) watch = setTimeout(broken, FIRST_ANSWER_MS);
    worker.postMessage({ id, url: job.pic.url, blob: job.pic.blob, w: job.w, h: job.h, grade: job.grade, k: job.k });
  }
  function answer({ data: { id, out, error } }) {
    clearTimeout(watch); watch = -1;
    const slot = waits.get(id); if (!slot) { out?.close(); return; }
    waits.delete(id);
    const job = slot.run, next = slot.next;
    slot.run = slot.next = null;
    if (error) {
      // Это фото помощнику не даётся: дальше его красит сама страница.
      job.pic.blob = null;
      const last = next || job;
      if (slot.cv && !last.dead) own(slot.cv, last);
      return;
    }
    if (!slot.cv) {
      cooked.set(job.key, { out, job });
      while (cooked.size > COOKED) { const [k, old] = cooked.entries().next().value; cooked.delete(k); old.out.close(); }
      return;
    }
    // Пока красили, попросили другой цвет того же фото (ползунок тянут): промежуточный кадр тоже показываем.
    if (!job.dead && (!next || next.shot === job.shot)) { put(slot.cv, out, job); if (!next) job.done?.(); }
    out.close();
    if (next) send(slot, next);
  }

  return {
    /**
     * Нарисовать кадр на холст. `job.done` — когда он уже на холсте; `job.sync` — нужен в этот же миг (начинается переход
     * к следующему кадру): берётся приготовленный заранее (`cook`), а если его нет, страница красит сама.
     */
    paint(cv, job) {
      const slot = slots.get(cv) || { cv, run: null, next: null };
      slots.set(cv, slot);
      if (cv._key === job.key) { this.drop(cv); job.done?.(); return; }
      if (slot.run && !slot.run.dead && (slot.next || slot.run).key === job.key && !job.sync) return;
      const ready = cooked.get(job.key);
      if (ready || job.sync || !worker || !job.pic?.blob) {
        this.drop(cv);
        if (ready) { put(cv, ready.out, job); job.done?.(); } else own(cv, job);
        return;
      }
      if (slot.run) slot.next = job; else send(slot, job);
    },
    /** Приготовить кадр заранее, пока идёт предыдущий. */
    cook(job) {
      if (!worker || !job.pic?.blob || cooked.has(job.key)) return;
      for (const s of waits.values()) if (!s.cv && s.run.key === job.key) return;
      send({ cv: null, run: null, next: null }, job);
    },
    /** Холст больше не ждёт того, что для него рисуют. */
    drop(cv) { const s = slots.get(cv); if (s) { s.next = null; if (s.run) s.run.dead = true; } },
  };
}
