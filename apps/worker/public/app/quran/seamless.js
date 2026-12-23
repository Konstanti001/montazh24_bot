// Слитное прослушивание аятов (просьба Mi 2026-12-16): куски MP3 звучат как один файл, как дорожка будущего ролика.
// Раньше каждый аят ставился в <audio> по очереди: между ними iPhone заново открывал файл (пауза), а в начале и в
// конце каждого MP3 есть служебная тишина кодировщика (щелчок там, где чтец связал аяты). Теперь файлы заранее
// скачиваются и раскладываются через Web Audio встык, с точностью до отсчёта, и обрезаются так же, как при сборке:
// тихие края до 0,05 с / 0,1 с, между аятами 0,7 с тишины (AYAH_GAP_SEC), связанные аяты без паузы и без обрезки.
// Ни ролик, ни новый MP3 на сервере не собираются.

/** Тишина между аятами в ролике (packages/shared AYAH_GAP_SEC; тест сверяет). */
export const GAP_SEC = 0.7;
/** Обрезка тихих краёв, как edgeTrimFilter(-50, 0.05, 0.1) в media-engine. */
export const TRIM_DB = -50;
export const KEEP_START = 0.05;
export const KEEP_END = 0.1;
/** Если обрезка оставила меньше, аят берём целиком (как trimmedWav: аят никогда не теряется). */
export const MIN_KEEP_SEC = 0.3;
/** Связанные аяты сходятся внахлёст на миг: шов не щёлкает, даже если файлы разрезаны посреди звука. */
export const JOIN_FADE_SEC = 0.005;
/** Мягкий вход и выход каждого куска, чтобы край не щёлкал. */
export const EDGE_FADE_SEC = 0.004;
/** Сколько секунд вперёд держать готовыми (больше не качаем: длинный выбор не съедает память телефона). */
export const AHEAD_SEC = 25;

// ---------- без DOM (проверяется тестом tests/quran-seamless.test.mjs) ----------

/**
 * Служебная тишина кодировщика MP3 из заголовка Xing/Info + LAME (его пишут LAME и FFmpeg, им режутся наши аяты):
 * сколько отсчётов в начале (delay) и в конце (padding) не относятся к звуку. null, если заголовка нет.
 */
export function mp3Gapless(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let p = 0;
  if (b.length > 10 && b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) {
    p = 10 + ((b[6] & 0x7f) << 21 | (b[7] & 0x7f) << 14 | (b[8] & 0x7f) << 7 | (b[9] & 0x7f)) + (b[5] & 0x10 ? 10 : 0);
  }
  // Первый кадр: синхрослово 11 бит.
  const end = Math.min(b.length - 4, p + 4096);
  while (p < end && !(b[p] === 0xff && (b[p + 1] & 0xe0) === 0xe0)) p++;
  if (p >= end) return null;
  const ver = (b[p + 1] >> 3) & 3; // 3 = MPEG1, 2 = MPEG2, 0 = MPEG2.5
  const layer = (b[p + 1] >> 1) & 3; // 1 = Layer III
  const srIdx = (b[p + 2] >> 2) & 3;
  const mono = ((b[p + 3] >> 6) & 3) === 3;
  if (ver === 1 || layer !== 1 || srIdx === 3) return null;
  const rate = [[11025, 12000, 8000], null, [22050, 24000, 16000], [44100, 48000, 32000]][ver][srIdx];
  const spf = ver === 3 ? 1152 : 576;
  const side = ver === 3 ? (mono ? 17 : 32) : (mono ? 9 : 17);
  let x = p + 4 + side;
  const tag = String.fromCharCode(b[x], b[x + 1], b[x + 2], b[x + 3]);
  if (tag !== "Xing" && tag !== "Info") return null;
  const flags = (b[x + 4] << 24 | b[x + 5] << 16 | b[x + 6] << 8 | b[x + 7]) >>> 0;
  x += 8;
  let frames = null;
  if (flags & 1) { frames = (b[x] << 24 | b[x + 1] << 16 | b[x + 2] << 8 | b[x + 3]) >>> 0; x += 4; }
  if (flags & 2) x += 4;
  if (flags & 4) x += 100;
  if (flags & 8) x += 4;
  if (frames === null || x + 24 > b.length) return null;
  // Тег LAME: 9 байт имени кодировщика, …, на 21-м байте 12 бит delay и 12 бит padding.
  const d0 = b[x + 21], d1 = b[x + 22], d2 = b[x + 23];
  const delay = (d0 << 4) | (d1 >> 4), padding = ((d1 & 0x0f) << 8) | d2;
  if (delay > 4000 || padding > 4000) return null;
  return { rate, spf, frames, delay, padding };
}

/**
 * Какие отсчёты расшифрованного файла — звук. Браузеры по-разному: одни сами срезают служебную тишину, другие нет;
 * это видно по длине. `len` — длина расшифровки, `ctxRate` — частота, к которой браузер её привёл.
 * Возвращает [from, to) в отсчётах расшифровки.
 */
export function encoderTrim(g, len, ctxRate) {
  if (!g) return [0, len];
  const k = ctxRate / g.rate;
  const n = len / k; // длина в отсчётах файла
  const valid = g.frames * g.spf - g.delay - g.padding;
  if (valid <= 0) return [0, len];
  // Уже срезано браузером: длина ≈ чистому звуку.
  if (Math.abs(n - valid) < (g.delay + g.padding) / 2 + 2) return [0, len];
  // Не срезано: впереди delay + задержка декодера 529; если браузер расшифровал и кадр Info, он тишиной в начале.
  const info = n >= (g.frames + 1) * g.spf - g.spf / 2 ? g.spf : 0;
  const from = Math.round((info + g.delay + 529) * k);
  const to = Math.min(len, from + Math.round(valid * k));
  return from < to ? [from, to] : [0, len];
}

/** Громкость отсчёта (по самому громкому каналу). */
const peak = (chs, i) => { let m = 0; for (const c of chs) { const v = Math.abs(c[i]); if (v > m) m = v; } return m; };

/**
 * Обрезка тихих краёв в пределах [from, to): со стороны `start`/`end` (true) остаётся KEEP_START/KEEP_END тишины.
 * Сторона, где чтец связал аят со следующим, не трогается. Если остаётся меньше MIN_KEEP_SEC, кусок берётся целиком.
 */
export function edgeTrim(chs, rate, from, to, sides = { start: true, end: true }) {
  const thr = Math.pow(10, TRIM_DB / 20);
  let a = from, z = to;
  if (sides.start) {
    let i = from; while (i < to && peak(chs, i) < thr) i++;
    a = Math.max(from, i - Math.round(KEEP_START * rate));
  }
  if (sides.end) {
    let i = to - 1; while (i >= a && peak(chs, i) < thr) i--;
    z = Math.min(to, i + 1 + Math.round(KEEP_END * rate));
  }
  return z - a >= MIN_KEEP_SEC * rate ? [a, z] : [from, to];
}

/** Мягкий вход и выход: `fin`/`fout` отсчётов по краям (линейно, как короткий afade). */
export function applyFades(chs, fin, fout) {
  for (const c of chs) {
    const n = c.length;
    for (let i = 0; i < Math.min(fin, n); i++) c[i] *= i / fin;
    for (let i = 0; i < Math.min(fout, n); i++) c[n - 1 - i] *= i / fout;
  }
}

/**
 * «Затихание на стыках» (Mi 2026-12-20): последние `fade.sec` секунд куска (не больше половины) затихают до −`fade.db`
 * дБ ровно по децибелам, как в ролике (`stopFadeFilter` в media-engine, `ayahFadeGain` в shared), а не обрываются на
 * эхе. Ставится только там, где чтец остановился и дальше пауза.
 */
export function stopFade(chs, rate, fade) {
  if (!fade || !(fade.db > 0) || !(fade.sec > 0)) return;
  for (const c of chs) {
    const n = c.length, len = Math.round(Math.min(fade.sec, n / rate / 2) * rate);
    if (len < 2) continue;
    const s = n - len;
    for (let i = s; i < n; i++) c[i] *= Math.pow(10, (-fade.db * ((i - s) / len)) / 20);
  }
}
/** Затухание в начале: первые `fade.inSec` секунд (не больше половины) входят от −`fade.db` дБ до полной, где чтец начал после паузы. */
export function riseFade(chs, rate, fade) {
  if (!fade || !(fade.db > 0) || !(fade.inSec > 0)) return;
  for (const c of chs) {
    const len = Math.round(Math.min(fade.inSec, c.length / rate / 2) * rate);
    if (len < 2) continue;
    for (let i = 0; i < len; i++) c[i] *= Math.pow(10, (-fade.db * (1 - i / len)) / 20);
  }
}

/**
 * Когда ставить следующий кусок: после паузы между аятами, а у связанных внахлёст на JOIN_FADE_SEC. `gap` 0 у своей
 * записи: её файлы разрезаны посреди родной паузы чтеца и встают встык без обрезки (Mi 2026-12-17, ayahGapFor).
 */
export const nextStart = (end, joined, gap = GAP_SEC) => (joined ? end - JOIN_FADE_SEC : end + gap);
/** Своя запись (`own.rec` + 8 знаков, packages/shared REC_RECITER_RE): между аятами пауза самого чтеца. */
export const isRecReciter = (r) => /^own\.rec[a-z0-9]{8}$/.test(String(r ?? ""));

// ---------- проигрыватель ----------

/** Полсекунды тишины WAV: пока она играет в <audio>, iPhone не глушит Web Audio переключателем «Бесшумно». */
function silentWav() {
  const n = 4000, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
  const s = (o, t) => [...t].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  s(0, "RIFF"); v.setUint32(4, 36 + n, true); s(8, "WAVE"); s(12, "fmt "); v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 8000, true); v.setUint32(28, 8000, true);
  v.setUint16(32, 1, true); v.setUint16(34, 8, true); s(36, "data"); v.setUint32(40, n, true);
  new Uint8Array(buf, 44).fill(128);
  return URL.createObjectURL(new Blob([buf], { type: "audio/wav" }));
}
let silence = null;

/** Сколько длится подъём и затухание общей громкости на ▶, паузе и стопе (как короткий фейд, без щелчка). */
export const FADE_MS = 40;
/**
 * Затухание на паузе и подъём на ▶ (Mi 2026-12-17: «сделать побольше, чтобы его было слышно»): 0,3 с, как пауза в
 * плеерах iPhone (звук заметно уходит, но нажатие не кажется запоздалым). Перемотка остаётся быстрой (FADE_MS).
 */
export const SOFT_FADE_MS = 300;

// Один звуковой контекст на страницу: новый на каждое нажатие заново настраивал звук iPhone (слышен писк).
let shared = null, idleTimer = null, active = 0;
export function audioContext() {
  clearTimeout(idleTimer);
  active++;
  if (!shared || shared.state === "closed") {
    const AC = window.AudioContext || window.webkitAudioContext;
    shared = new AC();
  }
  shared.resume?.().catch(() => {});
  return shared;
}
/** Когда ничего не играет, контекст засыпает (батарея), следующий ▶ его будит. */
export function idle() {
  if (--active > 0) return;
  active = 0;
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => shared?.suspend?.().catch(() => {}), 1500);
}
/** Плавно к громкости `to` за `ms` (по умолчанию FADE_MS) от текущего значения. */
export function fade(ctx, gain, to, ms = FADE_MS) {
  const t = ctx.currentTime, g = gain.gain;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(to, t + ms / 1000);
}

/**
 * Переключатель «Бесшумно» на iPhone глушит Web Audio, но не <audio>: просим режим «воспроизведение» (один раз:
 * каждая смена режима перестраивает звук телефона), а где этого нельзя, держим в `el` (<audio>) тишину.
 * Вызывать из нажатия. Возвращает `el`, если в нём крутится тишина (его pause()/play() вместе с Web Audio), иначе null.
 */
export function unmuteWebAudio(el) {
  try { if (navigator.audioSession && navigator.audioSession.type !== "playback") navigator.audioSession.type = "playback"; } catch { /* старый WebKit */ }
  const keep = !navigator.audioSession && el ? el : null;
  if (keep) { silence ??= silentWav(); keep.loop = true; keep.src = silence; keep.play().catch(() => {}); }
  return keep;
}

export const decode = (ctx, ab) => new Promise((ok, no) => {
  const p = ctx.decodeAudioData(ab, ok, no); // старый Safari знает только вариант с колбэками
  if (p?.then) p.then(ok, no);
});

/**
 * Один расшифрованный кусок, как он звучит на дорожке: без служебной тишины MP3, с обрезанными тихими краями (кроме
 * стороны связки) и мягкими краями. `g` — заголовок LAME (`mp3Gapless`). Возвращает буфер и где он лежит в файле:
 * `e0` — первый отсчёт звука файла (после служебной тишины), `a` — первый отсчёт буфера, отсчёты расшифровки.
 */
export function shapePiece(ctx, audio, g, { trim = true, prevJoined = false, joined = false, fade = null } = {}) {
  const rate = audio.sampleRate;
  const chs = Array.from({ length: audio.numberOfChannels }, (_, c) => audio.getChannelData(c));
  const [e0, e1] = encoderTrim(g, audio.length, rate);
  let a = e0, z = e1;
  if (trim) [a, z] = edgeTrim(chs, rate, a, z, { start: !prevJoined, end: !joined });
  const buf = ctx.createBuffer(chs.length, z - a, rate);
  const out = chs.map((c, k) => { const d = c.slice(a, z); buf.copyToChannel ? buf.copyToChannel(d, k) : buf.getChannelData(k).set(d); return buf.getChannelData(k); });
  applyFades(out, Math.round((prevJoined ? JOIN_FADE_SEC : EDGE_FADE_SEC) * rate), Math.round((joined ? JOIN_FADE_SEC : EDGE_FADE_SEC) * rate));
  if (!joined) stopFade(out, rate, fade);
  if (!prevJoined) riseFade(out, rate, fade);
  return { buf, e0, a, z, rate };
}

/**
 * Играет `count` кусков подряд как один файл. `load(i)` даёт { url, joined, trim, gap, fade } (fade — «Затихание на стыках»; joined: чтец связал этот кусок со
 * следующим; trim false — без обрезки краёв; gap — пауза после куска, по умолчанию GAP_SEC) или отказ. Вызывать прямо из нажатия (iPhone пускает звук только так).
 * Кусок, который не скачался или не расшифровался, пропускается (`onSkip`), остальные играют. В конце `onEnd`.
 * Возвращает { pause(), resume(), stop(), paused }.
 */
export function playSeamless(count, { load, onSkip = () => {}, onEnd = () => {}, el = null }) {
  const ctx = audioContext();
  const keep = unmuteWebAudio(el);
  // Общая громкость: ▶, пауза и стоп плавно поднимают и гасят звук, а не обрывают волну посреди (писк, Mi 2026-12-16).
  const master = ctx.createGain();
  master.gain.value = 0;
  master.connect(ctx.destination);
  fade(ctx, master, 1, SOFT_FADE_MS);
  let pauseTimer = null;

  const run = { stopped: false, paused: false, sources: [] };
  // Качаем на два куска вперёд, пока расшифровывается текущий.
  const got = new Map();
  const fetchOne = (i) => {
    if (i >= count) return null;
    if (!got.has(i)) {
      const p = Promise.resolve().then(() => load(i)).then(async (x) => {
        const r = await fetch(x.url);
        if (!r.ok) throw new Error(String(r.status));
        return { joined: Boolean(x.joined), trim: x.trim !== false, gap: typeof x.gap === "number" ? x.gap : GAP_SEC, fade: x.fade || null, bytes: await r.arrayBuffer() };
      });
      p.catch(() => {});
      got.set(i, p);
    }
    return got.get(i);
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  (async () => {
    let cursor = 0, prevJoined = false, last = null;
    for (let i = 0; i < count; i++) {
      // Не уходить слишком далеко вперёд (на паузе время стоит, и загрузка тоже ждёт).
      while (!run.stopped && cursor - ctx.currentTime > AHEAD_SEC) await wait(300);
      if (run.stopped) return;
      fetchOne(i + 1); fetchOne(i + 2);
      let item, audio;
      try {
        item = await fetchOne(i);
        const head = new Uint8Array(item.bytes.slice(0, 8192)); // decodeAudioData забирает буфер
        audio = await decode(ctx, item.bytes);
        item.g = mp3Gapless(head);
      } catch (e) {
        got.delete(i);
        if (run.stopped) return;
        onSkip(e, i);
        // Связанный со следующим кусок пропал: дальше обычная пауза, а не стык.
        if (prevJoined) cursor += JOIN_FADE_SEC + GAP_SEC;
        prevJoined = false;
        continue;
      }
      got.delete(i);
      if (run.stopped) return;
      const joined = item.joined && i + 1 < count;
      const { buf } = shapePiece(ctx, audio, item.g, { trim: item.trim, prevJoined, joined, fade: item.fade });
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(master);
      // Первый кусок сразу; дальше по расписанию. Если сеть не успела, кусок идёт, как только готов.
      const when = Math.max(cursor, ctx.currentTime + 0.06);
      src.start(when);
      run.sources.push(src);
      src.onended = () => { run.sources = run.sources.filter((s) => s !== src); };
      cursor = nextStart(when + buf.duration, joined, item.gap);
      prevJoined = joined;
      last = src;
    }
    if (run.stopped) return;
    if (!last) { finish(); return; }
    last.onended = () => { run.sources = run.sources.filter((s) => s !== last); finish(); };
  })();

  function finish() {
    if (run.stopped) return;
    stop();
    onEnd();
  }
  function stop() {
    if (run.stopped) return;
    run.stopped = true;
    clearTimeout(pauseTimer);
    const sources = run.sources;
    fade(ctx, master, 0, SOFT_FADE_MS);
    // Звук сначала гаснет, потом источники останавливаются; контекст остаётся для следующего ▶.
    setTimeout(() => {
      for (const s of sources) { try { s.stop(); } catch { /* уже кончился */ } }
      master.disconnect();
      idle();
    }, SOFT_FADE_MS + 30);
    if (keep) { keep.pause(); keep.removeAttribute("src"); keep.load?.(); }
  }
  return {
    get paused() { return run.paused; },
    pause() {
      run.paused = true;
      fade(ctx, master, 0, SOFT_FADE_MS);
      clearTimeout(pauseTimer);
      pauseTimer = setTimeout(() => { if (run.paused && !run.stopped) ctx.suspend?.().catch(() => {}); }, SOFT_FADE_MS + 30);
      keep?.pause();
    },
    resume() {
      run.paused = false;
      clearTimeout(pauseTimer);
      const up = () => { if (!run.paused && !run.stopped) fade(ctx, master, 1, SOFT_FADE_MS); };
      const r = ctx.resume?.();
      if (r?.then) r.then(up, up); else up();
      keep?.play().catch(() => {});
    },
    stop,
  };
}
