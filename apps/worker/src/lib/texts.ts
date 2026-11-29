import { applyLineEdits, defaultTarget, editLines, guessLang, LANGS, type Lang, type Phrase, type Word } from "@montazher/shared";
import type { Env } from "../env.ts";
import { translateLines } from "./llm.ts";
import { keys } from "./r2.ts";

/** Most lines the editor accepts in one save (a long talk is still far below this). */
const MAX_LINES = 1500;
const MAX_LINE_CHARS = 1000;

export class TextsError extends Error {
  code: string;
  status: 400 | 404 | 409;
  constructor(code: string, status: 400 | 404 | 409) { super(code); this.code = code; this.status = status; }
}

/** One line of the editor: its time on the source video, the speech text and its translation (if made). */
export interface TextLine { start: number; end: number; text: string; tr: string | null }
export interface Texts { lang: string; to: Lang; translated: boolean; lines: TextLine[] }

async function project(env: Env, userId: number, projectId: string) {
  const p = await env.DB.prepare(`SELECT id FROM projects WHERE id = ? AND user_id = ?`).bind(projectId, userId).first<{ id: string }>();
  if (!p) throw new TextsError("not_found", 404);
}

async function loadWords(env: Env, userId: number, projectId: string): Promise<{ words: Word[]; lang: string }> {
  const obj = await env.BUCKET.get(keys.transcript(userId, projectId));
  if (!obj) throw new TextsError("no_transcript", 404);
  const words = (await obj.json()) as Word[];
  if (!Array.isArray(words) || !words.length) throw new TextsError("no_transcript", 404);
  return { words, lang: obj.customMetadata?.lang ?? "ru" };
}

async function loadPhrases(env: Env, userId: number, projectId: string, to: string): Promise<Phrase[] | null> {
  const obj = await env.BUCKET.get(keys.translation(userId, projectId, to));
  if (!obj) return null;
  const p = (await obj.json().catch(() => null)) as Phrase[] | null;
  return Array.isArray(p) ? p : null;
}

const putJson = (env: Env, key: string, v: unknown, meta?: Record<string, string>) =>
  env.BUCKET.put(key, JSON.stringify(v), { httpMetadata: { contentType: "application/json" }, ...(meta ? { customMetadata: meta } : {}) });

/** The translation language: asked for, else the one in the video's last settings, else the default pair. */
async function target(env: Env, userId: number, projectId: string, words: Word[], to?: string): Promise<Lang> {
  const known = (x?: string | null): x is Lang => Boolean(x) && (LANGS as readonly string[]).includes(x!);
  if (known(to)) return to;
  const row = await env.DB.prepare(
    `SELECT json_extract(brandbook, '$.speech.translateTo') AS t FROM jobs WHERE project_id = ? AND user_id = ? ORDER BY created_at DESC LIMIT 1`,
  ).bind(projectId, userId).first<{ t: string | null }>();
  return known(row?.t) ? row.t : defaultTarget(guessLang(words));
}

function view(words: Word[], lang: string, to: Lang, phrases: Phrase[] | null): Texts {
  const lines = editLines(words, phrases);
  const translated = Boolean(phrases && phrases.length === lines.length && phrases.every((p, k) => p.i0 === lines[k]![0]));
  return {
    lang, to, translated,
    lines: lines.map(([a, b], k) => ({
      start: words[a]!.start, end: words[b]!.end,
      text: words.slice(a, b + 1).map((w) => w.w).join(" "),
      tr: translated ? phrases![k]!.text : null,
    })),
  };
}

/** The saved transcript of a video, split into lines, with the translation next to each line. */
export async function getTexts(env: Env, userId: number, projectId: string, to?: string): Promise<Texts> {
  await project(env, userId, projectId);
  const { words, lang } = await loadWords(env, userId, projectId);
  const t = await target(env, userId, projectId, words, to);
  return view(words, lang, t, await loadPhrases(env, userId, projectId, t));
}

/**
 * Save corrected lines. Word timing is kept (see retimeLine). Saved translations are moved onto the new words,
 * so they stay in place until the user translates again; `tr` (when given) replaces the translation for `to`.
 */
export async function saveTexts(env: Env, userId: number, projectId: string, body: { to?: string; count?: number; texts?: unknown; tr?: unknown }): Promise<Texts> {
  await project(env, userId, projectId);
  const { words, lang } = await loadWords(env, userId, projectId);
  const to = await target(env, userId, projectId, words, body.to);
  const texts = strings(body.texts);
  const tr = body.tr == null ? null : strings(body.tr);
  if (!texts || texts.length > MAX_LINES || (body.tr != null && !tr)) throw new TextsError("bad_texts", 400);

  const lines = editLines(words, await loadPhrases(env, userId, projectId, to));
  // The editor must be showing the same lines as now (another save or a new render may have changed them).
  if (texts.length !== lines.length || body.count !== lines.length || (tr && tr.length !== lines.length)) throw new TextsError("stale", 409);
  const next = applyLineEdits(words, lines, texts);
  if (!next.words.length) throw new TextsError("empty", 400);

  const same = (a: [number, number][], b: [number, number][]) => a.length === b.length && a.every((x, k) => x[0] === b[k]![0] && x[1] === b[k]![1]);
  for (const l of LANGS) {
    const key = keys.translation(userId, projectId, l);
    const old = l === to && tr ? lines.map(([i0, i1], k) => ({ i0, i1, text: tr[k]! })) : await loadPhrases(env, userId, projectId, l);
    if (!old) continue;
    if (!same(editLines(words, old), lines)) { await env.BUCKET.delete(key); continue; } // made for other lines: translate again later
    const moved: Phrase[] = [];
    next.ranges.forEach((r, k) => { if (r) moved.push({ i0: r[0], i1: r[1], text: old[k]!.text }); });
    await putJson(env, key, moved);
  }
  await putJson(env, keys.transcript(userId, projectId), next.words, { lang });
  await env.DB.prepare(`UPDATE projects SET transcript_key = ? WHERE id = ?`).bind(keys.transcript(userId, projectId), projectId).run();
  return view(next.words, lang, to, await loadPhrases(env, userId, projectId, to));
}

/** Translate the (corrected) transcript again into `to`, one translated line per editor line. One model call. */
export async function retranslate(env: Env, userId: number, projectId: string, to?: string): Promise<Texts> {
  await project(env, userId, projectId);
  const { words, lang } = await loadWords(env, userId, projectId);
  const t = await target(env, userId, projectId, words, to);
  const lines = editLines(words, await loadPhrases(env, userId, projectId, t));
  const out = await translateLines(env, lines.map(([a, b]) => words.slice(a, b + 1).map((w) => w.w).join(" ")), t);
  const phrases = lines.map(([i0, i1], k) => ({ i0, i1, text: out[k]! }));
  await putJson(env, keys.translation(userId, projectId, t), phrases);
  return view(words, lang, t, phrases);
}

function strings(v: unknown): string[] | null {
  if (!Array.isArray(v) || !v.every((x) => typeof x === "string")) return null;
  return v.map((x: string) => x.replace(/[\u0000-\u001f]/g, " ").slice(0, MAX_LINE_CHARS));
}
