// Память формы (Mi 2026-12-24: «то, что я настраиваю, оно сбрасывается… нужен какой-то журнал, чтобы сохранялось»).
// Каждое изменение запоминается сразу, и форма открывается такой, какой её оставили: после «Назад», другого раздела и
// закрытого приложения. Черновик у формы один, он стирается, когда тред или ролик создан или нажато «Начать заново».
// Память своя у каждого телефона и компьютера, как у последнего выбранного чтеца. Страница: `remember` в cycles.js.

const KEY = "factoryForm.";
const nameOf = (x) => x.id || `slot${x.dataset.slot}`;

/** Что стоит в полях: галочка — да или нет, остальное — как в поле; у «Роликов в день» ещё прежнее число (`data-was`). */
export function readForm(fields) {
  const f = {};
  for (const x of fields) {
    f[nameOf(x)] = x.type === "checkbox" ? x.checked : x.value;
    if (x.dataset.was) f[`${nameOf(x)}.was`] = x.dataset.was;
  }
  return f;
}

/** Ставит запомненное в поля. Чего в выборе больше нет (убрали чтеца, у суры другие темы), остаётся стандартным. */
export function fillForm(fields, f) {
  for (const x of fields) {
    const k = nameOf(x), v = f[k];
    if (x.dataset.was && f[`${k}.was`]) x.dataset.was = f[`${k}.was`];
    if (x.type === "checkbox") { if (typeof v === "boolean") x.checked = v; }
    else if (typeof v === "string" && (x.tagName !== "SELECT" || [...x.options].some((o) => o.value === v))) x.value = v;
  }
}

/** Черновик формы `id`; его нет, он испорчен или память закрыта — null. */
export function loadForm(id) {
  try {
    const f = JSON.parse(localStorage.getItem(KEY + id) || "null");
    return f && typeof f === "object" ? f : null;
  } catch { return null; }
}
/** Запоминает черновик; без `f` — стирает. */
export function saveForm(id, f) {
  try { if (f) localStorage.setItem(KEY + id, JSON.stringify(f)); else localStorage.removeItem(KEY + id); } catch { /* закрытая память */ }
}
