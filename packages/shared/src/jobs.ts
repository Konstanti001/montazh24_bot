import type { Brandbook } from "./brandbook.ts";
import type { EmojiPick } from "./emoji.ts";
import type { MotionTimeline } from "./motion.ts";
import type { Phrase } from "./translate.ts";
import type { ReelQr } from "./dalil.ts";
import type { SourceRow } from "./source-look.ts";

export type JobStatus = "queued" | "starting" | "voicing" | "transcribing" | "rendering" | "uploading" | "done" | "error";

export interface Word {
  w: string;
  start: number; // seconds
  end: number; // seconds
  /** Quran with word highlight: this word starts a new on-screen part (the parts come from the ayah split, not from counting words). */
  brk?: boolean;
  /**
   * Quran, the translation read after the ayah while it is already under the ayah (Mi 2026-12-17): an empty word
   * that keeps the part before it on screen, the same card and the same shot, with no word highlighted.
   */
  hold?: boolean;
  /**
   * Quran, a part of a cut ayah shown again while the narrator reads the whole translation after the ayah (Mi
   * 2026-12-20): each part with its own piece of the translation, a group of its own, no word lit, the same shot.
   */
  again?: boolean;
}

/** A stock clip shown from `start` (seconds, source timeline). The url is a Pixabay or Pexels CDN mp4. */
export interface BrollClip {
  start: number;
  url: string;
}

/** What the Worker sends to the media container for one render. */
/**
 * A text over the reel with its own time: the small surah and ayah label, `big` = the reel's title (Quran «Заголовок»),
 * kind "reciter" = the reciter's name.
 */
/** A text over part of a reel: the surah label, the title (`big`), the reciter, the theme of the ayahs read now («Тема»). */
export interface ReelLabel { text: string; start: number; end: number; big?: boolean; kind?: "reciter" | "topic" | "source"; /** `source`: the footnote's rows (`text` is the same in one line). */ rows?: SourceRow[] }

export interface RenderRequest {
  jobId: string;
  sourceUrl: string; // presigned GET
  outputUploadUrl: string; // presigned PUT
  /** Presigned PUT for the source key: the container replaces a big upload with a smaller working copy, once per project. */
  sourceUploadUrl?: string;
  /** Voice-over cache for this source: GET (when it exists) and PUT, so lines already voiced are not paid for again. */
  dubCacheGetUrl?: string;
  dubCachePutUrl?: string;
  musicUrl?: string; // presigned GET, when a track is chosen
  logoUrl?: string; // presigned GET, when logo is enabled
  /** Transcript from an earlier render of the same source; skips speech recognition. */
  words?: Word[];
  /** Emoji already picked for this source (from an earlier render). */
  emoji?: EmojiPick[];
  /** Stock video inserts already chosen for this source. */
  broll?: BrollClip[];
  /** Motion graphics timeline already made (or edited) for this video; without it the container asks the Worker. */
  motion?: MotionTimeline;
  language?: string; // e.g. "ru"
  /** A ready second line (for example a Quran translation from the source): used as is, never asked of the model. */
  translation?: { to: string; phrases: Phrase[] };
  /** Long text (a whole ayah with its translation): shrink both lines and keep them inside the frame, never overlapping. */
  fitText?: boolean;
  /** Text over the whole reel at the top (Quran: «Аль-Бакара · 23»), each with its own time. */
  labels?: ReelLabel[];
  /**
   * «Паспорт ролика» (Mi 2026-12-19) and the QR code «Стекло» (2026-12-21): the link (the page of sources or the bot),
   * the call to action, the surah's facts, when it shows and where across the frame (`reelQr` in dalil.ts).
   */
  qr?: ReelQr;
  brandbook: Brandbook;
  callbackUrl: string;
  callbackToken: string;
}

/** What the container posts back to the Worker. */
export interface RenderCallback {
  jobId: string;
  status: JobStatus;
  error?: string;
  durationSec?: number;
  outputBytes?: number;
  /** Length of the uploaded video, for "before / after" in the app. */
  sourceDurationSec?: number;
  /** Size of the working copy that replaced the source (or of the source, when it was already small). */
  sourceCompactBytes?: number;
  words?: Word[];
  /** The render was cut off from outside (a deploy restarts the container), not broken by the job itself. */
  interrupted?: boolean;
  /** With «done» or «error»: how long each stage took, [name, ms], for the admin page «Сборки». */
  steps?: [string, number][];
  /** How much of the build is done, 0…1: such news changes nothing but the line of progress. */
  progress?: number;
}

/**
 * FFmpeg ends with code 255 when it is stopped by a signal: a deploy restarts the container and the running
 * render is cut off. Such an error says nothing about the job, so the job is worth one more try.
 */
export function isInterruptedError(message: string): boolean {
  return /\bfailed \(code 255\)/.test(message);
}

/** A job cut off by a restart is started again only once, so it can never loop. */
export const MAX_JOB_RESTARTS = 1;

export function shouldRestartJob(interrupted: boolean | undefined, restarts: number | null | undefined): boolean {
  return interrupted === true && (restarts ?? 0) < MAX_JOB_RESTARTS;
}
