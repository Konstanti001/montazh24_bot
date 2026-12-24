import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  APPS, authUrl, exchangeCode, joinedStream, multipartParts, openToken, PINTEREST_SCOPES, pinterestApi, postTexts, PublishError, publishRow, publishRows,
  pubFileResponse, pubFileUrl, readState, sealToken, signState, uploadPinterest, uploadYouTube,
} from "../src/lib/publish.ts";
import { instagramCode, instagramMe, uploadInstagram } from "../src/lib/publish-instagram.ts";

const env = {
  ADMIN_IDS: "1", PUBLIC_URL: "https://bot.example", GOOGLE_CLIENT_ID: "gid", GOOGLE_CLIENT_SECRET: "gsec",
  PINTEREST_APP_SECRET: "psec", INSTAGRAM_APP_SECRET: undefined,
} as const;

const streamOf = (s: string) => new Response(s).body!;
const readAll = async (b: BodyInit | null | undefined) => new Uint8Array(await new Response(b as BodyInit).arrayBuffer());

test("buttons under a video: admins only until PUBLISH=all, and only platforms with keys", () => {
  assert.equal(publishRow(env, 2, "job"), null);
  assert.deepEqual(publishRow(env, 1, "job")!.map((b) => b.callback_data), ["pub:job:yt", "pub:job:pin"]);
  assert.deepEqual(publishRow({ ...env, PUBLISH: "all", PINTEREST_APP_SECRET: undefined }, 2, "job")!.map((b) => b.text), ["▶️ В YouTube"]);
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
  // The third one is for a reciter's new name in the descriptions of the reels that are out (Mi 2026-12-24).
  assert.equal(yt.searchParams.get("scope"), ["upload", "readonly", "force-ssl"].map((x) => `https://www.googleapis.com/auth/youtube.${x}`).join(" "));
  assert.equal(yt.searchParams.get("access_type"), "offline");
  assert.equal(yt.searchParams.get("redirect_uri"), "https://bot.example/oauth/youtube/callback");
  const pin = new URL(authUrl(env, "pinterest", "st"));
  assert.equal(pin.origin, "https://www.pinterest.com");
  assert.equal(pin.searchParams.get("client_id"), APPS.pinterest.id);
  assert.match(pin.searchParams.get("scope")!, /pins:write/);
  assert.equal(pinterestApi(true), "https://api-sandbox.pinterest.com/v5");
  assert.equal(pinterestApi(false), "https://api.pinterest.com/v5");
  // Instagram: Meta's own window; the rights come from the app's configuration, so no `scope` here.
  const ig = new URL(authUrl(env, "instagram", "st"));
  assert.equal(ig.origin + ig.pathname, "https://www.facebook.com/dialog/oauth");
  assert.deepEqual(Object.fromEntries(ig.searchParams), {
    client_id: APPS.instagram.id, config_id: APPS.instagram.config, redirect_uri: "https://bot.example/oauth/instagram/callback", response_type: "code", state: "st", prompt: "login",
    override_default_response_type: "true",
  });
  assert.match(APPS.instagram.config, /^\d+$/);
});

test("a taken-back access asks to connect again", async () => {
  const f = (async () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 })) as typeof fetch;
  await assert.rejects(() => exchangeCode(env, "youtube", "c", f), (e: unknown) => e instanceof PublishError && e.code === "reauth");
});

test("post texts: a Quran reel uses its ayahs, YouTube gets #Shorts, lengths fit", () => {
  const q = { title: "Аят аль-Курси", description: "Чтец: Мишари\n\n#Коран" };
  assert.deepEqual(postTexts("Коран 2:255", q, "youtube"), { title: "Аят аль-Курси", description: "Чтец: Мишари\n\n#Коран #Shorts" });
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
  const v = await uploadYouTube("tok", { body: streamOf("VIDEO"), size: 5 }, { title: "T", description: "D", privacy: "unlisted" }, f);
  assert.equal(v.id, "vid123");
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
  const id = await uploadPinterest("tok", { body: streamOf("MP4"), size: 3 }, { title: "T", description: "D", boardId: "5" }, f, async () => undefined);
  assert.equal(id, "999");
  assert.ok(seen[0].includes(new URL(pinterestApi()).host));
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

test("the panel's button under a video: only in a private chat, and with this very reel", () => {
  const rows = publishRows(env, 1, "job");
  assert.equal(rows.at(-1)![0]!.web_app!.url, "https://bot.example/app/publish/?job=job");
  assert.equal(publishRows(env, 1, "job", -100).some((r) => r.some((b) => b.web_app)), false);
  assert.deepEqual(publishRows(env, 2, "job"), []);
});

test("own title and text of a reel; #Shorts only where it is true; links get the platform's mark", () => {
  const q = { title: "Аят аль-Курси", description: "Чтец: Мишари" };
  assert.deepEqual(postTexts(null, q, "youtube", { title: "Трон", description: "О величии", short: true }), { title: "Трон", description: "О величии\n\n#Shorts" });
  assert.equal(postTexts(null, q, "youtube", { short: false }).description, "Чтец: Мишари");
  assert.equal(postTexts(null, q, "telegram", { description: "" }).description, "");
});

test("Instagram sign-in: the code gives a lasting access, and exactly one account must be chosen", async () => {
  let asked = "";
  const f = (async (url: string) => { asked = url; return Response.json({ access_token: "sys", token_type: "bearer" }); }) as typeof fetch;
  const t = await instagramCode({ INSTAGRAM_APP_SECRET: "isec" }, "c0de", "https://bot.example/oauth/instagram/callback", f);
  const q = new URL(asked);
  assert.equal(q.origin + q.pathname, "https://graph.facebook.com/v27.0/oauth/access_token");
  assert.deepEqual(Object.fromEntries(q.searchParams), { client_id: APPS.instagram.id, client_secret: "isec", redirect_uri: "https://bot.example/oauth/instagram/callback", code: "c0de" });
  assert.equal(t.access, "sys");
  assert.ok(t.expiresIn > 365 * 24 * 3600);
  const me = (accounts: { id: string; username: string }[], name?: string) => (async (url: string) =>
    new URL(url).pathname.endsWith("/me/assigned_instagram_accounts") ? Response.json({ data: accounts }) : name ? Response.json({ name }) : Response.json({ error: { code: 100 } }, { status: 400 })) as typeof fetch;
  const one = { id: "17", username: "basair_tafsir" };
  assert.deepEqual(await instagramMe("sys", me([one], "Басаир")), { remoteId: "17", handle: "basair_tafsir", name: "Басаир" });
  assert.deepEqual(await instagramMe("sys", me([one])), { remoteId: "17", handle: "basair_tafsir", name: "basair_tafsir" });
  await assert.rejects(() => instagramMe("sys", me([])), /ни одного аккаунта/);
  await assert.rejects(() => instagramMe("sys", me([one, { id: "18", username: "other" }])), /несколько аккаунтов/);
});

test("Instagram: container, wait, publish, address", async () => {
  const seen: string[] = [];
  let polls = 0, media: Record<string, string> = {};
  const f = (async (url: string, init: RequestInit) => {
    seen.push(`${init?.method ?? "GET"} ${new URL(url).pathname}`);
    if (url.endsWith("/17/media")) { media = JSON.parse(String(init.body)); return Response.json({ id: "box" }); }
    if (url.includes("/box?")) return Response.json({ status_code: ++polls < 2 ? "IN_PROGRESS" : "FINISHED" });
    if (url.endsWith("/17/media_publish")) return Response.json({ id: "post" });
    return Response.json({ permalink: "https://www.instagram.com/reel/abc/" });
  }) as typeof fetch;
  assert.deepEqual(await uploadInstagram("tok", "17", { videoUrl: "https://bot.example/dl/x", caption: "T" }, f, async () => undefined), { id: "post", permalink: "https://www.instagram.com/reel/abc/" });
  assert.deepEqual(media, { media_type: "REELS", video_url: "https://bot.example/dl/x", caption: "T", share_to_feed: "true" });
  assert.equal(seen.filter((s) => s.endsWith("/media_publish")).length, 1);
  const gone = (async () => Response.json({ error: { code: 190, message: "expired" } }, { status: 400 })) as typeof fetch;
  await assert.rejects(() => uploadInstagram("tok", "17", { videoUrl: "u", caption: "" }, gone), (e: unknown) => e instanceof PublishError && e.code === "reauth");
});

test("the file for Instagram: only by a signed address that has not run out, whole and in parts", async () => {
  const bytes = new TextEncoder().encode("0123456789");
  const e2: any = {
    INTERNAL_SECRET: "s", PUBLIC_URL: "https://bot.example",
    DB: { prepare: () => ({ bind: () => ({ first: async () => ({ output_key: "k.mp4" }) }) }) },
    BUCKET: { head: async () => ({ size: 10 }), get: async (_k: string, o?: { range: { offset: number; length: number } }) => ({ body: new Response(o ? bytes.slice(o.range.offset, o.range.offset + o.range.length) : bytes).body }) },
  };
  const u = new URL(await pubFileUrl(e2, "pub1"));
  const get = (range: string | null, sig = u.searchParams.get("s")!, id = "pub1", now?: number) => pubFileResponse(e2, { method: "GET", range }, id, Number(u.searchParams.get("e")), sig, now);
  assert.equal(await (await get(null)).text(), "0123456789");
  const part = await get("bytes=2-4");
  assert.deepEqual([part.status, part.headers.get("Content-Range"), await part.text()], [206, "bytes 2-4/10", "234"]);
  assert.equal((await get(null, "0".repeat(40))).status, 403);
  assert.equal((await get(null, undefined, "pub2")).status, 403);
  assert.equal((await get(null, undefined, "pub1", Date.now() + 4 * 3600_000)).status, 403);
});

test("the pages a platform reads before it lets our app in: every Pinterest right is explained, all links stay on our address", () => {
  const page = (p: string) => readFileSync(new URL(`../public/${p}/index.html`, import.meta.url), "utf8");
  const en = page("privacy/en"), about = page("about");
  for (const scope of PINTEREST_SCOPES.split(",")) assert.ok(en.includes(`<code>${scope}</code>`), scope);
  assert.match(about, /href="\/privacy\/en\/"/);
  assert.match(page("privacy"), /href="\/privacy\/en\/"/);
  for (const html of [en, about]) assert.match(html, /<h1>AI Montazher/);
});
