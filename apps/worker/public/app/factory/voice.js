// «Перевод голосом» и «Тафсир голосом» (Mi 2026-12-25: «на основании его делаешь уже с переводом. То есть добавляешь недостающие
// шаги… Коран с переводом, допустим, с озвучкой… Eleven Labs, голосом»): два шага пути треда между видом и пробным роликом.
// Шаг раскрывается на месте, как «Пробный ролик»: в нём переключатель, кто и когда читает, прослушивание ближайшей темы и
// сколько это стоит. Всё сохраняется сразу; платное чтение — только по кнопке, на которой стоит цена.
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const plural = (n, a, b, c) => { const m = n % 100, k = n % 10; return `${n} ${m > 10 && m < 20 ? c : k === 1 ? a : k > 1 && k < 5 ? b : c}`; };
const nb = (t) => t.replaceAll(" ", "\u00a0");
/** «~1 цент», «~$2,1» одной строкой. Меньше половины цента так и называем: «~0 центов» выглядит как ошибка. */
const price = (usd) => { const c = Math.round(usd * 100); return !c ? "меньше цента" : c < 100 ? nb(`~${plural(c, "цент", "цента", "центов")}`) : `~$${(usd < 10 ? usd.toFixed(1).replace(".0", "") : String(Math.round(usd))).replace(".", ",")}`; };
const fmt = (n) => String(n).replace(/\B(?=(\d{3})+$)/g, "\u00a0");
/** «50 с», «1 мин 5 с». */
const long = (s) => nb(s < 60 ? `${s} с` : `${Math.floor(s / 60)} мин${s % 60 ? ` ${s % 60} с` : ""}`);
const WHEN = { end: "после всех аятов", ayah: "после каждого аята", part: "после каждого предложения" };
const BY = { tts: "Диктор", kuliev: "Запись 2", kuliev1: "Запись 1" };
const opts = (o, cur) => Object.entries(o).map(([v, t]) => `<option value="${v}"${v === cur ? " selected" : ""}>${t}</option>`).join("");

// ---------- прослушивание ----------
let audio = null, run = null;
/** Ушли со страницы или нажали «Остановить»: диктор замолкает. */
export function hush() { const r = run; run = null; audio?.pause(); r?.end(); }
addEventListener("pagehide", hush);
/** Куски звучат подряд, как в ролике: с теми же паузами и на той же скорости. */
function play({ parts, rate }, end) {
  hush();
  const a = audio ||= new Audio(), me = run = { end };
  const next = (i) => {
    if (run !== me) return;
    if (i >= parts.length) return hush();
    a.src = parts[i].url; a.defaultPlaybackRate = a.playbackRate = rate || 1;
    a.onended = () => setTimeout(() => next(i + 1)?.catch(hush), parts[i].pause * 1000);
    a.onerror = () => { if (run === me) hush(); };
    return a.play();
  };
  return next(0);
}

/**
 * Шаги голоса треда `id`. `api`, `toast` — страницы; `head(отметка, название, слова)` — её строка шага; `changed(тред)` — пришёл
 * тред с новыми настройками; `repaint()` — слова шагов поменялись.
 */
export function voicePart(id, { api, toast, head, changed, repaint }) {
  const url = `/factory/cycles/${id}/voice`;
  /** `v` — ответ бота о ближайшей теме; `cfg` — голоса; `vs` — модуль «Настройки голоса»; `plan` — остаток ElevenLabs. */
  let v = null, cfg = null, vs = null, plan = null, turn = 0, chain = Promise.resolve(), busy = "", on = "";
  const parts = {}, opened = new Set();
  const narrator = () => (v && cfg ? vs.voiceSummary(cfg, v.narrator).name.replace(/\s*💎$/, "") : "");
  const cost = (p) => (!p ? "" : p.usd === null ? "" : p.usd === 0 ? "бесплатно" : price(p.usd));
  const words = {
    tr: (s) => (!s.tr ? ["", "выключен"] : v && v.by === "tts" && !v.narrator.voice ? ["warn", "выберите голос диктора"]
      : ["done", [(v?.by ?? s.by) === "tts" ? narrator() || "диктор" : "запись Кулиева", WHEN[s.when], cost(v?.reel.tr)].filter(Boolean).join(" · ")]),
    tafsir: (s) => (!s.tafsir ? ["", "выключен"] : !v ? ["done", "диктор"] : v.silent ? ["warn", "тафсир в описании выключен, читать нечего"] : !v.reel.tafsir ? ["warn", "у ближайшей темы текста нет: ролик выйдет без него"]
      : !v.narrator.voice ? ["warn", "выберите голос диктора"] : ["done", [narrator() || "диктор", s.tr ? "после перевода" : "после чтения", cost(v.reel.tafsir)].filter(Boolean).join(" · ")]),
  };
  const NAME = { tr: "Перевод голосом", tafsir: "Тафсир голосом" };

  // ---------- что внутри шага ----------
  const row = (name, value, attr) => `<label class="li wide"><span class="nm">${name}</span><select data-set="${attr}">${value}</select></label>`;
  const toggle = (key, text) => `<label class="li"><span class="nm">${text}</span><input type="checkbox" class="sw" data-set="${key}"${v[key] ? " checked" : ""} /></label>`;
  const voice = () => `<button type="button" class="li" data-pick><span class="nm">Голос${v.own ? "<small>только в этом треде</small>" : ""}</span><span class="val">${esc(narrator() || (v.narrator.voice ? "…" : "не выбран"))}</span><i class="chev"></i></button>`
    + (v.own ? '<button type="button" class="po-own" data-common>Как в «Настройке голоса»</button>' : "");
  const listen = (key) => {
    const p = v.reel[key];
    return `<button type="button" class="gl${busy === key ? " live" : ""}" data-listen="${key}"${busy ? " disabled" : ""}>${busy === key ? "Озвучиваю…" : on === key ? "Остановить" : p.kept ? "Послушать" : `Озвучить${p.usd ? ` · ${price(p.usd)}` : ""}`}</button>`;
  };
  const left = () => (plan?.limit && v.reel.tr?.usd !== null ? ` В ElevenLabs осталось ${fmt(plan.left)} из ${fmt(plan.limit)} кредитов${plan.resetAt ? `, обновятся ${new Date(plan.resetAt).toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}` : ""}.` : "");
  const topic = () => `<div class="vo-t"><b>${esc(v.topic.name)}</b><small>${esc(v.topic.place)} · весь ролик примерно ${long(v.reel.sec)}</small></div>`;
  const note = (t) => `<div class="note">${t}</div>`;
  /** Во что обойдётся весь тред: цена одного ролика стоит в строке шага. */
  const whole = (usd, n) => (usd ? `На ${plural(n, "тему", "темы", "тем")} впереди уйдёт ${price(usd)}. ` : "");
  const body = {
    tr() {
      const free = v.by !== "tts";
      return toggle("tr", "Читать перевод") + (!v.tr ? "" : row("Когда", opts(WHEN, v.when), "when") + (v.records ? row("Кто читает", opts(BY, v.by), "by") : "") + (free ? "" : voice())
        + topic() + (free ? note("Готовая запись перевода Эльмира Кулиева, бесплатно.") : v.reel.tr && v.narrator.voice ? listen("tr") + note(`${whole(v.thread.usd.tr, v.thread.topics)}Прочитанное хранится: собрать ролик заново ничего не стоит.${left()}`) : ""));
    },
    tafsir() {
      const t = v.reel.tafsir;
      return toggle("tafsir", "Читать тафсир") + (!v.tafsir ? note(v.silent ? "Сначала включите «Тафсир в описании» ниже: диктор читает этот же текст." : `Тот же текст, что в описании ролика, вслух${t?.usd ? `: ${price(t.usd)} за ролик` : ""}.`)
        : v.silent ? note("Включите «Тафсир в описании» ниже: диктор читает этот же текст.") : voice() + topic()
          + (!t ? note("К этой теме текста ещё нет. Он появится — диктор его прочитает.") : `<div class="vo-x">${t.text.split("\n\n").map((p) => `<p>${esc(p)}</p>`).join("")}</div>`
            + (t.whole ? "" : note("Ролик не длиннее трёх минут, поэтому диктор читает начало текста."))
            + (v.narrator.voice ? listen("tafsir") : "") + note(`${whole(v.thread.usd.tafsir, v.thread.texts)}${v.thread.texts < v.thread.topics ? `Текст есть у ${v.thread.texts} из ${v.thread.topics} тем, остальные выйдут без него. ` : ""}Меняется он ниже, в «Тафсире».${left()}`)));
    },
  };
  function draw() {
    for (const [key, step] of Object.entries(parts)) {
      const box = step.isConnected && step.querySelector(".vo");
      if (!box || !opened.has(key)) continue;
      // Список под пальцем не перерисовываем: iPhone закрыл бы его.
      if (box.contains(document.activeElement) && document.activeElement.tagName === "SELECT") document.activeElement.blur();
      box.innerHTML = v ? body[key]() : '<div class="note vo-load">Загружаю…</div>';
    }
  }
  const shown = () => { draw(); repaint(); };

  // ---------- бот ----------
  async function load() {
    const my = ++turn;
    try { const x = await api(url); if (my === turn) { v = x; shown(); } } catch (e) { if (my === turn && !v) for (const s of Object.values(parts)) { const b = s.querySelector(".vo"); if (b) b.innerHTML = `<div class="note">${esc(e.message)}</div>`; } }
  }
  /** Голоса и остаток тарифа приходят после всего: без них страница уже понятна. */
  const extras = () => Promise.all([
    Promise.all([import("../voicesettings.js"), api("/text-reels/config")]).then(([m, c]) => { vs = m; cfg = c; shown(); }),
    api("/factory/voice-plan").then((p) => { plan = p; draw(); }),
  ].map((p) => p.catch(() => {})));
  /** Правки уходят по одной; не вышло — всё снова как у бота. */
  const save = (d) => {
    const r = chain.then(() => api(url, { method: "PUT", body: JSON.stringify(d) }));
    chain = r.then(() => {}, () => {}); turn++;
    return r.then((x) => { v = x.voice; draw(); changed(x.cycle); return v; }, (e) => { draw(); throw e; });
  };
  const set = (d) => { hush(); return save(d).catch((e) => toast(e.message)); };
  async function hear(key) {
    const same = on === key;
    hush();
    if (same) return;
    const was = v.reel[key].kept;
    busy = key; if (!was) draw();
    try {
      const r = await api(`${url}/listen`, { method: "POST", body: JSON.stringify({ at: v.topic.at, what: key }) });
      if (v.reel[key]) v.reel[key].kept = true;
      busy = ""; on = key;
      const started = play(r, () => { on = ""; draw(); });
      draw();
      // Озвучка шла дольше, чем телефон помнит нажатие: звук включается вторым.
      await started?.catch?.(() => { hush(); toast("Готово. Нажмите «Послушать»"); });
    } catch (e) { busy = ""; on = ""; draw(); toast(e.message); }
  }
  /** Голос этого треда: та же шторка, что в «Настройках», только сохраняется он здесь. */
  const pick = () => {
    if (!vs || !cfg) return toast("Список голосов ещё загружается");
    hush();
    vs.openVoiceSettings({
      api, toast, cfg, prefs: v.narrator, onSave: (p, c) => { cfg = c; },
      own: { intro: "Этот голос читает только ролики этого треда. Остальные ролики читает голос из «Настройки голоса». Всё сохраняется само.", done: "Сохранить для этого треда", saved: "Голос сохранён: он читает ролики этого треда", put: async (p) => (await save({ who: p })).narrator },
    });
  };

  load(); extras();
  return {
    /** Строки шагов; то, что внутри, живёт отдельно и при смене слов остаётся на месте (`paintRoad`). */
    steps: (c) => ["tr", "tafsir"].map((k) => `<div class="rsx" data-voice="${k}"><button type="button" class="rs" aria-expanded="false">${head(words[k](c.settings.voice)[0], NAME[k], esc(words[k](c.settings.voice)[1]))}<i class="chev"></i></button><div class="fold-b" inert><div class="vo"></div></div></div>`).join(""),
    wire(road) {
      for (const step of road.querySelectorAll("[data-voice]")) {
        const key = step.dataset.voice, btn = step.querySelector(".rs");
        if (parts[key] === step) continue;
        parts[key] = step;
        btn.onclick = () => {
          const open = step.classList.toggle("open");
          btn.setAttribute("aria-expanded", String(open)); step.querySelector(".fold-b").toggleAttribute("inert", !open);
          if (open) { opened.add(key); draw(); } else if (on === key) hush();
        };
        const box = step.querySelector(".vo");
        box.onchange = (e) => {
          const k = e.target.dataset.set;
          if (k) set({ [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
        };
        box.onclick = (e) => {
          const b = e.target.closest("button");
          if (b?.dataset.listen) hear(b.dataset.listen); else if (b?.dataset.pick !== undefined) pick(); else if (b?.dataset.common !== undefined) set({ who: null });
        };
      }
    },
    /** Тема ролика или её тафсир поменялись: цена и слова считаются заново. */
    refresh: load,
    /** Для вопроса перед запуском: во что обойдётся диктор. */
    launch() {
      if (!v) return "";
      const on = [v.tr && v.reel.tr, v.tafsir && v.reel.tafsir].filter(Boolean), one = on.reduce((n, p) => n + (p.usd || 0), 0), all = (v.tr ? v.thread.usd.tr || 0 : 0) + (v.tafsir ? v.thread.usd.tafsir || 0 : 0);
      return one ? ` Диктор ElevenLabs: ${price(one)} за первый ролик, ${price(all)} на все ${plural(v.thread.topics, "тему", "темы", "тем")}.` : "";
    },
  };
}
