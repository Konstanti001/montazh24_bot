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
