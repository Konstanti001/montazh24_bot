import { AwsClient } from "aws4fetch";
import type { Env } from "../env.ts";

/** Presigned S3-API URL for R2, so browsers and the container move files directly. */
export async function presign(env: Env, key: string, method: "GET" | "PUT", expiresSec = 3600, opts: { download?: string; query?: Record<string, string> } = {}): Promise<string> {
  const client = new AwsClient({
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    service: "s3",
    region: "auto",
  });
  const url = new URL(`https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${env.R2_BUCKET_NAME}/${key.split("/").map(encodeURIComponent).join("/")}`);
  url.searchParams.set("X-Amz-Expires", String(expiresSec));
  // A part of a multipart upload («Свои чтецы»): partNumber and uploadId are signed with the rest.
  for (const [k, v] of Object.entries(opts.query ?? {})) url.searchParams.set(k, v);
  // A link for saving: the phone gets "attachment" with a readable name instead of opening a player.
  if (opts.download) url.searchParams.set("response-content-disposition", attachment(opts.download));
  const signed = await client.sign(new Request(url, { method }), { aws: { signQuery: true } });
  return signed.url;
}

/** A signed S3-API call to R2 from the Worker (multipart uploads: start, list parts, finish, drop). */
export async function s3(env: Env, method: string, key: string, query: Record<string, string>, body?: string): Promise<Response> {
  const client = new AwsClient({ accessKeyId: env.R2_ACCESS_KEY_ID, secretAccessKey: env.R2_SECRET_ACCESS_KEY, service: "s3", region: "auto" });
  const url = new URL(`https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${env.R2_BUCKET_NAME}/${key.split("/").map(encodeURIComponent).join("/")}`);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  return client.fetch(url.toString(), { method, ...(body !== undefined ? { body, headers: { "Content-Type": "application/xml" } } : {}) });
}

/** All of a user's files live under their own prefix. */
export const keys = {
  source: (userId: number, projectId: string) => `users/${userId}/sources/${projectId}`,
  transcript: (userId: number, projectId: string) => `users/${userId}/transcripts/${projectId}.json`,
  emoji: (userId: number, projectId: string) => `users/${userId}/emoji/${projectId}.json`,
  translation: (userId: number, projectId: string, to: string) => `users/${userId}/translations/${projectId}.${to}.json`,
  /** Stock inserts picked for a source video, per stock source (Pixabay keeps its first, plain name). */
  broll: (userId: number, projectId: string, source = "pixabay") => `users/${userId}/broll/${projectId}${source === "pixabay" ? "" : `.${source}`}.json`,
  /** Voice-over lines already made for a source, per speech language, target and voice: {text: base64 mp3}. */
  dubs: (userId: number, projectId: string, pair: string, voice: string) => `users/${userId}/dubs/${projectId}.${pair}.${voice}.json`,
  output: (userId: number, jobId: string) => `users/${userId}/outputs/${jobId}.mp4`,
  logo: (userId: number) => `users/${userId}/logo`,
  /** The logo as uploaded; `logo` is the picture the video takes, drawn from it with the chosen look. */
  logoSrc: (userId: number) => `users/${userId}/logo-src`,
  /** The single own track from before «Моя музыка»; it is now one of the collection's tracks. */
  userMusic: (userId: number) => `users/${userId}/music`,
  /** A track of the user's music collection. */
  myMusic: (userId: number, trackId: string) => `users/${userId}/my-music/${trackId}`,
  music: (trackId: string) => `music/${trackId}.mp3`,
  /** «Текст в Reels»: the MP3 result, the user's pictures for a text project, voice samples for cloning, voice previews. */
  outputMp3: (userId: number, jobId: string) => `users/${userId}/outputs/${jobId}.mp3`,
  textMedia: (userId: number, projectId: string, mediaId: string) => `users/${userId}/text-media/${projectId}/${mediaId}`,
  voiceSamplesPrefix: (userId: number, voiceId: string) => `users/${userId}/voice-samples/${voiceId}/`,
  voiceSample: (userId: number, voiceId: string, n: number, ext: string) => `users/${userId}/voice-samples/${voiceId}/${String(n).padStart(3, "0")}.${ext.replace(/[^\w]/g, "").slice(0, 4) || "ogg"}`,
  voicePreview: (hash: string) => `voice-previews/${hash}.mp3`,
  /** «Мои фото»: a kept photo or clip, and the still picture of a clip. */
  photo: (userId: number, photoId: string) => `users/${userId}/photos/${photoId}`,
  photoThumb: (userId: number, photoId: string) => `users/${userId}/photos/${photoId}.thumb`,
};

/** Content-Disposition for saving a file: an ASCII fallback name plus the real (Russian, Arabic) name in UTF-8. */
export function attachment(name: string): string {
  const ext = name.match(/\.[a-z0-9]{2,4}$/i)?.[0] ?? "";
  const base = name.slice(0, name.length - ext.length).replace(/[^\x20-\x7e]/g, " ").replace(/["\\]/g, " ").replace(/\s+/g, " ").trim();
  const ascii = `${/[a-z0-9]/i.test(base) ? base : "montazh24"}${ext}`;
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`)}`;
}
