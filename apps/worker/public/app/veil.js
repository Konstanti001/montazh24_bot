// «Накрыто тканью» (Mi 2026-12-20): раздел в разработке накрыт чёрным бархатным полотном. Из-под ткани видно
// начало названия («Контент-за…»), по нажатию уголок отгибается чуть дальше («Контент-заво…») и ложится обратно.
// Ткань рисуется SVG по настоящим размерам плитки, край у названия ставится по ширине букв (Range), а не наугад.

const NS = "http://www.w3.org/2000/svg";
const REST_CHARS = 10; // «Контент-за»: видно две буквы второго слова
const PEEK_CHARS = 12; // «Контент-заво»: после отгиба уголка
const ABOVE = 8; // ткань лежит на верхнем крае плитки и чуть выше него
const BELOW = 56; // и свисает ниже плитки справа
const SIDE = 8; // заходит за правый край
const UP_MS = 420; // отгиб: 400–500 мс, как у заметных переходов (Material 3, «emphasized»)
const HOLD_MS = 1400;
const DOWN_MS = 620; // обратно медленнее: ткань падает своим весом

let uid = 0;

/** Накрывает обёртку `wrap` (в ней лежит плитка) полотном. Возвращает `{ setVeiled(on) }`. */
export function mountVeil(wrap) {
  const tile = wrap.querySelector(".tile");
  const title = tile.querySelector(".tt b");
  const id = `veil${++uid}`;
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", "veil");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = `
    <defs>
      <linearGradient id="${id}base" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stop-color="#1b1b1f"/><stop offset=".45" stop-color="#101013"/><stop offset="1" stop-color="#060607"/>
      </linearGradient>
      <linearGradient id="${id}under" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0" stop-color="#4d4d55"/><stop offset=".3" stop-color="#26262b"/><stop offset="1" stop-color="#121215"/>
      </linearGradient>
      <filter id="${id}soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="5.5"/></filter>
      <filter id="${id}fine" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="1.2"/></filter>
      <filter id="${id}drop" x="-30%" y="-30%" width="160%" height="170%">
        <feDropShadow dx="-3" dy="7" stdDeviation="7" flood-color="#000" flood-opacity=".7"/>
      </filter>
      <filter id="${id}nap" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="7" result="n"/>
        <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .07 0"/>
      </filter>
      <radialGradient id="${id}light" cx=".32" cy=".25" r=".55">
        <stop offset="0" stop-color="#fff" stop-opacity=".09"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
      </radialGradient>
      <clipPath id="${id}clip"><path class="vclip"/></clipPath>
    </defs>
    <g filter="url(#${id}drop)"><path class="vbody" fill="url(#${id}base)"/></g>
    <g clip-path="url(#${id}clip)">
      <g class="vfolds" filter="url(#${id}soft)"></g>
      <g class="vsheen" filter="url(#${id}fine)"></g>
      <rect class="vnap" filter="url(#${id}nap)"/>
      <rect class="vlight" fill="url(#${id}light)"/>
      <path class="vrim" fill="none" filter="url(#${id}fine)"/>
    </g>
    <g filter="url(#${id}drop)"><path class="vflap" fill="url(#${id}under)"/></g>
    <path class="vflapline" fill="none" filter="url(#${id}fine)"/>`;
  wrap.appendChild(svg);
  const $ = (s) => svg.querySelector(s);

  let geo = null;
  let t = 0;
  let anim = 0;
  let veiled = false;

  /** Где кончается буква номер `n` названия, в координатах плитки. */
  function charEnd(n) {
    const node = title.firstChild;
    const tr = tile.getBoundingClientRect();
    if (!node || node.nodeType !== 3) return tr.width * 0.42;
    const r = document.createRange();
    r.setStart(node, 0);
    r.setEnd(node, Math.min(n, node.length));
    return r.getBoundingClientRect().right - tr.left;
  }

  function measure() {
    const tw = tile.offsetWidth;
    const th = tile.offsetHeight;
    if (!tw || !th) return null;
    const tr = tile.getBoundingClientRect();
    const br = title.getBoundingClientRect();
    const yT = br.top - tr.top + br.height / 2;
    const xRest = charEnd(REST_CHARS) + 1;
    const xPeek = Math.max(charEnd(PEEK_CHARS) - 3, xRest + 14);
    return { tw, th, yT, xRest, xPeek, W: tw + SIDE, H: th + ABOVE + BELOW };
  }

  // Все точки в координатах плитки; в SVG сдвигаем на ABOVE вниз.
  const P = (x, y) => [x, y + ABOVE];
  const bez = (a, b, c, d, s) => {
    const u = 1 - s;
    return [u * u * u * a[0] + 3 * u * u * s * b[0] + 3 * u * s * s * c[0] + s * s * s * d[0],
      u * u * u * a[1] + 3 * u * u * s * b[1] + 3 * u * s * s * c[1] + s * s * s * d[1]];
  };
  const sample = (a, b, c, d, n) => Array.from({ length: n + 1 }, (_, i) => bez(a, b, c, d, i / n));
  const line = (pts) => pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)} ${(p[1] + ABOVE).toFixed(1)}`).join("");

  function build(g) {
    const { tw, th, yT, xRest } = g;
    // Передний край: от бугорка над плиткой через конец «Контент-за» наискосок вниз, под плитку.
    const A = [xRest - 22, -6];
    const B = [xRest + (tw - xRest) * 0.42, th + 6];
    const sTitle = Math.min(Math.max((yT + 6) / (th + 12), 0.15), 0.6);
    // Проводим край так, чтобы на строке названия он проходил ровно по xRest.
    const c1 = [A[0] + 6, A[1] + (B[1] - A[1]) * 0.3];
    const c2 = [B[0] - (tw - xRest) * 0.22, B[1] - th * 0.25];
    let edge = sample(A, c1, c2, B, 28);
    const k = Math.round(sTitle * 28);
    const dx = xRest - edge[k][0];
    edge = edge.map((p, i) => [p[0] + dx * (i <= k ? 1 : 1 - (i - k) / (28 - k)), p[1]]);
    // Подол свисает под плиткой волнами складок и уходит за правый край.
    const D = [tw - 4, th + BELOW - 3];
    const hem = [];
    const hn = 30;
    for (let i = 1; i <= hn; i++) {
      const s = i / hn;
      const base = bez(B, [B[0] + (D[0] - B[0]) * 0.35, B[1] + 10], [D[0] - 40, D[1] - 22], D, s);
      const wave = Math.sin(s * Math.PI * 4.5) * 5 * Math.sin(Math.PI * s);
      hem.push([base[0] + wave * 0.4, base[1] + wave]);
    }
    const right = sample([tw - 4, th + BELOW - 3], [tw + SIDE, th + BELOW - 22], [tw + SIDE, th * 0.6], [tw + SIDE - 1, 8], 12).slice(1);
    const top = sample([tw + SIDE - 1, 8], [tw + 2, -4], [tw - 20, -ABOVE + 2], [tw - 46, -5], 8).slice(1)
      .concat(sample([tw - 46, -5], [tw * 0.75, -2], [A[0] + 40, -ABOVE], A, 14).slice(1));
    return { edge, hem, right, top };
  }

  // Складки: гребни светлее, впадины темнее, идут от верхнего края вниз и вправо, а справа свисают отвесно.
  function folds(g) {
    const { tw, th, xRest } = g;
    const ridges = [];
    const n = 6;
    for (let i = 0; i < n; i++) {
      const s = (i + 0.4) / n;
      const x0 = xRest - 18 + (tw - xRest) * s * 0.85;
      const end = [xRest + (tw - xRest) * (0.5 + 0.5 * s) + 6, th + BELOW * (0.62 + 0.36 * s)];
      const c1 = [x0 + (tw - x0) * 0.45, th * 0.15 + s * 8];
      const c2 = [end[0] - 4, th * 0.75];
      ridges.push(sample([x0, -6], c1, c2, end, 18));
    }
    return ridges;
  }

  function render() {
    if (!geo) return;
    const g = geo;
    const { edge, hem, right, top } = build(g);
    // Отгиб уголка: всё, что левее линии сгиба, складывается по ней и ложится изнанкой на ткань.
    const ease = t;
    // Линия сгиба: от переднего края чуть ниже названия вверх-вправо, так что на строке названия край встаёт на xPeek.
    let iF2 = edge.findIndex((q) => q[1] >= g.yT + 12);
    if (iF2 < 2) iF2 = Math.min(6, edge.length - 2);
    const F2 = edge[iF2];
    const kx = (g.xPeek - F2[0]) / (g.yT - F2[1] || -1);
    const F1 = [F2[0] + kx * (-6 - F2[1]), -6];
    const lx = F2[0] - F1[0];
    const ly = F2[1] - F1[1];
    const len = Math.hypot(lx, ly) || 1;
    const ux = lx / len;
    const uy = ly / len;
    const foot = (q) => {
      const d = (q[0] - F1[0]) * ux + (q[1] - F1[1]) * uy;
      return [F1[0] + ux * d, F1[1] + uy * d];
    };
    const side = (q) => (q[0] - F1[0]) * uy - (q[1] - F1[1]) * ux; // < 0: левее сгиба (уголок)
    const corner = [];
    // Уголок: верхний край от F1 к A, затем передний край до F2.
    const topBack = top.slice().reverse(); // от A вправо
    for (let i = topBack.length - 1; i >= 0; i--) if (topBack[i][0] <= F1[0] && side(topBack[i]) <= 0) corner.push(topBack[i]);
    for (let i = 0; i <= iF2; i++) corner.push(edge[i]);
    const keepTop = top.filter((q) => !(q[0] <= F1[0] && side(q) <= 0));
    const mainCorner = corner.map((q) => { const f = foot(q); return [q[0] + ease * (f[0] - q[0]), q[1] + ease * (f[1] - q[1])]; });
    const flapCorner = corner.map((q) => { const f = foot(q); return [q[0] + 2 * ease * (f[0] - q[0]), q[1] + 2 * ease * (f[1] - q[1])]; });
    const outline = [F1, ...mainCorner, ...edge.slice(iF2 + 1), ...hem, ...right, ...keepTop, F1];
    const d = `${line(outline)}Z`;
    $(".vbody").setAttribute("d", d);
    $(".vclip").setAttribute("d", d);
    $(".vnap").setAttribute("x", "0");
    $(".vnap").setAttribute("y", "0");
    $(".vnap").setAttribute("width", String(g.W));
    $(".vnap").setAttribute("height", String(g.H));
    for (const k of ["x", "y"]) $(".vlight").setAttribute(k, "0");
    $(".vlight").setAttribute("width", String(g.W));
    $(".vlight").setAttribute("height", String(g.H));
    // Бархат держит свет на кромке: светлая полоса вдоль переднего края.
    $(".vrim").setAttribute("d", line([...mainCorner.slice(-Math.max(1, edge.length - 0)), ...edge.slice(iF2 + 1), ...hem.slice(0, 10)]));
    $(".vrim").setAttribute("stroke", "rgba(150,150,160,.32)");
    $(".vrim").setAttribute("stroke-width", "5");
    const ridges = folds(g);
    const fg = $(".vfolds");
    const sg = $(".vsheen");
    let fh = "";
    let sh = "";
    ridges.forEach((r, i) => {
      const wide = [14, 20, 12, 22, 16, 13][i % 6];
      const valley = r.map((p, j) => [p[0] + wide * 0.9, p[1] + 3 + j * 0.15]);
      fh += `<path d="${line(valley)}" stroke="rgba(0,0,0,.8)" stroke-width="${wide}" fill="none" stroke-linecap="round"/>`;
      fh += `<path d="${line(r)}" stroke="rgba(120,120,130,${[0.3, 0.4, 0.22, 0.34, 0.27, 0.2][i % 6]})" stroke-width="${wide * 0.7}" fill="none" stroke-linecap="round"/>`;
      if (i % 2 === 1) sh += `<path d="${line(r.slice(3).map((p) => [p[0] - 1, p[1]]))}" stroke="rgba(210,210,220,.13)" stroke-width="1.4" fill="none" stroke-linecap="round"/>`;
    });
    fg.innerHTML = fh;
    sg.innerHTML = sh;
    // Изнанка отогнутого уголка.
    if (ease > 0.01) {
      $(".vflap").setAttribute("d", `${line([...mainCorner, ...flapCorner.slice().reverse()])}Z`);
      $(".vflapline").setAttribute("d", line(mainCorner));
      $(".vflapline").setAttribute("stroke", `rgba(170,170,180,${(0.3 * ease).toFixed(2)})`);
      $(".vflapline").setAttribute("stroke-width", "2");
    } else {
      $(".vflap").removeAttribute("d");
      $(".vflapline").removeAttribute("d");
    }
  }

  function layout() {
    if (!veiled) return;
    geo = measure();
    if (!geo) return;
    svg.setAttribute("viewBox", `0 0 ${geo.W} ${geo.H}`);
    svg.style.width = `${geo.W}px`;
    svg.style.height = `${geo.H}px`;
    svg.style.top = `${-ABOVE}px`;
    render();
    wrap.classList.add("ready");
  }

  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  function tween(to, ms, curve, done) {
    cancelAnimationFrame(anim);
    const from = t;
    const t0 = performance.now();
    const step = (now) => {
      const s = Math.min((now - t0) / ms, 1);
      t = from + (to - from) * curve(s);
      render();
      if (s < 1) anim = requestAnimationFrame(step);
      else done?.();
    };
    anim = requestAnimationFrame(step);
  }
  const outBack = (s) => 1 + 2.2 * (s - 1) ** 3 + 1.2 * (s - 1) ** 2; // лёгкий перелёт, как пружина
  const inOut = (s) => (s < 0.5 ? 4 * s * s * s : 1 - (-2 * s + 2) ** 3 / 2);
  let holdTimer = 0;
  function peek() {
    if (!veiled || !geo) return;
    window.Telegram?.WebApp?.HapticFeedback?.impactOccurred?.("soft");
    clearTimeout(holdTimer);
    if (reduce) { t = 1; render(); holdTimer = setTimeout(() => { t = 0; render(); }, HOLD_MS); return; }
    tween(1, UP_MS, outBack, () => { holdTimer = setTimeout(() => tween(0, DOWN_MS, inOut), HOLD_MS); });
  }

  wrap.addEventListener("click", (e) => {
    if (!veiled) return;
    e.preventDefault();
    e.stopPropagation();
    peek();
  }, true);
  new ResizeObserver(() => layout()).observe(tile);
  document.fonts?.ready?.then(layout);

  return {
    setVeiled(on) {
      veiled = Boolean(on);
      wrap.classList.toggle("veiled", veiled);
      if (!veiled) wrap.classList.add("ready");
      tile.setAttribute("aria-label", veiled ? "Контент-завод: скоро" : "Контент-завод");
      if (veiled) layout();
    },
  };
}
