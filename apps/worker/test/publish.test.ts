import { test } from "node:test";
import assert from "node:assert/strict";
import {
  authUrl, exchangeCode, joinedStream, multipartParts, openToken, pinterestApi, postTexts, PublishError, publishRow,
  readState, sealToken, signState, uploadPinterest, uploadYouTube,
} from "../src/lib/publish.ts";

const env = {
  ADMIN_IDS: "1", PUBLIC_URL: "https://bot.example", GOOGLE_CLIENT_ID: "gid", GOOGLE_CLIENT_SECRET: "gsec",
  PINTEREST_APP_ID: "pid", PINTEREST_APP_SECRET: "psec",
} as const;

const streamOf = (s: string) => new Response(s).body!;
const readAll = async (b: BodyInit | null | undefined) => new Uint8Array(await new Response(b as BodyInit).arrayBuffer());

test("buttons under a video: admins only until PUBLISH=all, and only platforms with keys", () => {
  assert.equal(publishRow(env, 2, "job"), null);
  assert.deepEqual(publishRow(env, 1, "job")!.map((b) => b.callback_data), ["pub:job:yt", "pub:job:pin"]);
  assert.deepEqual(publishRow({ ...env, PUBLISH: "all", PINTEREST_APP_ID: undefined }, 2, "job")!.map((b) => b.text), ["▶️ В YouTube"]);
  assert.equal(publishRow({ ADMIN_IDS: "1", PUBLIC_URL: "x" }, 1, "job"), null);
  const d = publishRow(env, 1, crypto.randomUUID())![1].callback_data!;
  assert.ok(new TextEncoder().encode(d).length <= 64);
});

test("sign-in state: signed, for one person and platform, and expires", async () => {
  const s = await signState("secret", { u: 42, p: "youtube", pub: "abc", exp: Date.now() + 60_000 });
  assert.deepEqual((await readState("secret", s))?.u, 42);
  assert.equal(await readState("other", s), null);
  const [body, sig] = s.split(".");
  const forged = Buffer.from(JSON.stringify({ u: 7, p: "youtube", exp: Date.now() + 60_000 })).toString("base64url");
  assert.equal(await readState("secret", `${forged}.${sig}`), null);
  assert.equal(await readState("secret", `${body}.${sig}`, Date.now() + 120_000), null);
});

test("tokens are stored encrypted and read back", async () => {
  const sealed = await sealToken("k", "1//refresh-token");
  assert.ok(!sealed.includes("refresh"));
  assert.equal(await openToken("k", sealed), "1//refresh-token");
  await assert.rejects(() => openToken("other", sealed));
});

test("sign-in links ask only for what publishing needs", () => {
  const yt = new URL(authUrl(env, "youtube", "st"));
  assert.equal(yt.searchParams.get("scope"), "https://www.googleapis.com/auth/youtube.upload");
  assert.equal(yt.searchParams.get("access_type"), "offline");
  assert.equal(yt.searchParams.get("redirect_uri"), "https://bot.example/oauth/youtube/callback");
  const pin = new URL(authUrl(env, "pinterest", "st"));
  assert.equal(pin.origin, "https://www.pinterest.com");
  assert.equal(pin.searchParams.get("client_id"), "pid");
  assert.match(pin.searchParams.get("scope")!, /pins:write/);
  assert.equal(pinterestApi({ PINTEREST_SANDBOX: "1" }), "https://api-sandbox.pinterest.com/v5");
  assert.equal(pinterestApi({}), "https://api.pinterest.com/v5");
});

test("a taken-back access asks to connect again", async () => {
  const f = (async () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 })) as typeof fetch;
  await assert.rejects(() => exchangeCode(env, "youtube", "c", f), (e: unknown) => e instanceof PublishError && e.code === "reauth");
});

test("post texts: a Quran reel uses its ayahs, YouTube gets #Shorts, lengths fit", () => {
  const q = "📖 Коран 2:255\nЧтец: Мишари\nИзменить и собрать заново: Mini App → «Коран → Reels».";
  assert.deepEqual(postTexts(null, q, "youtube"), { title: "Коран 2:255", description: "Чтец: Мишари\n#Shorts" });
  assert.deepEqual(postTexts("Мой <b>ролик</b>", null, "pinterest"), { title: "Мой bролик/b", description: "" });
  assert.equal(postTexts("x".repeat(300), null, "youtube").title.length, 100);
  assert.equal(postTexts(null, null, "youtube").title, "Новый ролик");
});

test("joined stream keeps the bytes in order", async () => {
  const out = await readAll(joinedStream([new TextEncoder().encode("ab"), streamOf("cde"), new TextEncoder().encode("f")], 6));
  assert.equal(new TextDecoder().decode(out), "abcdef");
});

test("YouTube: details first, then the file to the upload address", async () => {
  const calls: { url: string; init: RequestInit; body?: string }[] = [];
  const f = (async (url: string, init: RequestInit) => {
    const body = init.method === "PUT" ? new TextDecoder().decode(await readAll(init.body)) : String(init.body);
    calls.push({ url, init, body });
    if (init.method === "POST") return new Response("", { status: 200, headers: { Location: "https://upload.example/s1" } });
    return new Response(JSON.stringify({ id: "vid123" }), { status: 200 });
  }) as typeof fetch;
  const id = await uploadYouTube("tok", { body: streamOf("VIDEO"), size: 5 }, { title: "T", description: "D", privacy: "unlisted" }, f);
  assert.equal(id, "vid123");
  const meta = JSON.parse(calls[0].body!);
  assert.equal(meta.status.privacyStatus, "unlisted");
  assert.equal(meta.status.selfDeclaredMadeForKids, false);
  assert.equal((calls[0].init.headers as Record<string, string>)["X-Upload-Content-Length"], "5");
  assert.equal(calls[1].url, "https://upload.example/s1");
  assert.equal(calls[1].body, "VIDEO");
});

test("YouTube: a used-up daily quota is said plainly", async () => {
  const f = (async () => new Response(JSON.stringify({ error: { errors: [{ reason: "quotaExceeded" }] } }), { status: 403 })) as typeof fetch;
  await assert.rejects(() => uploadYouTube("t", { body: streamOf("x"), size: 1 }, { title: "t", description: "", privacy: "public" }, f), /дневная норма/);
});

test("Pinterest: register, upload with S3 fields, wait, then the Pin on the board", async () => {
  const seen: string[] = [];
  let uploaded = "";
  let pinBody: Record<string, unknown> = {};
  let polls = 0;
  const f = (async (url: string, init: RequestInit) => {
    seen.push(`${init.method} ${url}`);
    if (url.endsWith("/media") && init.method === "POST") return Response.json({ media_id: "77", upload_url: "https://s3.example/", upload_parameters: { key: "k1", policy: "p" } });
    if (url === "https://s3.example/") { uploaded = new TextDecoder().decode(await readAll(init.body)); return new Response(null, { status: 204 }); }
    if (url.endsWith("/media/77")) return Response.json({ status: ++polls < 2 ? "processing" : "succeeded" });
    if (url.endsWith("/pins")) { pinBody = JSON.parse(String(init.body)); return Response.json({ id: "999" }, { status: 201 }); }
    return new Response("?", { status: 404 });
  }) as typeof fetch;
  const id = await uploadPinterest({ PINTEREST_SANDBOX: "1" }, "tok", { body: streamOf("MP4"), size: 3 }, { title: "T", description: "D", boardId: "5" }, f, async () => undefined);
  assert.equal(id, "999");
  assert.ok(seen[0].includes("api-sandbox.pinterest.com"));
  assert.match(uploaded, /name="key"\r\n\r\nk1\r\n/);
  assert.match(uploaded, /name="file"; filename="video.mp4"\r\nContent-Type: video\/mp4\r\n\r\nMP4\r\n--/);
  assert.equal(polls, 2);
  assert.deepEqual(pinBody.media_source, { source_type: "video_id", media_id: "77", cover_image_key_frame_time: 1 });
  assert.equal(pinBody.board_id, "5");
});

test("multipart pieces: fields before the file, closing line after", () => {
  const { head, tail } = multipartParts({ a: "1" }, "v.mp4", "B");
  assert.equal(new TextDecoder().decode(head), '--B\r\nContent-Disposition: form-data; name="a"\r\n\r\n1\r\n--B\r\nContent-Disposition: form-data; name="file"; filename="v.mp4"\r\nContent-Type: video/mp4\r\n\r\n');
  assert.equal(new TextDecoder().decode(tail), "\r\n--B--\r\n");
});
