// Гармошка шагов с нитью для веток «Видео → Reels» и «Текст или аудио → Reels»: нажатие открывает шаг,
// повторное закрывает; во время сборки нить слева заполняется золотом сверху вниз, как в ветке Коран.

/**
 * `root` holds `.step[data-step]` sections with `.acc-h`, `.sum` and `.rail .fl` inside.
 * `build` maps a step key to its texts while the reel is made: { run, fin }. Steps without texts that stand
 * above the running one are simply ticked. `onClear()` puts the usual summaries back.
 */
export function mountAccordion(root, { build = {}, onClear = () => {}, haptic = () => {} } = {}) {
  const steps = () => [...root.querySelectorAll(".step")];
  const shown = () => steps().filter((s) => !s.classList.contains("hidden"));
  const A = { building: false, railDone: false, at: -1 };

  /** First and last visible steps: the thread starts and ends at their numbers. */
  function mark() {
    const v = shown();
    for (const s of steps()) { s.classList.toggle("first", s === v[0]); s.classList.toggle("last", s === v[v.length - 1]); }
  }
  function open(step, on = true) {
    for (const o of steps()) {
      const yes = o === step && on;
      o.classList.toggle("open", yes);
      o.querySelector(".acc-h").setAttribute("aria-expanded", yes ? "true" : "false");
    }
    if (step && on) setTimeout(() => step.scrollIntoView({ block: "nearest", behavior: "smooth" }), 430);
  }
  function fill(step, pct, sec) {
    const f = step.querySelector(".rail .fl");
    f.style.setProperty("--d", `${sec}s`);
    f.style.setProperty("--f", `${pct}%`);
  }
  function clear() {
    A.railDone = false; A.at = -1;
    for (const s of steps()) { s.classList.remove("run", "fin"); delete s.dataset.filling; fill(s, 0, 0); }
    onClear();
  }
  function start() {
    A.building = true; A.railDone = false; A.at = -1;
    root.closest("main, .view")?.classList.add("building");
    open(null, false);
    for (const s of steps()) { s.classList.remove("run", "fin"); delete s.dataset.filling; fill(s, 0, 0); }
  }
  /** `at`: which of the steps that have build texts is being made now (never goes back); `done` ticks them all. */
  function show(at, done = false) {
    const all = shown();
    const list = all.filter((s) => build[s.dataset.step]);
    at = done ? list.length : Math.min(Math.max(at, A.at, 0), list.length - 1);
    A.at = at;
    const running = list[at];
    const edge = running ? all.indexOf(running) : all.length;
    all.forEach((s, i) => {
      const b = build[s.dataset.step];
      const fin = i < edge, run = s === running;
      s.classList.toggle("fin", fin);
      s.classList.toggle("run", run);
      if (fin) fill(s, 100, .4);
      else if (run && !s.dataset.filling) { s.dataset.filling = "1"; requestAnimationFrame(() => requestAnimationFrame(() => fill(s, 85, 14))); }
      if (!run) delete s.dataset.filling;
      if (b && (fin || run)) s.querySelector(".sum").textContent = fin ? b.fin : b.run;
    });
  }
  function end(ok) {
    A.building = false;
    root.closest("main, .view")?.classList.remove("building");
    for (const s of steps()) delete s.dataset.filling;
    if (ok) A.railDone = true; // the filled thread stays until the next tap on a step
    else clear();
  }
  for (const step of steps()) {
    const h = step.querySelector(".acc-h");
    const tap = () => {
      if (A.building) return;
      if (A.railDone) clear();
      haptic();
      open(step, !step.classList.contains("open"));
    };
    h.onclick = tap;
    h.onkeydown = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); tap(); } };
  }
  mark();
  return { open, clear, start, show, end, mark, steps, get building() { return A.building; }, get at() { return A.at; } };
}

/** A switch that is on shows its settings (`.reveal[data-for]`), off folds them. */
export function syncReveals(root = document) {
  for (const o of root.querySelectorAll(".reveal[data-for]")) {
    const sw = document.getElementById(o.dataset.for);
    if (sw) o.classList.toggle("open", sw.type === "checkbox" ? sw.checked : o.dataset.is === sw.value);
  }
}

/** «Субтитры · перевод»: the short line on a folded step. */
export const sumLine = (parts, empty = "Ничего не включено") => {
  const t = parts.filter(Boolean).join(" · ");
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : empty;
};
