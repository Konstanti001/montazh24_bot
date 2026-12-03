import { AwsClient } from "aws4fetch";
import type { Env } from "../env.ts";

/** Presigned S3-API URL for R2, so browsers and the container move files directly. */
export async function presign(env: Env, key: string, method: "GET" | "PUT", expiresSec = 3600): Promise<string> {
  const client = new AwsClient({
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    service: "s3",
    region: "auto",
  });
  const url = new URL(`https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${env.R2_BUCKET_NAME}/${key.split("/").map(encodeURIComponent).join("/")}`);
  url.searchParams.set("X-Amz-Expires", String(expiresSec));
  const signed = await client.sign(new Request(url, { method }), { aws: { signQuery: true } });
  return signed.url;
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
