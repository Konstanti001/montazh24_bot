import { CycleSettingsSchema, FACTORY_MAX_AYAHS, MAX_TAFSIR_CHARS, paragraphs, poolFromParts, questionTheme, reciteSec, sayOfMarks, sayOfRead, SURAH_AYAHS, type FactoryPart, type QuoteBookId } from "@montazher/shared";
import { lastReciter, libraryPlace, meaningMedia, placeNo, QuranError, searchLibrary, type Env, type LibraryCard } from "./bridge.ts";
import { addPost, createCycle, getCycle, listCycles, openLibraryPost, updateCycle, updatePost, type Cycle } from "./db.ts";
import { postAyahs } from "./ayahs.ts";
import { keepInNotebook } from "./engine.ts";
import { lookOnly } from "./frames.ts";
import { poolKey } from "./pool.ts";

/**
 * «В ролик» (Mi 2026-12-22): «выбрал тот кусок, который мне нужен… должен открываться наш телефончик, уже готовый рилс
 * на предпросмотре». A place of «Библиотека тафсиров» becomes a post ready to be looked at: its ayahs for the reciter and
 * its text for the narrator, word for word; no AI is asked. All such posts live in one thread, «Из библиотеки».
 */
export const LIBRARY_THREAD = "Из библиотеки";
/** Neighbours of the place that lie in the post's «Набор» beside it. */
const NEAR = 40;

const plain = (ru: string) => ru.replace(/\*\*/g, "");
const textOf = (p: LibraryCard) => (p.read ? plain(p.ru).split("\n\n") : paragraphs(p.ru)).map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n\n");
/** A place as a piece of the notebook. `k`: the ayah of the reel it belongs to. */
const partOf = (p: LibraryCard, at: { surah: number; from: number; to: number }): FactoryPart => ({
  pid: `lib-${p.id}`, k: `${at.surah}:${Math.min(at.to, Math.max(at.from, p.ayah))}`, book: p.book as QuoteBookId, text: textOf(p), ...(p.ar ? { ar: p.ar } : {}), ...(p.translated ? { translated: true } : {}),
  say: p.read ? sayOfRead({ ...(p.by ? { by: p.by } : {}), ...(p.ar ? { ar: p.ar } : {}), ru: p.ru }, p.title) : sayOfMarks({ ...p, hadith: p.themes[0] === "hadith" }),
});

/** The thread of the library: the owner's one, or a new one dressed like the last thread that has a look. */
async function threadOf(env: Env, userId: number): Promise<Cycle> {
  const all = await listCycles(env, userId), mine = all.find((c) => c.settings.pick);
  // The look of another thread is taken whole, but its own frames and whether the footnote is shown are its own matter.
  const { srcOn: _, ...look } = lookOnly(all.find((c) => c.template)?.template ?? {});
  if (mine?.template) return mine;
  // The reciter is the one the owner picked last, not the one of the other thread (Mi 2026-12-23).
  const reciter = Object.keys(look).length ? await lastReciter(env, userId) : null;
  if (reciter) look.reciter = reciter;
  const cy = mine ?? await createCycle(env, userId, LIBRARY_THREAD);
  await updateCycle(env, cy.id, {
    ...(mine ? {} : { settings: CycleSettingsSchema.parse({ pick: true, once: { question: LIBRARY_THREAD, talk: 0 }, start: { surah: 1, ayah: 1 }, step: "ayahs", stepN: 1, ahead: 1 }), status: "active" as const }),
    ...(Object.keys(look).length ? { template: look } : {}),
  });
  return (await getCycle(env, cy.id, null))!;
}

/** The place `id` as a post; the same place with the same ayahs that is still being worked on is opened, not made again. */
export async function postFromLibrary(env: Env, userId: number, id: string, ayahs?: { from: number; to: number }, later: (p: Promise<unknown>) => void = () => {}): Promise<{ cycle: Cycle; postId: string; again: boolean }> {
  const place = await libraryPlace(env, id);
  if (!place) throw new QuranError("not_found", 404);
  const at = { surah: place.surah, from: ayahs?.from ?? place.ayah, to: ayahs?.to ?? place.to };
  const max = SURAH_AYAHS[at.surah - 1] ?? 0;
  if (at.from < 1 || at.to < at.from || at.to > max) throw new QuranError("bad_ayahs", 400);
  if (at.to - at.from + 1 > FACTORY_MAX_AYAHS) throw new QuranError("too_many_ayahs", 400);
  const part = partOf(place, at);
  if (!part.text) throw new QuranError("not_found", 404);
  if (part.text.length > MAX_TAFSIR_CHARS) throw new QuranError("tafsir_too_long", 400);
  const cycle = await threadOf(env, userId);
  const open = await openLibraryPost(env, cycle.id, id, at);
  if (open) return { cycle, postId: open, again: true };

  const list = await postAyahs(env, at);
  const near = await searchLibrary(env, { q: `${at.surah}:${at.from}-${at.to}`, limit: NEAR }).then((r) => r.cards.filter((x) => x.id !== id).map((x) => partOf(x, at))).catch(() => []);
  const postId = await addPost(env, cycle, at, {
    text: part.text, parts: [part], lib: id, pool: true, stale: false, theme: questionTheme(plain(place.stamp ?? "") || part.text.slice(0, 200), at.from, at.to),
    poster: { ar: list[0]?.ar ?? "", tr: list[0]?.tr ?? "" }, recite: Math.round(list.reduce((n, a) => n + reciteSec(a.ar), 0)),
  });
  await env.BUCKET.put(poolKey(postId), JSON.stringify(poolFromParts([part, ...near])), { httpMetadata: { contentType: "application/json" } });
  await updatePost(env, postId, { state: "review" });
  await placeNo(env, id);
  later(keepInNotebook(env, postId, userId, [part]).catch((e) => console.error("library notebook", e)));
  // The frames by the meaning of the ayahs are looked for while the page opens.
  later(meaningMedia(env, { ayahs: list.map((a) => ({ key: `${at.surah}:${a.n}`, ar: a.ar, tr: a.tr })), read: "both", speed: 1, source: "both", noPeople: true, fallback: "" }, true).catch((e) => console.error("library shots", e)));
  return { cycle, postId, again: false };
}
