// Знак номера аята держит форму, что бы ни делали со строкой (Mi 2026-12-25: «все кружки… не сгибались под текстом, если
// текст наклоняется, то кружки должны держать форму»). Один счёт для карточки (quran/frame.js) и редактора (subsettings.js);
// ролик считает так же: `signStretch` и `markWords` в media-engine/src/ass.ts. Сверяет tests/quran-card-num-mark.test.mjs.

const rad = (deg) => (deg * Math.PI) / 180, n4 = (v) => String(Math.round(v * 1e4) / 1e4);
/** Ширина знаков в em своего шрифта: мусхаф Медины и «Узор» (одна у одно-, двух- и трёхзначных номеров, замер холстом). */
export const SIGN_ADV = { mushaf: 0.779, rosette: 0.997 };

/** Растяжение знака, доли: ровно по высоте букв, а сжатое поворотом в 3D возвращено. */
export function signStretch(fx) {
  const y = (fx.sy ?? 100) / 100 || 1;
  return { x: (y * Math.cos(rad(fx.tilt || 0))) / Math.cos(rad(fx.turn || 0)), y };
}

/**
 * CSS знака внутри строки с этими эффектами: снимает с него растяжение и наклоны строки и растягивает ровно. Наклон ↕ ведёт
 * строку в гору, и знак поворачивается вместе с ней, как в ролике. `adv` — ширина знака вместе с полями, em; `gap` — поле с
 * каждой стороны, em: знаку шире букв нужно и места больше, иначе он заходит на соседнее слово. Прямой строке ничего не надо.
 */
export function signKeep(fx, adv, gap = 0) {
  const sx = (fx.sx ?? 100) / 100 || 1, sy = (fx.sy ?? 100) / 100 || 1, to = signStretch(fx);
  if (Math.abs(to.x - sx) < 1e-6 && Math.abs(to.y - sy) < 1e-6 && !fx.skewY && !fx.slant) return "";
  const t = [`scale(${n4(1 / sx)},${n4(1 / sy)})`];
  if (fx.skewY) t.push(`skewY(${-fx.skewY}deg)`);
  if (fx.slant) t.push(`skewX(${fx.slant}deg)`);
  if (fx.skewY) t.push(`rotate(${fx.skewY}deg)`);
  t.push(`scale(${n4(to.x)},${n4(to.y)})`);
  return `display:inline-block;margin:0 ${n4(gap + ((to.x / sx - 1) * adv) / 2)}em;transform:${t.join(" ")};`;
}

/* ---------- свой вид знака (Mi 2026-12-26: «чтобы все слои можно было настраивать») ---------- */
/** The outline of Noto Naskh Arabic «۝» (fonts/ayah-mark.svg), drawn as a vector so it stays sharp at any size and stretch. */
export const AYAH_MARK_D = "M630 -271Q613 -248 587.0 -223.0Q561 -198 529 -194Q453 -180 390.5 -152.5Q328 -125 277 -86Q225 -48 184.0 1.5Q143 51 111 109Q117 117 129 117Q139 117 148 109Q132 142 117.5 176.0Q103 210 93 245Q83 280 77.0 316.5Q71 353 71 392Q71 467 92.5 536.0Q114 605 148 671Q139 667 129 667Q122 667 119 668Q113 670 111 671Q176 790 286 871Q340 911 401.5 937.5Q463 964 529 973Q560 977 585.5 1004.0Q611 1031 630 1056Q647 1031 674.0 1006.0Q701 981 738 973Q873 944 984 866Q1092 789 1160 671Q1158 670 1155.5 669.5Q1153 669 1151 668Q1148 667 1141 667Q1132 667 1120 671Q1156 605 1172.5 536.5Q1189 468 1189 392Q1189 314 1172.5 245.0Q1156 176 1120 109Q1131 117 1140 117Q1146 117 1151.0 114.5Q1156 112 1160 109Q1094 -7 989.0 -83.5Q884 -160 738 -194Q704 -201 675.5 -224.5Q647 -248 630 -271ZM482 -146Q495 -146 506.5 -141.0Q518 -136 522 -122Q523 -119 523 -115Q523 -105 516.0 -97.5Q509 -90 499 -86Q460 -74 414.5 -51.0Q369 -28 335 -6Q324 5 312 5Q300 5 291.0 -5.5Q282 -16 282 -29Q282 -45 296 -53Q337 -83 383.5 -105.5Q430 -128 482 -146ZM630 -183Q655 -183 670.5 -168.0Q686 -153 686 -130Q686 -107 670.0 -91.5Q654 -76 630 -76Q607 -76 592.5 -91.0Q578 -106 578 -130Q578 -153 592.5 -168.0Q607 -183 630 -183ZM780 -144Q833 -126 879.0 -102.5Q925 -79 965 -51Q980 -40 980 -24Q980 -14 973 -5Q963 7 951 7Q940 7 928 -5Q893 -27 849.0 -49.0Q805 -71 764 -82Q754 -86 746.5 -93.5Q739 -101 739 -112Q739 -130 752.0 -137.0Q765 -144 780 -144ZM716 -57Q727 -57 738 -53Q809 -30 858 -3Q884 12 906.5 30.0Q929 48 950 72Q961 66 980 66Q1015 98 1041.5 135.5Q1068 173 1085 215Q1120 299 1120 392Q1119 491 1085.0 572.5Q1051 654 980 724Q970 719 962.5 717.5Q955 716 950 716Q909 757 852.5 790.0Q796 823 738 834Q722 837 707 837Q680 837 661.5 829.5Q643 822 630 810Q620 821 603.5 829.0Q587 837 561 837Q546 837 529 834Q465 821 409.0 789.5Q353 758 312 716Q308 716 298.5 717.5Q289 719 280 724Q210 654 175.0 572.5Q140 491 140 392Q140 296 175.0 212.5Q210 129 280 66Q289 66 298.0 67.5Q307 69 312 72Q389 -18 529 -53Q540 -56 548 -56Q574 -56 594.0 -45.0Q614 -34 630 -21Q647 -35 669.5 -46.0Q692 -57 716 -57ZM313 779Q326 779 336 790Q371 813 415.5 834.5Q460 856 500 868Q523 878 523 900Q523 904 522 907Q519 921 507.5 925.5Q496 930 483 930Q431 912 385.0 888.5Q339 865 299 836Q284 829 284 809Q284 797 293.5 788.0Q303 779 313 779ZM630 856Q655 856 670.5 871.0Q686 886 686 911Q686 934 670.5 948.5Q655 963 630 963Q607 963 592.5 948.5Q578 934 578 911Q578 886 592.5 871.0Q607 856 630 856ZM952 776Q964 776 973 787Q981 797 981 808Q981 826 967 834Q925 863 879.0 885.5Q833 908 781 927Q767 927 754.0 922.5Q741 918 741 901Q741 890 748.0 879.5Q755 869 765 866Q807 854 850.0 832.5Q893 811 929 787Q940 776 952 776Z";
/** The ring's usual colours, the same in the reel (ass.ts AYAH_MARK_PAPER / AYAH_MARK_INK): paper and a thin dark edge. */
export const AYAH_MARK_PAPER = "#F1E4C3", AYAH_MARK_INK = "#2A1F14";
/** Тень подписи: своя со сдвигом, простая или никакой (копия packages/shared/src/caption-look.ts). */
export const captionShadow = (x) => (x.fx?.shadowX || x.fx?.shadowY ? [x.fx.shadowX, x.fx.shadowY, x.fx.shadowBlur] : x.shadow ? [3, 3, x.fx?.shadowBlur ?? 0] : null);
/** Что у знака своего (`sign` в стиле); остальное как обычно. Копия signLookOf там же. */
export function signLookOf(s) {
  if (!s) return {};
  const sh = captionShadow(s);
  return {
    ...(s.color ? { color: s.color } : {}),
    ...(s.outlinePx !== undefined || s.outlineColor ? { ol: [s.outlinePx ?? -1, s.outlineColor ?? null] } : {}),
    ...(sh ? { sh } : s.shadow === false || s.fx ? { sh: null } : {}),
    ...(s.scale !== 100 ? { k: s.scale / 100 } : {}),
  };
}
/** Кольцо в своих цветах: рисунок для фона и на сколько он выходит за рамку знака, em (`w` — толщина штриха, тысячные em). */
function ringBg(color, ink, w) {
  const pad = Math.max(26, Math.ceil(w / 2) + 2), svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='${71 - pad} ${-1056 - pad} ${1118 + 2 * pad} ${1327 + 2 * pad}'><path transform='scale(1,-1)' fill='${color}' stroke='${ink}' stroke-width='${w}' stroke-linejoin='round' paint-order='stroke fill' d='${AYAH_MARK_D}'/></svg>`;
  return `--sg-bg:url(data:image/svg+xml,${encodeURIComponent(svg).replace(/'/g, "%27").replace(/\(/g, "%28").replace(/\)/g, "%29")});--sg-in:${n4(-pad / 1000)}em;`;
}
/**
 * CSS своего вида знака. Мусхаф и узор — буквы: цвет, обводка и тень, как у строки. Кольцо — рисунок со своими цветами:
 * они уходят переменными (`--sg-…` в fontstudio.css и quran/screen.css), а тень кладёт фильтр. `o` — signLookOf; `cq` —
 * пиксели кадра в единицах страницы; `em` — размер знака, px кадра; `base` — обводка строки [px, цвет], если она есть.
 */
export function signLookCss(o, { ring, cq, em, base }) {
  let c = "";
  const sh = (k) => `${cq(o.sh[0])} ${cq(o.sh[1])} ${cq(o.sh[2] * k)} rgba(0,0,0,.75)`;
  if (ring) {
    if (o.color || o.ol) {
      const color = o.color || AYAH_MARK_PAPER, ink = o.ol?.[1] || AYAH_MARK_INK, own = o.ol && o.ol[0] >= 0, w = own ? Math.round((o.ol[0] * 2000) / em) : 52;
      c += `--sg-c:${color};--sg-o:${ink};--sg-p:${w};${own ? `--sg-w:${cq(o.ol[0] * 2)};` : ""}${ringBg(color, ink, w)}`;
    }
    return o.sh ? `${c}filter:drop-shadow(${sh(1)});` : c;
  }
  if (o.color) c += `color:${o.color};`;
  if (o.ol) { const w = o.ol[0] >= 0 ? o.ol[0] : base?.[0] || 0; c += `-webkit-text-stroke:${w ? `${cq(w * 2)} ${o.ol[1] || base?.[1] || "#000000"}` : "0"};paint-order:stroke fill;`; }
  if (o.sh !== undefined) c += `text-shadow:${o.sh ? sh(2) : "none"};`;
  return c;
}
