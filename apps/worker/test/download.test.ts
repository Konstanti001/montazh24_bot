import { test } from "node:test";
import assert from "node:assert/strict";
import { downloadName } from "../src/lib/download.ts";
import { attachment, presign } from "../src/lib/r2.ts";

test("saved file name: project number and title, safe for phones and Windows", () => {
  assert.equal(downloadName("001", "Аль-Бакара 23", "mp4"), "001 Аль-Бакара 23.mp4");
  assert.equal(downloadName("М002", "Мой ролик: «тест»/2?", "mp4"), "М002 Мой ролик «тест» 2.mp4");
  assert.equal(downloadName("001", "001 Аль-Фатиха", "mp3"), "001 Аль-Фатиха.mp3");
  assert.equal(downloadName(null, null, "mp4"), "Ролик.mp4");
  assert.ok(downloadName("001", "я".repeat(200), "mp4").length <= 84);
});

test("download link: attachment with an ASCII fallback and the real name in UTF-8", async () => {
  const cd = attachment("001 Аль-Бакара 23.mp4");
  assert.match(cd, /^attachment; filename="001 - 23\.mp4"; filename\*=UTF-8''001%20%D0%90/);
  assert.equal(attachment("Ролик.mp4").split(";")[1], ' filename="montazh24.mp4"');
  const env = { R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET_NAME: "b" } as never;
  const url = new URL(await presign(env, "users/1/outputs/j.mp4", "GET", 3600, { download: "001 Аль-Бакара.mp4" }));
  assert.equal(url.searchParams.get("response-content-disposition"), attachment("001 Аль-Бакара.mp4"));
  assert.ok(url.searchParams.get("X-Amz-Signature"));
  const plain = new URL(await presign(env, "users/1/outputs/j.mp4", "GET"));
  assert.equal(plain.searchParams.get("response-content-disposition"), null);
});

test("file info: size, frame, 30 fps for a video; none for an unfinished job", async () => {
  const { jobFileInfo } = await import("../src/lib/download.ts");
  const { getPreset } = await import("@montazher/shared");
  const env = { BUCKET: { head: async () => ({ size: 777 }) } } as never;
  const job = { status: "done", output_key: "users/1/outputs/j.mp4", output_bytes: null, duration_sec: 41, brandbook: JSON.stringify(getPreset("minimal")!.brandbook) } as never;
  const f = await jobFileInfo(env, job);
  assert.equal(f?.bytes, 777); assert.equal(f?.fps, 30); assert.equal(f?.ext, "mp4"); assert.ok(f?.width && f?.height);
  assert.equal(await jobFileInfo(env, { ...(job as object), status: "rendering" } as never), null);
  const mp3 = await jobFileInfo(env, { ...(job as object), output_key: "users/1/outputs/j.mp3", output_bytes: 5 } as never);
  assert.deepEqual([mp3?.bytes, mp3?.fps, mp3?.width], [5, null, null]);
});
