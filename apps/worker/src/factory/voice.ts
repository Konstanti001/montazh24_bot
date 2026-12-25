import {
  estimateSeconds, FACTORY_NAME_MAX, FACTORY_REEL_SEC, isTopicsThread, parseVoicePrefs, QURAN_TRANSLATIONS, spokenTafsir, SURAH_NAMES, TAFSIR_GAP_SEC, tafsirForVoice, tafsirSettings, topicTafsir, TOPIC_VOICE, TopicVoiceSchema, trCharsAbout, unitLabel, voiceUsd,
  type CycleSettings, type QuranTranslation, type ShownTafsir, type TopicPlace, type TopicVoice, type VoicePrefs,
} from "@montazher/shared";
import { fetchAyahs, loadVoicePrefs, recitationSec, voiceTafsir, voiceTranslation, type Env, type NotVoiced, type UserRow, type Voiced } from "./bridge.ts";
import { createCycle, getCycle, listCycles, updateCycle, type Cycle } from "./db.ts";
import { tafsirForReel, threadTafsir, topicRow } from "./tafsir.ts";

/**
 * «Перевод голосом» and «Тафсир голосом» of a «Коран по темам» thread (Mi 2026-12-25: «на основании его делаешь уже с
 * переводом. То есть добавляешь недостающие шаги… Коран с переводом, допустим, с озвучкой… Eleven Labs, голосом»). The
 * layers are a setting of the thread (`settings.voice`), the reel is still the one its look builds: here the narrator is
 * added to that request. Everything he reads is voiced before the build and kept, so listening on the page, the trial and
 * a reel built anew pay for the same words once.
 */
export const voiceOn = (cy: { settings: Pick<CycleSettings, "read" | "cut" | "once" | "pick" | "voice"> }): TopicVoice | null => (isTopicsThread(cy.settings) ? cy.settings.voice : null);
type Thread = Pick<Cycle, "id" | "userId" | "settings" | "template" | "cursor">;
type Render = Record<string, unknown>;

/** The thread's own narrator, else the voice of «Настройка голоса» as it is now. */
const narratorOf = async (env: Env, cy: Pick<Cycle, "userId" | "settings">): Promise<VoicePrefs> => cy.settings.voice?.who ?? parseVoicePrefs(await loadVoicePrefs(env, cy.userId));
const NO_VOICE = "Не выбран голос диктора: откройте «Голос» в настройках треда.";

/** The translation of the look; a look that shows none is read in Kuliev's, and its text stands in the frame only while it is read. */
const translationOf = (render: Render): QuranTranslation => (typeof render.translation === "string" && render.translation in QURAN_TRANSLATIONS && render.translation !== "none" ? render.translation as QuranTranslation : "ru.kuliev");
/** One of the two free recordings reads, not the narrator. */
const recorded = (v: TopicVoice, tr: QuranTranslation): boolean => v.by !== "tts" && tr === "ru.kuliev";
/** The slug the page of the tafsir gives to a text that is not a book of its own; whose it is, the sources say. */
const OWN_TEXT = "tafsir-as-saadi-russian";
/** A reel stays a little under three minutes: Shorts take no more, and the reciter is measured, the narrator is not. */
const REEL_SEC = FACTORY_REEL_SEC - 5;

interface Reading {
  ranges: { surah: number; from: number; to: number }[]; translation: QuranTranslation; basmala: boolean; narrator: VoicePrefs;
  tr: string;
  /** As much of the tafsir as the reel has room for, and whether that is all of it. */
  tafsir: string; whole: boolean;
  /** Seconds of the reciter, of the translation and of the tafsir. */
  sec: { ayahs: number; tr: number; tafsir: number };
}
/** What there is to read over this topic. `shown`: the tafsir under its reel; the reel leaves it what the reciter and the translation do not take. */
async function readingOf(env: Env, cy: Thread, v: TopicVoice, at: TopicPlace, render: Render, shown: ShownTafsir | null): Promise<Reading> {
  const ranges = [{ surah: at.surah, from: at.from, to: at.to }], translation = translationOf(render), basmala = render.basmala === true;
  const [narrator, ayahs] = await Promise.all([narratorOf(env, cy), fetchAyahs(ranges, translation, basmala, fetch, env.BUCKET)]);
  const list = ayahs.map((a) => a.tr.trim()).filter(Boolean), read = (t: string) => estimateSeconds(t, narrator.speed, narrator.pauseSec);
  const recite = await recitationSec(env, render.reciter, ayahs), tr = list.reduce((n, t) => n + read(t), 0);
  const said = shown ? spokenTafsir(shown.text) : "", tafsir = said && tafsirForVoice(said, REEL_SEC - recite - (v.tr ? tr : 0) - TAFSIR_GAP_SEC, narrator);
  return { ranges, translation, basmala, narrator, tr: list.join(" "), tafsir, whole: tafsir === said, sec: { ayahs: recite, tr, tafsir: tafsir ? read(tafsir) + TAFSIR_GAP_SEC : 0 } };
}
const voiceBody = (r: Reading) => ({ ranges: r.ranges, translation: r.translation, basmala: r.basmala, voice: r.narrator });
const tafsirBody = (r: Reading) => ({ slug: OWN_TEXT, text: r.tafsir, voice: r.narrator, ranges: r.ranges });
/** A part of an ayah is cut by the reciter's pauses, which only the container hears: those pieces it voices itself. */
const ahead = (v: TopicVoice, r: Reading): boolean => v.tr && v.when !== "part" && !recorded(v, r.translation);

/**
 * The narrator's part of the build request of a reel, everything in it voiced already; null: the thread has no spoken
 * layers. `no`: why he could not read it (the credits are over, no voice is chosen): the reel waits, nothing is built without him.
 */
export async function voiceForReel(env: Env, cy: Thread, user: UserRow, at: TopicPlace, render: Render, shown: ShownTafsir | null): Promise<{ body: Render } | { no: string } | null> {
  const v = voiceOn(cy);
  if (!v) return null;
  const r = await readingOf(env, cy, v, at, render, v.tafsir ? shown : null);
  if (!r.narrator.voice && (r.tafsir || (v.tr && !recorded(v, r.translation)))) return { no: NO_VOICE };
  for (const x of [ahead(v, r) ? await voiceTranslation(env, cy.userId, voiceBody(r)) : null, r.tafsir ? await voiceTafsir(env, user, tafsirBody(r)) : null]) {
    if (x && "no" in x) return { no: x.no.error === "voice_not_ready" ? NO_VOICE : x.no.detail ?? "Диктор не ответил." };
  }
  return { body: {
    read: v.tr ? "both" : "ar", trWhen: v.when, trVoice: recorded(v, r.translation) ? v.by : "tts", narrator: r.narrator,
    ...(v.tr && render.translation !== r.translation ? { translation: r.translation, subtitles: { ...(render.subtitles as Render | undefined), trOn: false } } : {}),
    ...(r.tafsir ? { tafsir: { slug: OWN_TEXT, text: r.tafsir, voice: "tts", narrator: r.narrator, showText: true, caption: true, sources: shown!.sources.map((s) => ({ k: s.k, book: s.book, text: s.ru, ar: s.ar })) } } : {}),
  } };
}
/** What a reel was built with, for `lookSig`: only what is heard in it. */
export function voiceSig(cy: Pick<Cycle, "settings">): unknown {
  const v = voiceOn(cy);
  return v && { tr: v.tr && v.by, when: v.tr && v.when, tafsir: v.tafsir, who: (v.tr && v.by === "tts") || v.tafsir ? v.who : null };
}

const flat = (t: string) => t.replace(/\s+/g, " ").trim();
/** Is the tafsir a reel was read with still the one of its topic? */
export async function saidStill(env: Env, cy: Pick<Cycle, "id" | "settings">, at: TopicPlace, said: string): Promise<boolean> {
  const t = topicTafsir(at, tafsirSettings(cy.settings.tafsir), await topicRow(env, cy.id, at));
  return Boolean(t) && flat(spokenTafsir(t!.text)).startsWith(flat(said));
}

// ---------- a reel that waits for the narrator ----------

/** The thread tries again after this: the credits may be bought or come with the new month, nobody has to press anything. */
const AGAIN_MS = 3600_000;
/** One reel of the thread is waiting for the narrator: the others would stop at the same place. */
export async function voiceWaits(env: Env, cy: Pick<Cycle, "id" | "settings">): Promise<boolean> {
  return Boolean(voiceOn(cy)) && Boolean(await env.DB.prepare(`SELECT 1 AS x FROM factory_posts WHERE cycle_id = ? AND state = 'review' AND json_extract(content, '$.voiceFail') > ? LIMIT 1`).bind(cy.id, Date.now() - AGAIN_MS).first());
}

// ---------- the block in the settings ----------

export interface VoicePart { chars: number; /** Dollars; null: the price of another service is not known. */ usd: number | null; /** Voiced already: it is listened to and built for nothing. */ kept: boolean }
export interface VoiceView {
  tr: boolean; when: TopicVoice["when"]; by: TopicVoice["by"]; tafsir: boolean;
  /** The narrator, and whether he is of this thread alone. */
  narrator: VoicePrefs; own: boolean;
  /** «Запись Кулиева» can read: the look has this translation. */
  records: boolean;
  /** «Тафсир» in the description is off: there is no text to read. */
  silent: boolean;
  topic: { at: string; name: string; place: string };
  /** The next reel. `text`: what the narrator says of the tafsir; `whole`: all of it; null: this topic has none. */
  reel: { sec: number; tr: VoicePart | null; tafsir: (VoicePart & { text: string; whole: boolean }) | null };
  /** All the reels ahead: how many, how many of them have a tafsir, and about how much the narrator takes for them. */
  thread: { topics: number; texts: number; usd: { tr: number | null; tafsir: number | null } };
}
/** The topic the block is about: both layers of it, also the one that is off (the page says what it would cost). */
async function reading(env: Env, cy: Thread, at: TopicPlace) {
  const v = voiceOn(cy)!, shown = await tafsirForReel(env, cy, at), render = (cy.template?.render as Render | undefined) ?? { reciter: cy.settings.reciter };
  const r = await readingOf(env, cy, v, at, render, shown === "wait" ? null : shown);
  return { v, r, free: recorded(v, r.translation) };
}
export async function voiceView(env: Env, cy: Thread, user: UserRow, at: TopicPlace & { name: string }): Promise<VoiceView> {
  const { v, r, free } = await reading(env, cy, at), heard = Boolean(r.narrator.voice);
  const [topics, trKept, tafsirKept] = await Promise.all([
    threadTafsir(env, cy),
    heard && r.tr && !free ? voiceTranslation(env, cy.userId, voiceBody(r), true).then((x) => !("no" in x)) : free,
    heard && r.tafsir ? voiceTafsir(env, user, { ...tafsirBody(r), kept: true }).then((x) => !("no" in x)) : false,
  ]);
  const said = topics.flatMap((t) => (t.text ? [spokenTafsir(t.text).length] : []));
  return {
    tr: v.tr, when: v.when, by: free ? v.by : "tts", tafsir: v.tafsir, narrator: r.narrator, own: v.who !== null, records: r.translation === "ru.kuliev", silent: !tafsirSettings(cy.settings.tafsir).on,
    topic: { at: `${at.surah}:${at.from}`, name: at.name, place: `${SURAH_NAMES[at.surah - 1] ?? ""} ${unitLabel(at).split(":")[1]}` },
    reel: {
      sec: Math.round(r.sec.ayahs + (v.tr ? r.sec.tr : 0) + (v.tafsir ? r.sec.tafsir : 0)),
      tr: r.tr ? { chars: r.tr.length, usd: free ? 0 : voiceUsd(r.tr.length, r.narrator), kept: trKept } : null,
      tafsir: r.tafsir ? { chars: r.tafsir.length, usd: voiceUsd(r.tafsir.length, r.narrator), kept: tafsirKept, text: r.tafsir, whole: r.whole } : null,
    },
    thread: { topics: topics.length, texts: said.length, usd: { tr: free ? 0 : voiceUsd(trCharsAbout(topics), r.narrator), tafsir: voiceUsd(said.reduce((a, b) => a + b, 0), r.narrator) } },
  };
}
/** «Послушать»: the narrator reads the topic; what he has read once is played for nothing. A recording of Kuliev the page plays itself. */
export async function listenVoice(env: Env, cy: Thread, user: UserRow, at: TopicPlace, what: "tr" | "tafsir"): Promise<Voiced | NotVoiced> {
  const { r } = await reading(env, cy, at);
  return what === "tafsir" ? voiceTafsir(env, user, tafsirBody(r)) : voiceTranslation(env, cy.userId, voiceBody(r));
}
/**
 * Keeps what was changed (only this field: the others may be saved at the same moment). Null: not a setting of ours, or the
 * thread has no spoken layers. A reel that waited for the narrator may be tried at once.
 */
export async function saveVoice(env: Env, cy: Pick<Cycle, "id" | "settings">, d: Record<string, unknown>): Promise<Cycle | null> {
  const now = voiceOn(cy), keys = Object.keys(TopicVoiceSchema.shape) as (keyof TopicVoice)[];
  const r = now && TopicVoiceSchema.safeParse({ ...now, ...Object.fromEntries(keys.flatMap((k) => (d[k] === undefined ? [] : [[k, d[k]]]))) });
  if (!r?.success || (r.data.who && !r.data.who.voice)) return null;
  await env.DB.prepare(`UPDATE factory_cycles SET settings = json_set(settings, '$.voice', json(?)), updated_at = ? WHERE id = ?`).bind(JSON.stringify(r.data), Date.now(), cy.id).run();
  await env.DB.prepare(`UPDATE factory_posts SET content = json_remove(content, '$.voiceFail'), error = NULL WHERE cycle_id = ? AND state = 'review' AND json_extract(content, '$.voiceFail') IS NOT NULL`).bind(cy.id).run();
  return getCycle(env, cy.id, null);
}
/** The look's page has the same switches («Читать перевод», «Когда звучит», «Чей голос»): approved there, they are the thread's. */
export const voiceOfLook = (render: Render): Partial<TopicVoice> => ({
  ...(render.read === "ar" || render.read === "both" ? { tr: render.read === "both" } : {}),
  ...(render.read === "both" && TopicVoiceSchema.shape.when.safeParse(render.trWhen).success ? { when: render.trWhen as TopicVoice["when"] } : {}),
  ...(render.read === "both" && TopicVoiceSchema.shape.by.safeParse(render.trVoice).success ? { by: render.trVoice as TopicVoice["by"] } : {}),
});

// ---------- the thread's copy ----------

/**
 * «Его копируешь… и на основании его делаешь уже с переводом» (Mi 2026-12-25): a new thread with the same look, reciter, frames,
 * schedule, texts and tafsirs, and the translation read aloud. It is not started: first its own trial reel, then the owner
 * launches it. The thread it was made of stays as it is. A copy of such a thread keeps its layers.
 */
export async function copyThread(env: Env, cy: Cycle): Promise<Cycle> {
  const names = new Set((await listCycles(env, cy.userId)).map((x) => x.name)), base = cy.settings.voice ? cy.name : COPY_NAME;
  let name = base;
  for (let i = 2; names.has(name); i++) name = `${base.slice(0, FACTORY_NAME_MAX - 3)} ${i}`;
  const copy = await createCycle(env, cy.userId, name);
  await updateCycle(env, copy.id, {
    about: cy.about, settings: { ...cy.settings, auto: true, check: true, trial: true, voice: cy.settings.voice ?? TOPIC_VOICE }, cursor: cy.settings.start, ...(cy.template ? { template: cy.template } : {}),
  });
  // The owner's words and the comments he picked for the topics; what the AI is writing right now stays with its thread.
  await env.DB.prepare(
    `INSERT INTO factory_tafsir (cycle_id, surah, ayah_from, ayah_to, step, text, sources, passed, own, sig, cost, updated_at)
     SELECT ?, surah, ayah_from, ayah_to, step, text, sources, passed, own, sig, cost, ? FROM factory_tafsir WHERE cycle_id = ? AND (text IS NOT NULL OR own IS NOT NULL)`,
  ).bind(copy.id, Date.now(), cy.id).run();
  return (await getCycle(env, copy.id, null))!;
}
const COPY_NAME = "Коран с переводом";
