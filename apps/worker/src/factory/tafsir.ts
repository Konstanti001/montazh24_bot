import {
  isTafsirStep, isTopicBook, mushafLine, proofInfo, QUOTE_BOOKS, readyExact, readyFits, readyTafsir, SURAH_NAMES, tafsirBookLine, TAFSIR_STEP_IDS, TAFSIR_STEPS, TAFSIR_STYLES, tafsirSettings, TafsirSettingsSchema, tafsirSig,
  TOPIC_BOOKS_MORE, TOPIC_COST_GUESS, topicDalil, topicKey, topicsAhead, topicTafsir, unitLabel, withTopicBook, type PassedStep, type ShownTafsir, type TafsirSettings, type TafsirStep, type TafsirStyle,
  type TopicBookId, type TopicPlace, type TopicRow, type TopicSource,
} from "@montazher/shared";
import { busy, BUSY_WAIT, say } from "./ayahs.ts";
import { JOB_POST, sha16, subtopicEdits, syncTopicDalil, themeNames, type Env, type ReelJob } from "./bridge.ts";
import { getCycle, type Cycle } from "./db.ts";
import { NotWritten, writeTopic, type Written } from "./tafsir-write.ts";

/**
 * «Тафсир» in the settings of a «Коран по темам» thread (Mi 2026-12-25: «я, допустим, как админ, там, значит, должен быть
 * блок тафсир… какие книги, какие темы… какой ты хочешь стиль. Либо по промпту»). A text belongs to a topic of the thread,
 * not to its reel: it can be seen and corrected before the reel is built, and it stays the same until the reel is out. Our
 * own texts are in the code (`topic-tafsir`); what the AI wrote for the thread and the owner's words are kept here.
 */

// ---------- what the thread keeps about a topic ----------

/** The AI at work, step by step, for the page that waits; `failed`: the reason is in `error`, the text before it stays. */
type State = "reading" | "writing" | "checking" | "failed";
interface Row extends TopicRow { step: TafsirStep | null; text: string | null; own: string | null; sources: TopicSource[]; passed: PassedStep[]; sig: string | null; state: State | null; error: string | null; cost: number | null; at: number }
interface Raw { step: string | null; text: string | null; own: string | null; sources: string | null; passed: string | null; sig: string | null; state: State | null; error: string | null; cost: number | null; updated_at: number }
const parse = <T>(s: string | null): T[] => { try { return s ? JSON.parse(s) as T[] : []; } catch { return []; } };
const rowOf = (r: Raw): Row => ({ ...r, step: isTafsirStep(r.step) ? r.step : null, sources: parse(r.sources), passed: parse(r.passed), at: r.updated_at });
const AT = "cycle_id = ? AND surah = ? AND ayah_from = ? AND ayah_to = ?";
const keyOf = (id: string, t: TopicPlace) => [id, t.surah, t.from, t.to] as const;

export async function topicRow(env: Env, cycleId: string, at: TopicPlace): Promise<Row | null> {
  const r = await env.DB.prepare(`SELECT * FROM factory_tafsir WHERE ${AT}`).bind(...keyOf(cycleId, at)).first<Raw>();
  return r && rowOf(r);
}
async function put(env: Env, cycleId: string, at: TopicPlace, p: Record<string, string | number | null>): Promise<void> {
  const cols = Object.keys(p);
  await env.DB.prepare(
    `INSERT INTO factory_tafsir (cycle_id, surah, ayah_from, ayah_to, updated_at, ${cols.join(", ")}) VALUES (?, ?, ?, ?, ?, ${cols.map(() => "?").join(", ")})
     ON CONFLICT (cycle_id, surah, ayah_from, ayah_to) DO UPDATE SET updated_at = excluded.updated_at, ${cols.map((c) => `${c} = excluded.${c}`).join(", ")}`,
  ).bind(...keyOf(cycleId, at), Date.now(), ...Object.values(p)).run();
}

// ---------- the AI writes ----------

/** A run of the queue ends within this time: a text that is still being written later was cut off. */
const ALIVE_MS = 15 * 60_000;
const atWork = (r: Row | null): boolean => Boolean(r?.state && r.state !== "failed" && Date.now() - r.at < ALIVE_MS);
/** How many times the AI may answer «too many requests» before the text is given up. */
const BUSY_TRIES = 12;
const MESSAGE = /^tafsir:([\w-]+):(\d+):(\d+):(\d+):(\w*):([01]):(\w*):(\d+)$/;
/** `own`: the mark of the owner's words that stood there when the text was asked for, only those it replaces. */
interface Ask { at: TopicPlace; step: TafsirStep | null; fresh: boolean; own: string; tries: number }
const send = (env: Env, cycleId: string, { at, step, fresh, own, tries }: Ask) =>
  env.RENDER_QUEUE.send({ factory: `tafsir:${cycleId}:${at.surah}:${at.from}:${at.to}:${step ?? ""}:${fresh ? 1 : 0}:${own}:${tries}` }, tries ? { delaySeconds: BUSY_WAIT } : undefined);
const markOf = async (own: string | null): Promise<string> => (own === null ? "" : (await sha16(own)).slice(0, 8));

/**
 * The queue writes the text: it takes minutes, the page does not wait. `step`: the owner asked for this very step; `fresh`:
 * not the text written by the same settings before. False: it is being written already.
 */
export async function askTafsir(env: Env, cycleId: string, at: TopicPlace, step: TafsirStep | null = null, fresh = false): Promise<boolean> {
  const now = Date.now();
  const took = await env.DB.prepare(
    `INSERT INTO factory_tafsir (cycle_id, surah, ayah_from, ayah_to, updated_at, state) VALUES (?, ?, ?, ?, ?, 'reading')
     ON CONFLICT (cycle_id, surah, ayah_from, ayah_to) DO UPDATE SET updated_at = excluded.updated_at, state = 'reading', error = NULL
       WHERE COALESCE(state, 'failed') = 'failed' OR updated_at < ? RETURNING own`,
  ).bind(...keyOf(cycleId, at), now, now - ALIVE_MS).first<{ own: string | null }>();
  if (!took) return false;
  await send(env, cycleId, { at, step, fresh, own: await markOf(took.own), tries: 0 });
  return true;
}

/** What the prompt says has changed: texts written by the former one are not taken for new threads any more. */
const PROMPT_V = 1;
/** The same topic by the same settings is written once: another thread, or the owner who comes back to a step, gets it for nothing. */
async function written(env: Env, at: TopicPlace, name: string, s: TafsirSettings, step: TafsirStep | null, fresh: boolean, stage: (x: "writing" | "checking") => Promise<void>): Promise<Written> {
  const key = `quran-cache/topic-tafsir/${topicKey(at).replace(":", "-")}/${await sha16(`${PROMPT_V}|${tafsirSig(s, step)}`)}.json`;
  const kept = fresh ? null : await env.BUCKET.get(key).catch(() => null);
  if (kept) return { ...await kept.json<Written>(), cost: 0 };
  const w = await writeTopic(env, at, name, s, step, stage);
  await env.BUCKET.put(key, JSON.stringify(w)).catch((e: unknown) => console.error("tafsir keep", say(e)));
  return w;
}
const nameOf = (list: readonly { surah: number; from: number; name: string }[], at: TopicPlace) => list.find((t) => t.surah === at.surah && t.from === at.from)?.name ?? "";

/** «tafsir:…» of the queue. Returns the thread when it may go on (a reel that waited for this text is built), else null. */
export async function runTafsir(env: Env, message: string): Promise<string | null> {
  const m = MESSAGE.exec(message), cy = m && await getCycle(env, m[1]!, null);
  if (!m || !cy) return null;
  const at: TopicPlace = { surah: +m[2]!, from: +m[3]!, to: +m[4]! }, step = isTafsirStep(m[5]) ? m[5] : null, fresh = m[6] === "1", tries = +m[8]!;
  const was = await topicRow(env, cy.id, at);
  // The thread or the text was taken away meanwhile, or this message has been answered already.
  if (!was?.state || was.state === "failed") return null;
  const s = tafsirSettings(cy.settings.tafsir), sig = tafsirSig(s, step);
  const failed = (error: string, cost: number | null, more: Record<string, string | null> = {}) => put(env, cy.id, at, { state: "failed", error, ...(was.text ? {} : { sig, cost }), ...more });
  try {
    const w = await written(env, at, nameOf(await threadTopics(env, cy, true), at), s, step, fresh, (state) => put(env, cy.id, at, { state }));
    if (w.t) {
      await put(env, cy.id, at, { step: w.t.step, text: w.t.text, sources: JSON.stringify(w.t.sources), passed: JSON.stringify(w.passed), sig, cost: w.cost, state: null, error: null });
      // The owner's words it was asked to replace go; those typed while it was being written stay.
      const own = (await topicRow(env, cy.id, at))?.own ?? null;
      if (own !== null && await markOf(own) === m[7]) await env.DB.prepare(`UPDATE factory_tafsir SET own = NULL WHERE ${AT} AND own = ?`).bind(...keyOf(cy.id, at), own).run();
    } else {
      // One step asked for and not found: why goes to the reasons of the text that stays.
      const passed = step ? [...was.passed.filter((x) => x.step !== step), ...w.passed.filter((x) => x.step === step)] : w.passed;
      await failed(step ? `${TAFSIR_STEPS[step].title}: ${passed.at(-1)?.why ?? "к этим аятам ничего нет"}` : "В выбранных книгах к этой теме ничего не нашлось.", w.cost, { passed: JSON.stringify(passed) });
    }
  } catch (e) {
    if (busy(e) && tries < BUSY_TRIES) { await put(env, cy.id, at, { state: "reading" }); await send(env, cy.id, { at, step, fresh, own: m[7]!, tries: tries + 1 }); return null; }
    console.error("factory tafsir", topicKey(at), say(e));
    await failed(noAnswer(e), e instanceof NotWritten ? e.cost : null);
  }
  await syncReels(env, cy.id, at);
  return cy.id;
}
/** What the owner reads when there is no text. */
function noAnswer(e: unknown): string {
  const text = String((e as Error)?.message ?? e);
  if (/credit balance/i.test(text)) return "На балансе Anthropic закончились деньги.";
  if (busy(e)) return "ИИ сейчас занят, попробуйте чуть позже.";
  if (/^40[13]\b|invalid x-api-key/i.test(text)) return "Ключ ИИ не подошёл.";
  return /[а-яё]{3}/i.test(text) ? `${text[0]!.toUpperCase()}${text.slice(1)}` : "ИИ не ответил, попробуйте ещё раз.";
}

/** The page of sources of the topic's reels that are not out yet holds what stands under them now. */
async function syncReels(env: Env, cycleId: string, at: TopicPlace): Promise<void> {
  const place = (part: string) => `json_extract(j.text_spec, '$.quran.ranges[0].${part}')`;
  const { results } = await env.DB.prepare(
    `SELECT j.id, j.text_spec, j.created_at, ${JOB_POST} FROM jobs j
      WHERE j.id IN (SELECT job_id FROM publish_queue WHERE lane = ?1 AND status = 'queued' UNION SELECT job_id FROM publications WHERE trial = ?1)
        AND ${place("surah")} = ?2 AND ${place("from")} = ?3 AND ${place("to")} = ?4
        AND NOT EXISTS (SELECT 1 FROM publications p WHERE p.job_id = j.id AND p.status = 'done')`,
  ).bind(cycleId, at.surah, at.from, at.to).all<ReelJob & { id: string; created_at: number }>();
  for (const job of results) await syncTopicDalil(env, job).catch((e) => console.error("factory tafsir: sources", job.id, say(e)));
}

// ---------- for a reel that is being built ----------

/**
 * What stands under the reel of this topic: it is known before the build, because the code in the frame leads to the page
 * of its sources. «wait»: the thread writes with the AI and this text is not ready yet, the reel is built after it. A text
 * that could not be written holds nothing up: the reel is built without it and says so where the owner checks it.
 */
export async function tafsirForReel(env: Env, cy: Pick<Cycle, "id" | "settings">, at: TopicPlace): Promise<ShownTafsir | null | "wait"> {
  const s = tafsirSettings(cy.settings.tafsir);
  if (!s.on) return null;
  const row = await topicRow(env, cy.id, at), shown = topicTafsir(at, s, row), ready = readyTafsir(at);
  // The owner's word, a text written for this thread, or our own one in the way the owner wants.
  if (row?.own !== null && row?.own !== undefined || row?.text || (ready && readyExact(ready, s))) return shown;
  if (!s.ai || !env.ANTHROPIC_API_KEY || (row?.state === "failed" && row.sig === tafsirSig(s))) return shown;
  if (!atWork(row)) await askTafsir(env, cy.id, at);
  return "wait";
}

// ---------- the block in the settings ----------

/** The topics of the thread: all of them, or those still ahead. */
async function threadTopics(env: Env, cy: Pick<Cycle, "settings" | "cursor">, all: boolean) {
  const [edits, names] = await Promise.all([subtopicEdits(env), themeNames(env)]);
  return topicsAhead(all || cy.settings.trial ? cy.settings.start : cy.cursor, cy.settings.end, Infinity, edits, names).first;
}
const placeOf = (t: TopicPlace) => `${SURAH_NAMES[t.surah - 1] ?? ""} ${unitLabel(t).split(":")[1]}`;
/** The topic of the thread an address «78:1» names (any of its ayahs), or null. */
export async function topicOfThread(env: Env, cy: Pick<Cycle, "settings" | "cursor">, at: unknown): Promise<(TopicPlace & { name: string }) | null> {
  const m = /^(\d{1,3}):(\d{1,3})$/.exec(String(at ?? ""));
  return m ? (await threadTopics(env, cy, true)).find((t) => t.surah === +m[1]! && t.from <= +m[2]! && +m[2]! <= t.to) ?? null : null;
}

/** `line`: the book and its century, as in the books of the other threads. */
export interface BookLine { id: TopicBookId; title: string; line: string; on: boolean }
export interface TafsirView {
  on: boolean; ai: boolean; style: TafsirStyle; wish: string;
  steps: { id: TafsirStep; title: string; about: string; on: boolean }[];
  books: BookLine[];
  /** Books that can be added. */
  more: BookLine[];
  styles: { id: TafsirStyle; title: string }[];
  /** Whether the AI can be asked, what a text costs in dollars (`known`: by the texts written already) and how many topics ahead have none. */
  writer: { ready: boolean; price: number; known: boolean; left: number };
  topic: {
    at: string; name: string; place: string; prev: string | null; next: string | null;
    /** Whose words these are; null: there is no text. */
    who: ShownTafsir["from"] | null; step: TafsirStep | null; text: string;
    /** The step our own text answers: a press on it costs nothing. */
    ready: TafsirStep | null;
    /** «Вернуть исходный»: there is a text behind this one. */
    undo: boolean;
    /** `mushaf`: an ayah, drawn in the mushaf's font (52:37 has a sign it cannot draw). */
    sources: { title: string; book: string; k: string; ru: string; ar: string; mushaf?: true }[];
    /** Why the steps above did not do. */
    passed: PassedStep[];
    state: State | null; error: string | null;
    /** The settings have changed since the text was written. */
    stale: boolean;
  };
}
const bookLine = (id: TopicBookId, on: boolean): BookLine => ({ id, title: QUOTE_BOOKS[id].title, line: tafsirBookLine(id) || QUOTE_BOOKS[id].book, on });

export async function tafsirView(env: Env, cy: Cycle, at: TopicPlace): Promise<TafsirView> {
  const s = tafsirSettings(cy.settings.tafsir), all = await threadTopics(env, cy, true), i = Math.max(0, all.findIndex((t) => t.surah === at.surah && t.from === at.from)), t = all[i] ?? { ...at, name: "" };
  const [row, kept, price] = await Promise.all([
    topicRow(env, cy.id, t),
    env.DB.prepare(`SELECT surah, ayah_from FROM factory_tafsir WHERE cycle_id = ? AND (text IS NOT NULL OR own IS NOT NULL)`).bind(cy.id).all<{ surah: number; ayah_from: number }>(),
    env.DB.prepare(`SELECT AVG(cost) AS usd FROM factory_tafsir WHERE cost > 0`).first<{ usd: number | null }>(),
  ]);
  const have = new Set(kept.results.map((r) => `${r.surah}:${r.ayah_from}`)), ahead = await threadTopics(env, cy, false), ready = readyTafsir(t);
  const shown = topicTafsir(t, s, row), key = (x?: TopicPlace) => (x ? `${x.surah}:${x.from}` : null), fits = Boolean(ready && readyFits(ready, s));
  const byRow = Boolean(row?.text);
  return {
    on: s.on, ai: s.ai, style: s.style, wish: s.wish,
    steps: s.steps.map((id) => ({ id, title: TAFSIR_STEPS[id].title, about: TAFSIR_STEPS[id].about, on: !s.stepsOff.includes(id) })),
    books: s.books.map((id) => bookLine(id, !s.booksOff.includes(id))), more: TOPIC_BOOKS_MORE.filter((id) => !s.books.includes(id)).map((id) => bookLine(id, false)),
    styles: (Object.keys(TAFSIR_STYLES) as TafsirStyle[]).map((id) => ({ id, title: TAFSIR_STYLES[id].title })),
    writer: {
      ready: Boolean(env.ANTHROPIC_API_KEY), price: price?.usd ?? TOPIC_COST_GUESS, known: Boolean(price?.usd),
      left: ahead.filter((x) => { const r = readyTafsir(x); return !have.has(key(x)!) && !(r && readyExact(r, s)); }).length,
    },
    topic: {
      at: key(t)!, name: t.name, place: placeOf(t), prev: key(all[i - 1]), next: key(all[i + 1]),
      who: shown?.from ?? null, step: shown?.step ?? null, text: shown?.text ?? "", ready: ready && readyExact(ready, s) ? ready.step : null, undo: (row?.own !== null && row?.own !== undefined) || (byRow && fits),
      sources: topicDalil(shown?.sources ?? []).map((x) => {
        const p = proofInfo(x.book), s = { title: x.title, book: p ? x.tag : x.bookName, k: x.k, ru: x.ru };
        return p?.kind === "quran" && !x.ar.includes("\u06E3") ? { ...s, ar: mushafLine(x.ar), mushaf: true as const } : { ...s, ar: x.ar };
      }),
      // For our own texts the steps above were looked through by hand, without a note on each.
      passed: byRow ? row!.passed : ready && fits ? TAFSIR_STEP_IDS.slice(0, TAFSIR_STEP_IDS.indexOf(ready.step)).map((step) => ({ step, why: "" })) : row?.passed ?? [],
      state: row?.state === "failed" || atWork(row) ? row!.state : null, error: row?.state === "failed" ? row.error : null,
      stale: byRow ? row!.sig !== tafsirSig(s) && row!.sig !== tafsirSig(s, row!.step) : Boolean(ready && fits && !readyExact(ready, s)),
    },
  };
}
/** One line about the topic whose reel is next, for the folded row of the settings. */
export async function tafsirBrief(env: Env, cy: Pick<Cycle, "id" | "settings">, at: TopicPlace | null): Promise<{ on: boolean; step: string | null; own: boolean; busy: boolean }> {
  const s = tafsirSettings(cy.settings.tafsir), row = at && await topicRow(env, cy.id, at), shown = at && topicTafsir(at, s, row);
  return { on: s.on, step: shown?.step ? TAFSIR_STEPS[shown.step].title : null, own: shown?.from === "own", busy: atWork(row) };
}

const FIELDS = ["on", "ai", "steps", "stepsOff", "books", "booksOff", "style", "wish"] as const;
/** Keeps what was changed in the block (`add`: one more book, in its place); null: it is not a setting of ours. Only this field: the others may be saved at the same moment. */
export async function saveTafsir(env: Env, cy: Cycle, d: Record<string, unknown>): Promise<Cycle | null> {
  const now = tafsirSettings(cy.settings.tafsir);
  if (d.add !== undefined && !isTopicBook(d.add)) return null;
  const r = TafsirSettingsSchema.safeParse({ ...now, ...(d.add === undefined ? {} : { books: withTopicBook(now.books, d.add) }), ...Object.fromEntries(FIELDS.flatMap((k) => (d[k] === undefined ? [] : [[k, d[k]]]))) });
  if (!r.success) return null;
  const next = tafsirSettings(r.data), tafsir = JSON.stringify(next) === JSON.stringify(tafsirSettings(null)) ? null : next;
  await env.DB.prepare(`UPDATE factory_cycles SET settings = json_set(settings, '$.tafsir', json(?)), updated_at = ? WHERE id = ?`).bind(JSON.stringify(tafsir), Date.now(), cy.id).run();
  return { ...cy, settings: { ...cy.settings, tafsir } };
}

const drop = (env: Env, cycleId: string, at: TopicPlace) => env.DB.prepare(`DELETE FROM factory_tafsir WHERE ${AT}`).bind(...keyOf(cycleId, at)).run();
/** The step of our own text was pressed: it stands there again and nothing is written. False: there is none told the way the owner wants. */
export async function takeReady(env: Env, cy: Cycle, at: TopicPlace, step: TafsirStep | null): Promise<boolean> {
  const ready = readyTafsir(at);
  if (!ready || ready.step !== step || !readyExact(ready, tafsirSettings(cy.settings.tafsir))) return false;
  if (!atWork(await topicRow(env, cy.id, at))) { await drop(env, cy.id, at); await syncReels(env, cy.id, at); }
  return true;
}

/** The owner's own text of a topic may be longer than ours: a platform with little room takes its first paragraphs. */
export const TAFSIR_OWN_MAX = 2000;
const cleanOwn = (t: string) => t.replace(/\r/g, "").replace(/[<>]/g, "").replace(/[^\S\n]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, TAFSIR_OWN_MAX);
/** The owner's words for a topic («» — no tafsir under its reel). Null: «вернуть исходный», one step back to the text behind. */
export async function saveOwnTafsir(env: Env, cy: Cycle, at: TopicPlace, text: string | null): Promise<void> {
  const row = await topicRow(env, cy.id, at), base = topicTafsir(at, tafsirSettings(cy.settings.tafsir), row && { ...row, own: null });
  if (text === null && (row?.own === null || row?.own === undefined)) {
    // The text the AI wrote gives way to our own one; asked for again by the same settings, it comes back for nothing.
    if (row?.text && !atWork(row) && readyTafsir(at)) await drop(env, cy.id, at);
  } else {
    const own = text === null ? null : cleanOwn(text);
    await put(env, cy.id, at, { own: own === null || own === (base?.text ?? "") ? null : own });
  }
  await syncReels(env, cy.id, at);
}
