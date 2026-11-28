import type { Brandbook } from "./brandbook.ts";
import type { EmojiPick } from "./emoji.ts";

export type JobStatus = "queued" | "starting" | "transcribing" | "rendering" | "uploading" | "done" | "error";

export interface Word {
  w: string;
  start: number; // seconds
  end: number; // seconds
}

/** What the Worker sends to the media container for one render. */
export interface RenderRequest {
  jobId: string;
  sourceUrl: string; // presigned GET
  outputUploadUrl: string; // presigned PUT
  musicUrl?: string; // presigned GET, when a track is chosen
  logoUrl?: string; // presigned GET, when logo is enabled
  /** Transcript from an earlier render of the same source; skips speech recognition. */
  words?: Word[];
  /** Emoji already picked for this source (from an earlier render). */
  emoji?: EmojiPick[];
  language?: string; // e.g. "ru"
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
  words?: Word[];
}
