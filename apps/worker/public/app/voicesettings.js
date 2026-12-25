// «Настройки → Голос»: the voice, reading manner, speed, pause, voice for Arabic inserts, preview phrase and own voices.
// Set once and saved for the user (PUT /api/text-reels/voice-prefs); every new text reel starts with it.
// Opened from the main app's «Настройки» and from the «Текст или аудио → Reels» page («Изменить» on the voice line).
import { pushBack } from "./backstack.js";

const tg = window.Telegram?.WebApp;

export const PROV = { openai: "OpenAI", elevenlabs: "ElevenLabs", gemini: "Gemini", google: "Google", own: "Мой голос" };
const GENDER = { male: "муж.", female: "жен.", neutral: "нейтр." };
const LANGS = [["ru", "Русский"], ["ar", "Арабский"], ["en", "Английский"]];
export const DEFAULT_PREFS = { voice: null, arabicVoice: null, style: "calm", speed: 1, pauseSec: 0.35, elevenModel: "eleven_v4", previewText: "" };

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const same = (a, b) => Boolean(a && b && a.provider === b.provider && a.id === b.id);

/** Ready voices: own ones first, then the services' voices. */
export function allVoices(cfg) {
  const own = (cfg?.own || []).filter((v) => v.status === "ready").map((v) => ({ provider: "own", id: v.id, name: v.name, gender: "neutral", note: v.kind === "pro" ? "профессиональный клон" : "быстрый клон", paid: true }));
  return [...own, ...(cfg?.voices || [])];
}

/** The first voice a new user gets: ElevenLabs if connected, else whatever is there. */
export function defaultVoice(cfg) {
  const v = allVoices(cfg).find((x) => x.provider === "elevenlabs") || allVoices(cfg)[0];
  return v ? { provider: v.provider, id: v.id } : null;
}

/** Saved settings with every field filled; a voice that is gone is replaced by the default one. */
export function fillPrefs(cfg, prefs) {
  const p = { ...DEFAULT_PREFS, ...(prefs || {}) };
  const list = allVoices(cfg);
  if (!p.voice || !list.some((v) => same(v, p.voice))) p.voice = defaultVoice(cfg);
  if (p.arabicVoice && !list.some((v) => same(v, p.arabicVoice))) p.arabicVoice = null;
  return { voice: p.voice, arabicVoice: p.arabicVoice, style: p.style, speed: Number(p.speed), pauseSec: Number(p.pauseSec), elevenModel: p.elevenModel, previewText: p.previewText || "" };
}

/** «Марин» and «OpenAI · Спокойно · 1.00× · пауза 0.35 с»: the short line shown in a branch and in «Настройки». */
export function voiceSummary(cfg, prefs) {
  const v = prefs?.voice && allVoices(cfg).find((x) => same(x, prefs.voice));
  if (!v) return { name: "Голос не выбран", info: "Нажмите, чтобы выбрать" };
  const style = cfg?.styles?.find((s) => s.id === prefs.style)?.title;
  const ar = prefs.arabicVoice && allVoices(cfg).find((x) => same(x, prefs.arabicVoice));
  return {
    name: `${v.name}${v.paid ? " 💎" : ""}`,
    info: [PROV[v.provider], style, `${Number(prefs.speed).toFixed(2)}×`, `пауза ${Number(prefs.pauseSec).toFixed(2)} с`, ar ? `арабский: ${ar.name}` : null].filter(Boolean).join(" · "),
  };
}

let current = null; // the open sheet, so the Telegram back arrow can close it

export function voiceSettingsOpen() { return Boolean(current); }
export function closeVoiceSettings() { if (!current) return false; current.close(); return true; }

/**
 * Open the sheet. `api(path, opts)` and `toast(msg)` come from the page; `prefs` is the page's current choice
 * (defaults to the saved one); `language` is the language of the preview phrase. `onSave(prefs, cfg)` gets the saved settings.
 * `own` — the voice of one thread of «Контент-завод» (Mi 2026-12-25), not of all reels: its words (`intro`, `done`, `saved`)
 * and `put(prefs)` that keeps it there.
 */
export async function openVoiceSettings({ api, toast, cfg, prefs, language = "ru", onSave, onClose, own } = {}) {
  if (current) return;
  if (!cfg) cfg = await api("/text-reels/config");
  const st = { ...fillPrefs(cfg, prefs || cfg.prefs), vFilter: "all", vProv: "all", lang: language };

  const sheet = el("div", "sheet vs");
  sheet.setAttribute("role", "dialog");
  sheet.setAttribute("aria-label", "Настройка голоса");
  sheet.innerHTML = `
    <div class="sheetbox">
      <div class="sheethead"><button type="button" class="secondary" data-close>← Назад</button><b>🎙 Настройка голоса</b></div>
      <p class="muted">${own?.intro ?? "Выберите голос один раз. Он читает ролики «Текст или аудио → Reels» и тафсир в «Коран → Reels». Всё сохраняется само."}</p>
      <div class="vs-chips" data-filter>
        <button type="button" data-v="all" class="on">Все</button>
        <button type="button" data-v="male">Мужские</button>
        <button type="button" data-v="female">Женские</button>
        <button type="button" data-v="own">Мои голоса</button>
      </div>
      <div class="vs-chips" data-prov></div>
      <p class="muted hidden" data-elerr></p>
      <div class="vs-voices" data-voices></div>
      <p class="muted hidden" data-none>Нет подключённых голосов. Нужен ключ ElevenLabs, Gemini или Google.</p>
      <details data-lib class="hidden">
        <summary>Найти голос в ElevenLabs</summary>
        <p class="muted">Самые популярные сверху. Образцы бесплатные. «Добавить» ставит голос первым в вашем списке. Любой голос ElevenLabs читает и по-русски, и по-арабски, но с выговором своего языка.</p>
        <div class="vs-chips" data-libf>
          <button type="button" data-l="ru">Русские</button>
          <button type="button" data-l="ar">Арабские</button>
        </div>
        <div class="vs-chips" data-libf>
          <button type="button" data-g="male" class="on">Мужские</button>
          <button type="button" data-g="female">Женские</button>
          <button type="button" data-calm>Спокойные</button>
        </div>
        <input data-k="libq" type="search" maxlength="60" enterkeyhint="search" placeholder="Поиск по имени" aria-label="Поиск голоса по имени" />
        <div class="vs-lib" data-liblist></div>
        <button type="button" class="secondary hidden" data-libmore>Показать ещё</button>
      </details>
      <label>Фраза для прослушивания
        <input data-k="previewText" type="text" maxlength="220" placeholder="Оставьте пустым для стандартной фразы" />
      </label>
      <label>Язык стандартной фразы
        <select data-k="lang">${LANGS.map(([v, t]) => `<option value="${v}">${t}</option>`).join("")}</select>
      </label>
      <p class="muted hidden" data-libhint>Меняет только фразу под кнопкой ▶, список голосов остаётся тем же. Арабские голоса: «Найти голос в ElevenLabs» → «Арабские».</p>
      <audio data-player class="hidden" controls preload="auto"></audio>
      <label>Манера чтения
        <select data-k="style">${(cfg.styles || []).map((s) => `<option value="${s.id}"></option>`).join("")}</select>
      </label>
      <label>Скорость: <b data-out="speed"></b>
        <input data-k="speed" type="range" min="0.7" max="1.3" step="0.05" />
      </label>
      <label>Пауза после предложения: <b data-out="pauseSec"></b> с
        <input data-k="pauseSec" type="range" min="0" max="1.5" step="0.05" />
      </label>
      <label data-model class="hidden">Модель ElevenLabs
        <select data-k="elevenModel">${(cfg.elevenModels || []).map((m) => `<option value="${m.id}"></option>`).join("")}</select>
      </label>
      <label>Голос для арабских вставок
        <select data-k="arabicVoice"></select>
      </label>
      <p class="muted">Арабские слова внутри русского или английского текста читаются по-арабски этим голосом.</p>
      <details data-own${cfg.canClone === false ? " hidden" : ""}>
        <summary>🎤 Свой голос <small class="beta">💎 в будущем платно</small></summary>
        <p class="muted">Голос клонируется в ElevenLabs. Запись делается прямо в боте голосовыми сообщениями.</p>
        <label>Название голоса <input data-k="ownName" type="text" maxlength="60" placeholder="Например: Мой голос" /></label>
        <button type="button" class="secondary" data-clone="quick">⚡ Быстрый клон: 1–3 минуты записи</button>
        <button type="button" class="secondary" data-clone="pro">🎓 Профессиональный: 30–60 минут записи</button>
        <p class="muted">После нажатия бот пришлёт инструкцию. Закройте приложение, запишите голосовые в чате с ботом и нажмите «Создать голос». Профессиональный клон обучается несколько часов и требует тарифа ElevenLabs Creator или выше.</p>
        <div data-ownlist></div>
      </details>
      <!-- Mi 2026-12-11: явная кнопка «Сохранить» (изменения и так сохраняются сами, кнопка дожидается сохранения и закрывает). -->
      <div class="vs-saved"><button type="button" class="primary" data-done>${own?.done ?? "Сохранить для всех роликов"}</button><small data-saved aria-live="polite"></small></div>
    </div>`;
  const q = (s) => sheet.querySelector(s);
  const k = (name) => q(`[data-k="${name}"]`);
  // Titles are set as text, never as HTML.
  (cfg.styles || []).forEach((s, i) => { k("style").options[i].textContent = s.title; });
  (cfg.elevenModels || []).forEach((m, i) => { k("elevenModel").options[i].textContent = m.title; });

  // The key is there, but the voices did not come: say why (a wrong key, a missing permission).
  if (cfg.elevenError) { q("[data-elerr]").textContent = `ElevenLabs: ${cfg.elevenError}`; q("[data-elerr]").classList.remove("hidden"); }

  k("previewText").value = st.previewText;
  k("lang").value = st.lang;
  k("style").value = st.style;
  k("speed").value = st.speed;
  k("pauseSec").value = st.pauseSec;
  k("elevenModel").value = st.elevenModel;

  const syncLabels = () => {
    q('[data-out="speed"]').textContent = Number(k("speed").value).toFixed(2);
    q('[data-out="pauseSec"]').textContent = Number(k("pauseSec").value).toFixed(2);
  };
  const syncModel = () => {
    const eleven = (v) => v && (v.provider === "elevenlabs" || v.provider === "own");
    q("[data-model]").classList.toggle("hidden", !(eleven(st.voice) || eleven(st.arabicVoice)));
  };
  const fillArabic = () => {
    const sel = k("arabicVoice");
    sel.innerHTML = "";
    const none = el("option", null, "Тот же голос"); none.value = ""; sel.append(none);
    for (const v of allVoices(cfg)) {
      const o = el("option", null, `${v.name} · ${PROV[v.provider]}${v.gender !== "neutral" ? " · " + GENDER[v.gender] : ""}`);
      o.value = `${v.provider}:${v.id}`;
      sel.append(o);
    }
    sel.value = st.arabicVoice ? `${st.arabicVoice.provider}:${st.arabicVoice.id}` : "";
  };
  const renderProviders = () => {
    const box = q("[data-prov]"); box.innerHTML = "";
    const provs = ["all", ...Object.keys(cfg.providers || {}).filter((p) => cfg.providers[p])];
    if (provs.length <= 2) return;
    for (const p of provs) {
      const b = el("button", st.vProv === p ? "on" : "", p === "all" ? "Все сервисы" : PROV[p]);
      b.type = "button";
      b.onclick = () => { st.vProv = p; renderProviders(); renderVoices(); };
      box.append(b);
    }
  };
  const renderVoices = () => {
    const box = q("[data-voices]"); box.innerHTML = "";
    const list = allVoices(cfg).filter((v) =>
      (st.vFilter === "all" || (st.vFilter === "own" ? v.provider === "own" : v.gender === st.vFilter)) &&
      (st.vProv === "all" || v.provider === st.vProv || st.vFilter === "own"));
    q("[data-none]").classList.toggle("hidden", allVoices(cfg).length > 0);
    if (!list.length && st.vFilter === "own") box.append(el("div", "muted", "Своих голосов пока нет. Запишите ниже в «Свой голос»."));
    for (const v of list) {
      const card = el("div", "vs-voice" + (same(st.voice, v) ? " on" : ""));
      const t = el("div", "vt");
      t.append(el("div", "vn", `${v.name}${v.paid ? " 💎" : ""}`), el("div", "vd", [PROV[v.provider], GENDER[v.gender], v.note].filter(Boolean).join(" · ")));
      const play = el("button", "secondary play", "▶");
      play.type = "button";
      play.setAttribute("aria-label", `Прослушать: ${v.name}`);
      play.onclick = (e) => { e.stopPropagation(); preview(v, play); };
      card.append(t, play);
      card.onclick = () => { st.voice = { provider: v.provider, id: v.id }; renderVoices(); syncModel(); saveSoon(); };
      box.append(card);
    }
  };
  // The server keeps every sample once for all users; this page also remembers the link, so a replay asks nothing.
  const heard = new Map();
  const preview = async (v, btn) => {
    stopLib();
    btn.textContent = "…"; btn.disabled = true;
    try {
      const body = JSON.stringify({
        voice: { provider: v.provider, id: v.id }, style: k("style").value, elevenModel: k("elevenModel").value, language: k("lang").value,
        text: k("previewText").value, speed: Number(k("speed").value),
      });
      // Links live an hour on the server; after 50 minutes a fresh one is asked for (the sample itself is not made again).
      let got = heard.get(body)?.at > Date.now() - 50 * 60_000 ? heard.get(body) : null;
      if (!got) { const r = await api("/text-reels/preview", { method: "POST", body }); got = { url: r.url, rate: r.rate || 1, at: Date.now() }; heard.set(body, got); }
      const p = q("[data-player]"); p.src = got.url; p.classList.remove("hidden");
      // The speed the service does not do itself, as in the reel (the pitch is kept). Loading resets playbackRate, not the default.
      p.defaultPlaybackRate = got.rate; p.playbackRate = got.rate;
      p.play().catch(() => {});
    } catch (e) { toast(e.message); }
    finally { btn.textContent = "▶"; btn.disabled = false; }
  };
  // «Найти голос в ElevenLabs»: the library is asked only when the section is opened.
  const lib = { lang: language === "ar" ? "ar" : "ru", gender: "male", calm: false, page: 0, list: [], more: false, run: 0, audio: null, playing: null };
  const stopLib = () => { if (lib.audio) { lib.audio.pause(); lib.audio = null; } if (lib.playing) { lib.playing.classList.remove("on"); lib.playing.setAttribute("aria-label", lib.playing.dataset.play); lib.playing = null; } };
  const loadLib = async (more = false) => {
    const run = ++lib.run, box = q("[data-liblist]"), btn = q("[data-libmore]");
    if (!more) { stopLib(); lib.page = 0; lib.list = []; box.innerHTML = ""; box.append(el("p", "muted", "Ищу голоса…")); }
    btn.classList.add("hidden");
    try {
      const u = new URLSearchParams({ lang: lib.lang, gender: lib.gender, calm: lib.calm ? "1" : "", search: k("libq").value.trim(), page: String(lib.page) });
      const r = await api(`/text-reels/voices/library?${u}`);
      if (run !== lib.run) return;
      if (!more) box.innerHTML = "";
      lib.list.push(...r.voices); lib.more = r.more;
      for (const v of r.voices) box.append(libRow(v));
      if (!lib.list.length) box.append(el("p", "muted", "Ничего не нашлось. Попробуйте другое имя."));
      btn.classList.toggle("hidden", !lib.more);
    } catch (e) {
      if (run !== lib.run) return;
      if (!more) { box.innerHTML = ""; box.append(el("p", "muted", e.message)); } else { lib.page--; toast(e.message); btn.classList.remove("hidden"); }
    }
  };
  const mine = (id) => (cfg.voices || []).some((x) => x.provider === "elevenlabs" && x.id === id);
  function libRow(v) {
    const row = el("div", "vs-librow");
    const play = el("button", "vs-pl"); play.type = "button"; play.disabled = !v.preview;
    play.dataset.play = `Прослушать: ${v.name}`; play.setAttribute("aria-label", play.dataset.play);
    play.onclick = () => {
      const again = lib.playing === play;
      stopLib(); q("[data-player]").pause();
      if (again) return;
      const a = new Audio(v.preview);
      lib.audio = a; lib.playing = play; play.classList.add("on"); play.setAttribute("aria-label", `Остановить: ${v.name}`);
      a.onended = () => { if (lib.audio === a) stopLib(); };
      a.play().catch(() => { if (lib.audio === a) { stopLib(); toast("Образец не открылся, попробуйте ещё раз"); } });
    };
    const t = el("div", "vt"); t.append(el("div", "vn", v.name), el("div", "vd", v.note || (lib.lang === "ar" ? "арабский голос" : "русский голос")));
    const add = el("button", "secondary vs-add", mine(v.id) ? "Добавлен" : "Добавить"); add.type = "button"; add.disabled = mine(v.id);
    add.onclick = async () => {
      add.disabled = true; add.textContent = "Добавляю…";
      try {
        const r = await api("/text-reels/voices/library", { method: "POST", body: JSON.stringify({ id: v.id, owner: v.owner, name: v.name }) });
        cfg.voices = [{ provider: "elevenlabs", id: r.id, name: v.name, gender: v.gender, note: v.note || undefined, paid: true }, ...(cfg.voices || []).filter((x) => !(x.provider === "elevenlabs" && x.id === r.id))];
        add.textContent = "Добавлен";
        renderVoices(); fillArabic(); q("[data-voices]").scrollTop = 0;
        toast(`${v.name} теперь первый в списке голосов`);
      } catch (e) { add.disabled = false; add.textContent = "Добавить"; toast(e.message); }
    };
    row.append(play, t, add);
    return row;
  }
  if (cfg.canClone && cfg.providers?.elevenlabs) sheet.querySelectorAll("[data-lib], [data-libhint]").forEach((x) => x.classList.remove("hidden"));
  q("[data-lib]").addEventListener("toggle", () => { if (!q("[data-lib]").open) stopLib(); else if (!lib.list.length) loadLib(); });
  const libLang = (lang) => { lib.lang = lang; sheet.querySelectorAll("[data-l]").forEach((x) => x.classList.toggle("on", x.dataset.l === lang)); };
  libLang(lib.lang);
  sheet.querySelectorAll("[data-libf] button").forEach((b) => (b.onclick = () => {
    if (b.dataset.l) libLang(b.dataset.l);
    else if (b.dataset.g) { lib.gender = b.dataset.g; sheet.querySelectorAll("[data-libf] [data-g]").forEach((x) => x.classList.toggle("on", x === b)); }
    else { lib.calm = !lib.calm; b.classList.toggle("on", lib.calm); }
    loadLib();
  }));
  let libTimer = null;
  k("libq").addEventListener("input", () => { clearTimeout(libTimer); libTimer = setTimeout(() => loadLib(), 500); });
  q("[data-libmore]").onclick = () => { lib.page++; loadLib(true); };
  const renderOwn = () => {
    const box = q("[data-ownlist]"); box.innerHTML = "";
    const ST = { recording: "🎙 идёт запись в боте", creating: "⏳ создаётся", training: "🎓 обучается (несколько часов)", ready: "✅ готов" };
    for (const v of cfg.own || []) {
      const row = el("div", "vs-own");
      row.append(el("div", null, `${v.name} · ${v.kind === "pro" ? "проф." : "быстрый"} · ${ST[v.status] || v.status}`));
      const del = el("button", "secondary", "Удалить"); del.type = "button";
      del.onclick = async () => {
        if (!confirm(`Удалить голос «${v.name}»?`)) return;
        try {
          await api(`/text-reels/voices/${encodeURIComponent(v.id)}`, { method: "DELETE" });
          cfg = await api("/text-reels/config");
          if (same(st.voice, { provider: "own", id: v.id })) st.voice = defaultVoice(cfg);
          if (same(st.arabicVoice, { provider: "own", id: v.id })) st.arabicVoice = null;
          renderOwn(); renderVoices(); fillArabic(); syncModel(); saveSoon();
        } catch (e) { toast(e.message); }
      };
      row.append(del); box.append(row);
    }
  };

  q("[data-filter]").querySelectorAll("button").forEach((b) => (b.onclick = () => {
    q("[data-filter]").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    st.vFilter = b.dataset.v; renderVoices();
  }));
  ["speed", "pauseSec"].forEach((n) => k(n).addEventListener("input", syncLabels));
  k("arabicVoice").onchange = () => {
    const v = k("arabicVoice").value;
    st.arabicVoice = v ? { provider: v.split(":")[0], id: v.split(":").slice(1).join(":") } : null;
    syncModel(); saveSoon();
  };
  sheet.querySelectorAll("[data-clone]").forEach((b) => (b.onclick = async () => {
    try {
      await api("/text-reels/voices", { method: "POST", body: JSON.stringify({ kind: b.dataset.clone, name: k("ownName").value }) });
      toast("Бот прислал инструкцию в чат. Закройте приложение и запишите голосовое сообщение.");
      tg?.close?.();
    } catch (e) { toast(e.message); }
  }));

  const onTgBack = () => close();
  let releaseBack = () => {};
  function close() {
    if (current !== handle) return;
    current = null;
    flush();
    q("[data-player]").pause(); stopLib(); clearTimeout(libTimer);
    sheet.remove();
    document.body.classList.remove("noscroll");
    releaseBack();
    onClose?.();
  }
  const handle = { close };
  q("[data-close]").onclick = close;
  q("[data-done]").onclick = async () => {
    const btn = q("[data-done]");
    btn.disabled = true;
    await flush();
    btn.disabled = false;
    if (sent === null) return; // not saved: the line says why, the sheet stays open
    mark("✓ Сохранено");
    toast(own?.saved ?? "Голос сохранён: он читает все ролики");
    close();
  };
  // Like the subtitle style: every change is saved by itself a moment later (and when the sheet closes).
  const body = () => ({
    voice: st.voice, arabicVoice: st.arabicVoice, style: k("style").value, speed: Number(k("speed").value),
    pauseSec: Number(k("pauseSec").value), elevenModel: k("elevenModel").value || "eleven_v4", previewText: k("previewText").value.trim(),
  });
  let sent = JSON.stringify(body()), timer = null;
  const mark = (t) => { q("[data-saved]").textContent = t; };
  async function flush() {
    clearTimeout(timer); timer = null;
    const b = body();
    if (!b.voice) return;
    const json = JSON.stringify(b);
    if (json === sent) return;
    sent = json;
    mark("Сохраняю…");
    try {
      const saved = own ? await own.put(b) : await api("/text-reels/voice-prefs", { method: "PUT", body: json });
      if (!own) cfg.prefs = saved;
      onSave?.(fillPrefs(cfg, saved), cfg);
      mark("✓ Сохранено");
    } catch (e) { sent = null; mark("Не сохранилось, попробую при следующем изменении"); toast(e.message); }
  }
  function saveSoon() { clearTimeout(timer); timer = setTimeout(flush, 700); }
  ["style", "elevenModel", "speed", "pauseSec"].forEach((n) => k(n).addEventListener("change", saveSoon));
  k("previewText").addEventListener("input", saveSoon);

  syncLabels(); renderProviders(); renderVoices(); fillArabic(); renderOwn(); syncModel();
  current = handle;
  document.body.append(sheet);
  document.body.classList.add("noscroll");
  releaseBack = pushBack(onTgBack);
  // Show the chosen voice right away.
  q(".vs-voice.on")?.scrollIntoView?.({ block: "nearest" });
}
