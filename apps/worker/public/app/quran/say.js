// Пробное чтение текста (Mi 2026-12-22: «можно сделать ещё озвучку тестовую, чтобы просто прослушать бесплатным
// голосом… микрофончик»): читает голос самого телефона или компьютера, ничего не тратится. Диктор — только «Озвучить».

const ARABIC = "\\u0600-\\u06FF\\u0750-\\u077F\\uFB50-\\uFDFF\\uFE70-\\uFEFF";
const RUNS = new RegExp(`[${ARABIC}]+(?:\\s+[${ARABIC}]+)*`, "g");
const MAX = 180;

/**
 * Текст кусками для голоса устройства: предложения, а арабские слова внутри них отдельно, их читает арабский голос.
 * Длинное предложение рвётся на запятой или пробеле: в Chrome голос из сети замолкает на длинном куске.
 */
export function speechRuns(text) {
  const out = [];
  const add = (t, lang) => {
    let s = t.replace(/\s+/g, " ").trim();
    while (s.length > MAX) {
      const cut = Math.max(s.lastIndexOf(", ", MAX - 1), s.lastIndexOf("; ", MAX - 1), s.lastIndexOf(" — ", MAX - 1));
      const at = cut > 40 ? cut + 1 : s.lastIndexOf(" ", MAX) > 0 ? s.lastIndexOf(" ", MAX) : MAX;
      out.push({ text: s.slice(0, at).trim(), lang });
      s = s.slice(at).trim();
    }
    if (/[\p{L}\p{N}]/u.test(s)) out.push({ text: s, lang });
  };
  const plain = String(text || "").replace(/\s*ﷺ/g, ", да благословит его Аллах и приветствует");
  for (const line of plain.match(/[^.!?…\n]+[.!?…»"]*/g) || []) {
    let at = 0;
    for (const m of line.matchAll(RUNS)) { add(line.slice(at, m.index), "ru"); add(m[0], "ar"); at = m.index + m[0].length; }
    add(line.slice(at), "ru");
  }
  return out;
}

/** Лучший голос языка: «улучшенные» и «естественные» впереди обычных. */
export function pickDeviceVoice(voices, lang) {
  const list = voices.filter((v) => String(v.lang).toLowerCase().replace("_", "-").split("-")[0] === lang);
  return list.find((v) => /natural|premium|enhanced|улучш/i.test(v.name)) || list.find((v) => v.default) || list[0] || null;
}

/**
 * Прочитать текст голосом устройства. `onEnd` — дочитал, `onFail` — такого голоса здесь нет (или он так и не начал).
 * Возвращает { stop }; после stop ни один из двух не зовётся.
 */
export function sayFree(text, { onEnd, onFail }) {
  const synth = globalThis.speechSynthesis, U = globalThis.SpeechSynthesisUtterance;
  let over = false, started = false, timer = 0;
  const finish = (f) => { if (over) return; over = true; clearTimeout(timer); try { synth?.cancel(); } catch { /* уже молчит */ } f?.(); };
  const run = { stop: () => finish(null), parts: [] };
  // Список голосов бывает пустым, пока страница их не спросила: тогда язык выбирает само устройство.
  const voices = synth?.getVoices?.() || [];
  const ru = pickDeviceVoice(voices, "ru"), ar = pickDeviceVoice(voices, "ar");
  if (!synth || !U || (voices.length && !ru)) { setTimeout(() => finish(onFail), 0); return run; }
  const list = speechRuns(text).filter((x) => x.lang === "ru" || !voices.length || ar);
  // Один арабский, а арабского голоса нет: молча «дочитать» нельзя, кнопка казалась бы сломанной.
  if (!list.length) { setTimeout(() => finish(speechRuns(text).length ? onFail : onEnd), 0); return run; }
  synth.cancel();
  // Куски держим у себя: иначе браузер убирает их из памяти и конец чтения не приходит.
  run.parts = list.map((x, i) => {
    const u = new U(x.text), v = x.lang === "ar" ? ar : ru;
    u.lang = v ? v.lang : x.lang === "ar" ? "ar-SA" : "ru-RU";
    if (v) u.voice = v;
    u.onstart = () => { started = true; clearTimeout(timer); };
    const next = () => { if (i === list.length - 1) finish(onEnd); };
    u.onend = next;
    u.onerror = () => (started ? next() : finish(onFail));
    return u;
  });
  run.parts.forEach((u) => synth.speak(u));
  timer = setTimeout(() => { if (!started) finish(onFail); }, 3000);
  return run;
}

export const MIC = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
export const STOP = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2.5"/></svg>';

/**
 * Кнопка «Прослушать бесплатно» (Mi 2026-12-23: «сюда его тоже… прослушать перед продакшеном»): читает голос устройства, а
 * если русского у него нет — бесплатный голос сервиса (`service(text)` → { parts, rate }). Ушли со страницы — замолкает.
 * `onEnd(error?)` — дочитал или не получилось; после stop не зовётся.
 */
export function readFree(text, { service, onEnd }) {
  let over = false, audio = null, timer = 0;
  const away = () => { if (document.hidden) finish(); };
  const finish = (error) => { if (!over) { quiet(); onEnd(error); } };
  const quiet = () => { over = true; clearTimeout(timer); document.removeEventListener("visibilitychange", away); device.stop(); audio?.pause(); };
  const onFail = async () => {
    try {
      const r = await service(text);
      if (over) return;
      audio = new Audio();
      let i = 0;
      const next = () => {
        if (over) return;
        const p = r.parts[i++];
        if (!p) return finish();
        audio.src = p.url; audio.playbackRate = r.rate || 1;
        audio.onended = () => { timer = setTimeout(next, (p.pause || 0) * 1000); };
        audio.onerror = next;
        audio.play().catch(() => finish(new Error("Нажмите «Прослушать бесплатно» ещё раз.")));
      };
      next();
    } catch (e) { finish(e); }
  };
  document.addEventListener("visibilitychange", away);
  const device = sayFree(text, { onEnd: () => finish(), onFail });
  return { stop: () => { if (!over) quiet(); } };
}
