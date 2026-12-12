import type { Env } from "../env.ts";
import { keys } from "./r2.ts";

/**
 * Проект-черновик раздела (решение владельца 2026-12-11). Как только человек открыл раздел, у него есть один
 * невидимый проект этого раздела, куда сохраняется всё, что он выбрал и прослушал. Переходы между разделами
 * новых проектов не плодят: черновик у раздела один. При первой сборке проект получает номер (001, 002…)
 * и становится обычным проектом в «Мои проекты»; следующий заход в раздел начинает новый черновик.
 */

export type ProjectKind = "quran" | "video" | "text";

/** Номер проекта пишется с буквой раздела: Коран 001, монтаж видео М001, текст Т001. */
const NO_PREFIX: Record<string, string> = { quran: "", video: "М", text: "Т" };

/** What is kept in a project besides its versions: the page's choice and the traces of work. */
export interface ProjectState {
  /** The page's choice, as the page's own prefs schema reads it. */
  prefs?: unknown;
  /** Reciters the user listened to in this project (ids), the most recent last. */
  heard?: string[];
  /** Voices tried for the narrator in this project («провайдер:голос|манера|скорость»), the most recent last. */
  voices?: string[];
  /** The background frames picked in this project, in the order of the reel (see `parsePicked`). */
  picked?: PickedFrame[];
}

/** A picked frame: a stock file (its link and preview) or a photo of the user (also one kept for the project). */
export type PickedFrame = { photo: string; type: "image" | "video" } | { url: string; type: "image" | "video"; thumb?: string; dur?: number };

const https = (v: unknown): v is string => typeof v === "string" && v.length <= 600 && /^https:\/\/[^\s]+$/.test(v);

/** Frames from the page or from storage: only known shapes, at most 40. */
export function parsePicked(v: unknown): PickedFrame[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: PickedFrame[] = [];
  for (const x of v.slice(0, 40)) {
    if (!x || typeof x !== "object") continue;
    const type = x.type === "video" ? "video" : x.type === "image" ? "image" : null;
    if (!type) continue;
    if (typeof x.photo === "string" && /^[0-9a-f-]{36}$/.test(x.photo)) out.push({ photo: x.photo, type });
    else if (https(x.url)) {
      const dur = Number(x.dur);
      out.push({ url: x.url, type, ...(https(x.thumb) ? { thumb: x.thumb } : {}), ...(dur > 0 && dur < 3600 ? { dur } : {}) });
    }
  }
  return out;
}

export interface ProjectRef { id: string; num: number | null; title: string | null; state: ProjectState; built: boolean }

const MAX_TRACES = 80;

function parseState(s: string | null): ProjectState {
  try {
    const x = s ? JSON.parse(s) : null;
    if (!x || typeof x !== "object" || Array.isArray(x)) return {};
    const list = (v: unknown) => (Array.isArray(v) ? v.filter((i): i is string => typeof i === "string" && i.length <= 160).slice(-MAX_TRACES) : undefined);
    return { prefs: x.prefs, heard: list(x.heard), voices: list(x.voices), picked: parsePicked(x.picked) };
  } catch { return {}; }
}

interface Row { id: string; num: number | null; title: string | null; state: string | null; built: number }
const SELECT = `SELECT p.id, p.num, p.title, p.state, EXISTS (SELECT 1 FROM jobs j WHERE j.project_id = p.id) AS built FROM projects p`;
const toRef = (r: Row): ProjectRef => ({ id: r.id, num: r.num, title: r.title, state: parseState(r.state), built: Boolean(r.built) });

/** One of the user's projects of this section, or null. */
export async function findProject(env: Env, userId: number, kind: ProjectKind, id: string): Promise<ProjectRef | null> {
  const r = await env.DB.prepare(`${SELECT} WHERE p.id = ? AND p.user_id = ? AND p.kind = ?`).bind(id, userId, kind).first<Row>();
  return r ? toRef(r) : null;
}

/** The section's draft: the newest project with no number and no version, or a new one. */
export async function draftProject(env: Env, userId: number, kind: ProjectKind, title: string): Promise<ProjectRef> {
  const r = await env.DB.prepare(
    `${SELECT} WHERE p.user_id = ? AND p.kind = ? AND p.num IS NULL AND NOT EXISTS (SELECT 1 FROM jobs j WHERE j.project_id = p.id)
      ORDER BY p.created_at DESC LIMIT 1`,
  ).bind(userId, kind).first<Row>();
  if (r) return toRef(r);
  const id = crypto.randomUUID();
  // The made video is small and already a working copy, so it is never replaced (source_compact).
  await env.DB.prepare(`INSERT INTO projects (id, user_id, source_key, title, kind, source_compact, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)`)
    .bind(id, userId, keys.source(userId, id), title, kind, Date.now()).run();
  return { id, num: null, title, state: {}, built: false };
}

/** Changes the saved state of a project (read, change, write). */
export async function updateState(env: Env, userId: number, kind: ProjectKind, id: string, change: (s: ProjectState) => ProjectState): Promise<ProjectState | null> {
  const p = await findProject(env, userId, kind, id);
  if (!p) return null;
  const next = change(p.state);
  await env.DB.prepare(`UPDATE projects SET state = ?, state_at = ? WHERE id = ?`).bind(JSON.stringify(next), Date.now(), id).run();
  return next;
}

/** Adds a trace (a reciter or a voice listened to); the same one is moved to the end, not repeated. */
export const addTrace = (list: string[] | undefined, item: string) => [...(list ?? []).filter((x) => x !== item), item].slice(-MAX_TRACES);

/** At the first build the project gets the next number of its section; later builds keep it. */
export async function numberProject(env: Env, userId: number, kind: string, id: string): Promise<number> {
  const p = await env.DB.prepare(`SELECT num FROM projects WHERE id = ? AND user_id = ?`).bind(id, userId).first<{ num: number | null }>();
  if (p?.num) return p.num;
  await env.DB.prepare(
    `UPDATE projects SET num = (SELECT COALESCE(MAX(q.num), 0) + 1 FROM projects q WHERE q.user_id = ? AND q.kind = ?) WHERE id = ? AND num IS NULL`,
  ).bind(userId, kind, id).run();
  const r = await env.DB.prepare(`SELECT num FROM projects WHERE id = ?`).bind(id).first<{ num: number }>();
  return r?.num ?? 1;
}

/** «001», «М001», «Т001» */
export const projectNo = (num: number | null, kind: string = "quran") => (num ? `${NO_PREFIX[kind] ?? ""}${String(num).padStart(3, "0")}` : null);
