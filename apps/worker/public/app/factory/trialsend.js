// Пробный ролик на площадки (Mi 2026-12-24: «даже тестовую публикацию… чтобы можно было выбрать, куда опубликовать… эти
// тумблеры поставить… нажать „Опубликовать“… посмотрел, опубликовалось, всё нормально, проверил, удалил»): шторка «Куда
// отправить» и под путём треда ссылка на каждую площадку с «Удалить» напротив. Сервер: lib/publish-trial.ts, тот же список
// приходит отчётом в чат бота. Закрытый показ есть только у YouTube, поэтому у каждой площадки сказано, кто увидит ролик.
import { icon, NAMES } from "../platforms.js?v=20261224trial";
import { openSheet, sheet } from "../sheet.js?v=20261224trial";

const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const OUT = '<svg class="out" viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 2H10v6.5M10 2 2 10"/></svg>';
/** Кто увидит: слова до публикации, после неё и видно ли пробный людям. */
const seen = (id, sandbox) => ({
  youtube: ["откроется только по ссылке", "только по ссылке", false], telegram: ["увидят подписчики канала", "видят подписчики", true],
  instagram: ["увидят все, удаляется только в самом Instagram", "видят все, удаляется только в самом Instagram", true],
  pinterest: sandbox ? ["увидите только вы", "видите только вы", false] : ["увидят все", "видят все", true],
})[id];
/** Где пробный сейчас стоит на виду у людей: об этом страница напоминает перед запуском треда. */
export const publicTrials = (t) => [...new Set(t.posts.filter((x) => x.state === "done" && seen(x.platform, t.to.find((p) => p.id === x.platform)?.sandbox)[2]).map((x) => NAMES[x.platform]))];
/** «YouTube, Telegram»: где вышла нынешняя версия. */
export const outNames = (t) => t.posts.filter((x) => !x.old && x.state === "done").map((x) => NAMES[x.platform]).join(", ");

/** Что выбрали в прошлый раз, помнит это устройство; в первый раз включён YouTube: там пробный видят только по ссылке. */
const LAST = "trial.to";
function lastTo() {
  try { const l = JSON.parse(localStorage.getItem(LAST)); if (Array.isArray(l)) return l; } catch { /* закрытое хранилище */ }
  return ["youtube"];
}

/**
 * `trial()` — пробный таким, какой он сейчас на странице; `publish(площадки)` отправляет его (false — не вышло);
 * `connect(площадка)` ведёт в «Публикации», ко входу; `rebuild()` собирает заново. Ролик собран до смены вида (Mi
 * 2026-12-24: «тогда старый опубликуется, да?») — об этом сказано здесь же, и золотая кнопка собирает его заново.
 */
export function openSend({ trial, publish, connect, rebuild }) {
  const on = new Set(lastTo()), t0 = trial();
  if (!t0?.reel) return;
  let busy = false;
  const now = (id) => trial().posts.find((x) => !x.old && x.platform === id && x.state !== "error");
  const free = (p) => p.state === "ok" && !p.issue && !now(p.id);
  const picked = () => trial().to.filter((p) => free(p) && on.has(p.id)).map((p) => p.id);
  const row = (p) => {
    const post = now(p.id), [will, , open] = seen(p.id, p.sandbox), live = p.state === "ok";
    const sub = post ? (post.state === "sending" ? "загружается" : "уже опубликован") : !live ? (p.state === "reauth" ? "нужно войти заново" : "не подключён") : p.issue || will;
    const words = `${icon(p.id, live ? "" : "off")}<span class="nm"><span>${NAMES[p.id]}${p.who ? `<i>${esc(p.who)}</i>` : ""}</span><small${!live || post ? "" : p.issue ? ' class="warn"' : open ? ' class="open"' : ""}>${esc(sub)}</small></span>`;
    return live ? `<label class="li acc">${words}<input type="checkbox" class="sw" data-to="${p.id}"${post || (free(p) && on.has(p.id)) ? " checked" : ""}${free(p) ? "" : " disabled"} /></label>`
      : `<div class="li acc">${words}<button type="button" class="pill" data-acc="${p.id}">${p.state === "reauth" ? "Войти" : "Подключить"}</button></div>`;
  };
  const old = () => trial().reel.old;
  openSheet("Куда отправить", () => (trial()?.reel ? `${old() ? '<div class="note was"><span class="warn">Ролик собран до смены вида</span></div>' : ""}<div class="grp to-l">${trial().to.map(row).join("")}</div>`
    + (old() ? '<button type="button" class="make" data-new>Собрать заново</button><button type="button" class="make quiet" data-go></button>' : '<button type="button" class="make" data-go></button>') : null), (box) => {
    const go = box.querySelector("[data-go]"), anew = box.querySelector("[data-new]");
    const paint = () => { go.disabled = busy || !picked().length; go.textContent = busy ? "Отправляю…" : anew ? "Опубликовать прежний" : "Опубликовать"; };
    if (anew) anew.onclick = () => { sheet?.close(); rebuild(); };
    for (const x of box.querySelectorAll("[data-to]")) x.onchange = () => {
      if (x.checked) on.add(x.dataset.to); else on.delete(x.dataset.to);
      // Помнится весь выбор, и по площадкам, которые сейчас не подключены.
      try { localStorage.setItem(LAST, JSON.stringify([...on])); } catch { /* закрытое хранилище */ }
      paint();
    };
    for (const b of box.querySelectorAll("[data-acc]")) b.onclick = () => connect(b.dataset.acc);
    go.onclick = async () => {
      busy = true; paint();
      const ok = await publish(picked());
      busy = false;
      if (ok) sheet?.close(); else sheet?.redraw();
    };
    paint();
  }, { cancel: true });
}

/** Под путём треда: где пробный опубликован. Удалили отовсюду — раздела нет, и ролик снова просто готов. */
export function trialPosts(t) {
  if (!t?.posts.length) return "";
  const rows = t.posts.map((x) => {
    // Телеграм даёт боту удалить пост только в первые двое суток.
    const is = x.platform === "telegram" && x.del === "hand" ? "прошло двое суток, удаляется в самом канале" : x.old && x.del !== "hand" ? "" : seen(x.platform, t.to.find((p) => p.id === x.platform)?.sandbox)[1];
    const sub = x.state === "sending" ? "загружается…" : x.state === "error" ? esc(x.error || "не получилось") : [x.old && "прошлый пробный", is].filter(Boolean).join(", ");
    const words = `${icon(x.platform)}<span class="nm"><span>${NAMES[x.platform]}${x.url ? OUT : ""}</span><small${x.state === "error" ? ' class="warn"' : ""}>${sub}</small></span>`;
    return `<div class="li acc">${x.url ? `<a class="acc-b" href="${esc(x.url)}">${words}</a>` : `<div class="acc-b">${words}</div>`}`
      + (x.state === "error" ? `<button type="button" class="pill" data-again="${x.platform}">Повторить</button>` : x.del === "yes" || x.del === "signin" ? `<button type="button" class="pill red" data-del="${esc(x.id)}">Удалить</button>` : "") + `</div>`;
  }).join("");
  // Нынешнюю версию ещё никуда не отправляли — для этого внизу страницы «Отправить пробный».
  const now = t.posts.filter((x) => !x.old), more = t.reel && now.length && t.to.some((p) => p.state === "ok" && !p.issue && !now.some((x) => x.platform === p.id));
  return `<div class="sec">Пробный ролик в соцсетях</div><div class="grp to-l">${rows}${more ? '<button type="button" class="li gold" data-more><span class="nm">Отправить на другие площадки</span></button>' : ""}</div>`;
}
