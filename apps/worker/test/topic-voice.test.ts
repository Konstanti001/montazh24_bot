// «Коран с переводом» (Mi 2026-12-25): копия треда «Коран по темам», перевод и тафсир голосом, расход и сборка.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { globalAyah, SURAH_AYAHS } from "@montazher/shared";
import { factoryTick, runFactoryMessage } from "../src/factory/engine.ts";
import { getCycle } from "../src/factory/db.ts";
import { lookSig } from "../src/factory/frames.ts";
import { JOB_POST, quranPost } from "../src/lib/publish-caption.ts";
import { OWNER, setup, USER } from "./factory-kit.ts";

const THREAD = { read: true, auto: true, cut: "topics", start: { surah: 78, ayah: 1 }, end: { surah: 79, ayah: 46 }, ahead: 10, times: ["12:00"], tz: 120, reciter: "ar.husary" };
const RENDER = { qr: true, reciter: "ar.husary", translation: "ru.kuliev", basmala: false, visuals: { stock: true }, subtitles: { enabled: true, ayahOn: true, trOn: true }, read: "ar", trWhen: "ayah", trVoice: "kuliev" };
const KEYS = { ELEVENLABS_API_KEY: "xi", R2_ACCOUNT_ID: "acc", R2_ACCESS_KEY_ID: "k", R2_SECRET_ACCESS_KEY: "s", R2_BUCKET_NAME: "b" };
const VOICE = { voice: { provider: "elevenlabs", id: "stanislav" }, style: "calm", speed: 1.25, pauseSec: 0.25, elevenModel: "eleven_v4" };

/** Корпус отвечает «Аят N», ElevenLabs — коротким звуком; `down`: кредиты кончились. */
function world() {
  const real = globalThis.fetch, w = { said: [] as { voice: string; text: string }[], down: false, restore: () => { globalThis.fetch = real; } };
  globalThis.fetch = (async (u: string | URL, init?: RequestInit) => {
    const s = String(u);
    if (s.includes("alquran.cloud")) {
      const m = new URL(s).pathname.match(/^\/v1\/surah\/(\d+)\/([\w.-]+)$/)!, surah = Number(m[1]);
      return Response.json({ code: 200, data: { number: surah, ayahs: Array.from({ length: SURAH_AYAHS[surah - 1]! }, (_, i) => ({ number: globalAyah(surah, i + 1), numberInSurah: i + 1, text: m[2] === "quran-uthmani" ? `آية ${i + 1}` : `Перевод аята ${i + 1}.` })) } });
    }
    if (s.includes("api.elevenlabs.io/v1/text-to-speech/")) {
      if (w.down) return Response.json({ detail: { code: "insufficient_credits" } }, { status: 402 });
      w.said.push({ voice: s.match(/text-to-speech\/([^/]+)/)![1]!, text: JSON.parse(String(init?.body)).text });
      return Response.json({ audio_base64: Buffer.from("mp3").toString("base64"), alignment: null });
    }
    if (s.includes("/user/subscription")) return Response.json({ tier: "starter", character_count: 4000, character_limit: 40000, next_character_count_reset_unix: 1_800_000_000 });
    return new Response("blocked in test", { status: 404 });
  }) as typeof fetch;
  return w;
}
async function thread(settings: Record<string, unknown> = THREAD) {
  const s = setup(KEYS);
  s.db.prepare(`UPDATE users SET voice_prefs = ? WHERE id = ?`).run(JSON.stringify(VOICE), OWNER);
  const c = await s.json("/factory/cycles", { name: "Коран по темам", settings });
  await s.json(`/factory/cycles/${c.id}/template`, { prefs: { reciter: "ar.husary" }, render: RENDER, approved: false }, "PUT");
  return { ...s, c, at: `/factory/cycles/${c.id}` };
}
type Kit = Awaited<ReturnType<typeof thread>>;
/** Копия, и «Собрать пробный ролик», как его нажимает страница. */
async function copy(s: Kit) { const c = await s.json(`${s.at}/copy`, {}, "POST"); return { c, at: `/factory/cycles/${c.id}`, go: async () => s.json(`/factory/cycles/${c.id}`, { settings: (await s.json(`/factory/cycles/${c.id}`)).settings }, "PUT") }; }
const reels = (db: any) => (db.prepare(`SELECT id, text_spec FROM jobs ORDER BY created_at, rowid`).all() as any[]).map((j) => ({ id: j.id, spec: JSON.parse(j.text_spec), q: JSON.parse(j.text_spec).quran }));
const posts = (db: any, id: string) => (db.prepare(`SELECT * FROM factory_posts WHERE cycle_id = ? ORDER BY n`).all(id) as any[]).map((p) => ({ ...p, content: JSON.parse(p.content) }));
/** Очередь: тред готовит пост и собирает его. */
async function run({ env, sent }: Kit) { for (const m of sent.splice(0)) if (m.factory) await runFactoryMessage(env, m.factory); }

test("копия (Mi: «Его копируешь»): те же вид, чтец, настройки и тафсиры, перевод голосом включён; она не запущена, прежний тред не тронут", async () => {
  const w = world();
  try {
    const s = await thread(), { json, call, db } = s;
    await json(`${s.at}/tafsir/text`, { at: "78:1", text: "Слова Mi." }, "PUT");
    await json(`${s.at}/post`, { title: "Своё: {тема}" }, "PUT");
    const was = db.prepare(`SELECT * FROM factory_cycles WHERE id = ?`).get(s.c.id);
    const { c, at } = await copy(s);
    assert.deepEqual([c.name, c.status, c.hasTemplate, c.reciter, c.next, c.trial.step], ["Коран с переводом", "draft", true, "ar.husary", "78:1", "new"]);
    assert.deepEqual(c.settings.voice, { tr: true, when: "end", by: "tts", tafsir: false, who: null });
    const old = await json(s.at), same = ({ voice: _, trial: _t, ...x }: any) => x;
    assert.deepEqual(same(c.settings), same(old.settings));
    assert.equal(old.settings.voice, null);
    assert.equal((await json(`${at}/tafsir`)).topic.text, "Слова Mi.");
    assert.deepEqual(db.prepare(`SELECT * FROM factory_cycles WHERE id = ?`).get(s.c.id), was);
    assert.deepEqual([reels(db).length, w.said.length, posts(db, c.id).length], [0, 0, 0], "ничего не собрано и не потрачено");
    assert.equal((await copy(s)).c.name, "Коран с переводом 2");
    const again = await json(`${at}/copy`, {}, "POST");
    assert.deepEqual([again.name, again.settings.voice.tr], ["Коран с переводом 3", true]);

    assert.equal((await call(`${s.at}/copy`, USER, {}, "POST")).status, 403);
    for (const [path, body, method] of [["voice", undefined, "GET"], ["voice", { tafsir: true }, "PUT"], ["voice/listen", {}, "POST"]] as const) assert.equal((await call(`${s.at}/${path}`, OWNER, body, method)).status, 404, `у треда с одним чтением этого нет: ${path}`);
    const other = await json("/factory/cycles", { name: "Чтение", settings: { ...THREAD, cut: "ruku" } });
    assert.equal((await call(`/factory/cycles/${other.id}/copy`, OWNER, {}, "POST")).status, 404);
  } finally { w.restore(); }
});

test("миграция 0054: копия треда «Коран по темам» уже стоит в списке, такая же, как по кнопке", async () => {
  const w = world();
  try {
    const s = await thread(), byButton = (await copy(s)).c;
    await s.json(`${s.at}/tafsir/text`, { at: "78:1", text: "Слова Mi." }, "PUT");
    const db = new DatabaseSync(":memory:"), dir = new URL("../migrations/", import.meta.url), files = readdirSync(dir).sort(), at = files.findIndex((f) => f.startsWith("0054"));
    for (const f of files.slice(0, at)) db.exec(readFileSync(new URL(f, dir), "utf8"));
    const move = (table: string, where: string) => { for (const r of s.db.prepare(`SELECT * FROM ${table} WHERE ${where}`).all(s.c.id) as any[]) db.prepare(`INSERT INTO ${table} (${Object.keys(r).join(", ")}) VALUES (${Object.keys(r).map(() => "?").join(", ")})`).run(...Object.values(r) as any[]); };
    move("factory_cycles", "id = ?"); move("factory_tafsir", "cycle_id = ?");
    // Другой тред, созданный позже, образцом не становится: берётся «Коран по темам».
    db.prepare(`INSERT INTO factory_cycles (id, user_id, name, settings, template, created_at, updated_at) SELECT 'later', user_id, 'Проба', settings, template, created_at + 1000, updated_at FROM factory_cycles`).run();
    const sql = readFileSync(new URL(files[at]!, dir), "utf8");
    db.exec(sql); db.exec(sql);
    const rows = db.prepare(`SELECT * FROM factory_cycles WHERE id NOT IN (?, 'later')`).all(s.c.id) as any[];
    assert.equal(rows.length, 1);
    assert.deepEqual([rows[0].name, rows[0].status, rows[0].cursor, rows[0].user_id], ["Коран с переводом", "draft", "78:1", OWNER]);
    assert.deepEqual(JSON.parse(rows[0].settings), byButton.settings);
    assert.equal(rows[0].template, (s.db.prepare(`SELECT template FROM factory_cycles WHERE id = ?`).get(s.c.id) as any).template);
    assert.equal((db.prepare(`SELECT own FROM factory_tafsir WHERE cycle_id = ?`).get(rows[0].id) as any).own, "Слова Mi.");
  } finally { w.restore(); }
});

test("пробный ролик копии: перевод читает диктор «Настройки голоса» после чтения; озвучено до сборки, пересборка бесплатна", async () => {
  const w = world();
  try {
    const s = await thread(), { json, db } = s, { c, at, go } = await copy(s);
    let v = await json(`${at}/voice`);
    assert.deepEqual([v.topic.place, v.tr, v.when, v.by, v.tafsir, v.own, v.records, v.narrator.voice.id], ["Ан-Наба 1–5", true, "end", "tts", false, false, true, "stanislav"]);
    assert.deepEqual([v.reel.tr.chars, v.reel.tr.usd, v.reel.tr.kept], [79, 79 * 0.08 / 1000, false]);
    assert.ok(v.reel.tafsir.whole && v.reel.tafsir.usd > 0.04 && v.thread.usd.tr > 0 && v.thread.texts === v.thread.topics, "расход известен заранее, и у выключенного тафсира тоже");
    assert.equal(w.said.length, 0, "страница ничего не тратит");

    await go(); await run(s); assert.equal(reels(db).length, 1);
    const { spec, q } = reels(db)[0]!;
    assert.deepEqual([q.read, q.trWhen, q.trVoice, q.reciter, spec.voice.id, spec.speed, spec.elevenModel, q.tafsir], ["both", "end", "tts", "ar.husary", "stanislav", 1.25, "eleven_v4", undefined]);
    assert.deepEqual(w.said.map((x) => x.text).sort(), [1, 2, 3, 4, 5].map((n) => `Перевод аята ${n}.`));
    assert.ok(w.said.every((x) => x.voice === "stanislav"));
    assert.equal((await json(`${at}/voice`)).reel.tr.kept, true);
    const heard = await json(`${at}/voice/listen`, { at: "78:1", what: "tr" });
    assert.deepEqual([heard.parts.length, heard.parts[0].key, w.said.length], [5, "78:1", 5], "прослушать готовое ничего не стоит");
    await json(`${at}/restart`, {}); await run(s); assert.equal(reels(db).length, 2);
    assert.equal(w.said.length, 5, "пересборка не платит второй раз");

    // Голос только этого треда: «Настройка голоса» остаётся прежней.
    db.prepare(`UPDATE jobs SET status = 'done'`).run();
    assert.equal((await json(at)).trial.reel.old, false);
    const r = await json(`${at}/voice`, { who: { ...VOICE, voice: { provider: "elevenlabs", id: "anas" }, elevenModel: "eleven_v4_turbo" } }, "PUT");
    assert.deepEqual([r.voice.own, r.voice.narrator.voice.id, r.voice.reel.tr.usd, r.voice.reel.tr.kept, r.cycle.trial.reel.old], [true, "anas", 79 * 0.04 / 1000, false, true]);
    assert.equal(JSON.parse((db.prepare(`SELECT voice_prefs FROM users WHERE id = ?`).get(OWNER) as any).voice_prefs).voice.id, "stanislav");
    v = (await json(`${at}/voice`, { who: null }, "PUT"));
    assert.deepEqual([v.voice.own, v.cycle.trial.reel.old], [false, false]);
    // Общая кнопка «Сохранить» старой страницы голос треда не стирает.
    const saved = await json(at, { settings: { ...(await json(at)).settings, voice: null, ahead: 5 } }, "PUT");
    assert.deepEqual([saved.settings.voice.tr, saved.settings.ahead], [true, 5]);
    assert.equal((await s.call(`${at}/voice`, OWNER, { when: "никогда" }, "PUT")).status, 400);
    assert.deepEqual(await json("/factory/voice-plan"), { left: 36000, limit: 40000, resetAt: 1_800_000_000_000 });
  } finally { w.restore(); }
});

test("запись Кулиева читает бесплатно: диктор не зовётся; перевода в виде нет — читается Кулиев, на экране только во время чтения", async () => {
  const w = world();
  try {
    const s = await thread(), { json, db } = s, { at, go } = await copy(s);
    const r = await json(`${at}/voice`, { by: "kuliev", when: "ayah" }, "PUT");
    assert.deepEqual([r.voice.reel.tr.usd, r.voice.reel.tr.kept, r.voice.thread.usd.tr], [0, true, 0]);
    await json(`${at}/template`, { prefs: { reciter: "ar.husary" }, render: { ...RENDER, read: undefined, translation: "none" }, approved: false }, "PUT");
    await go(); await run(s); assert.equal(reels(db).length, 1);
    const { q } = reels(db)[0]!;
    assert.deepEqual([q.read, q.trVoice, q.trWhen, q.translation, q.subs, q.trText, w.said.length], ["both", "kuliev", "ayah", "ru.kuliev", false, true, 0]);
  } finally { w.restore(); }
});

test("кончились знаки ElevenLabs: ролик без перевода не собирается, причина на странице, через час тред пробует сам; сменили голос — сразу", async () => {
  const w = world();
  try {
    const s = await thread(), { json, db, env } = s, { c, at, go } = await copy(s);
    w.down = true;
    await go(); await run(s); assert.ok(posts(db, c.id)[0]!.content.voiceFail);
    const t = await json(at);
    assert.equal(t.trial.step, "failed");
    assert.match(t.trial.error, /^Знаки ElevenLabs на этот месяц закончились.*Тред попробует ещё раз сам через час$/);
    assert.match(t.autoError, /^Автомонтаж не собрал ролик: Знаки/);
    w.down = false;
    await factoryTick(env); assert.deepEqual([reels(db).length, w.said.length], [0, 0], "час ещё не прошёл");
    db.prepare(`UPDATE factory_posts SET content = json_set(content, '$.voiceFail', ?)`).run(Date.now() - 3601_000);
    await factoryTick(env); assert.deepEqual([reels(db).length, w.said.length], [1, 5]);
    assert.equal(posts(db, c.id)[0]!.content.voiceFail, undefined);

    w.down = true; await json(`${at}/voice`, { who: { ...VOICE, voice: { provider: "elevenlabs", id: "anas" } } }, "PUT");
    await json(`${at}/restart`, {}); await run(s); assert.ok(posts(db, c.id)[0]!.content.voiceFail);
    w.down = false; await json(`${at}/voice`, { by: "kuliev" }, "PUT");
    assert.equal((await json(at)).trial.step, "build");
    await factoryTick(env); assert.equal(reels(db).length, 2);
  } finally { w.restore(); }
});

test("«Тафсир голосом»: тот же текст, что в описании, без номеров в скобках, с источниками; описание не повторяет его и не приписывает другой книге", async () => {
  const w = world();
  try {
    const s = await thread(), { json, db } = s, { c, at, go } = await copy(s);
    await json(`${at}/voice`, { tafsir: true }, "PUT");
    const v = await json(`${at}/voice`);
    await go(); await run(s); assert.equal(reels(db).length, 1);
    const { id, q } = reels(db)[0]!, text = (await json(`${at}/tafsir`)).topic.text;
    assert.equal(q.tafsir.text, v.reel.tafsir.text);
    assert.match(text, /\(38:67–68\)/); assert.doesNotMatch(q.tafsir.text, /\(\d/);
    assert.ok(q.dalil && q.source, "страница источников и сноска «Источник»");
    assert.equal(w.said.length, 5 + (await json(`${at}/voice/listen`, { what: "tafsir" })).parts.length);
    const job = db.prepare(`SELECT j.text_spec, ${JOB_POST} FROM jobs j WHERE j.id = ?`).get(id) as any, post = quranPost(job, "yt")!;
    assert.ok(post.description.includes("«Перевод аята 1. Перевод аята 2.") && post.description.includes(text.split("\n\n")[0]), post.description);
    assert.equal(post.description.split("Ответ есть в другой суре").length, 2, "тафсир стоит один раз");
    assert.doesNotMatch(post.description, /Саади/);

    // Текст темы переписали — в пробном звучит прежний, страница предлагает собрать заново.
    db.prepare(`UPDATE jobs SET status = 'done'`).run();
    assert.equal((await json(at)).trial.reel.old, false);
    await json(`${at}/tafsir/text`, { at: "78:1", text: "Другие слова." }, "PUT");
    assert.equal((await json(at)).trial.reel.old, true);
    await json(`${at}/tafsir`, { on: false }, "PUT");
    const off = await json(`${at}/voice`);
    assert.deepEqual([off.silent, off.reel.tafsir, off.thread.texts], [true, null, 0]);
    await json(`${at}/restart`, {}); await run(s); assert.equal(reels(db).length, 2);
    assert.equal(reels(db)[1]!.q.tafsir, undefined, "нет текста — ролик выходит с переводом, без тафсира");
    void c;
  } finally { w.restore(); }
});

test("страница вида и настройки треда — один переключатель; у треда с одним чтением решает вид, как раньше", async () => {
  const w = world();
  try {
    const s = await thread(), { json, env, db } = s, { c, at } = await copy(s);
    const look = (render: Record<string, unknown>, to = at) => json(`${to}/template`, { prefs: { reciter: "ar.husary" }, render: { ...RENDER, ...render }, approved: false }, "PUT");
    await look({ read: "both", trWhen: "ayah", trVoice: "kuliev1" });
    let v = (await json(at)).settings.voice; assert.deepEqual([v.tr, v.when, v.by], [true, "ayah", "kuliev1"]);
    await look({ read: "ar", trWhen: "part", trVoice: "tts" });
    v = (await json(at)).settings.voice; assert.deepEqual([v.tr, v.when, v.by], [false, "ayah", "kuliev1"], "выключили перевод: как он звучал, помнится");
    const u = { surah: 78, from: 1, to: 5 }, sig = async (id: string) => lookSig((await getCycle(env, id, null))!, u);
    const a = await sig(c.id); await look({ read: "ar", trWhen: "end", narrator: VOICE }); assert.equal(await sig(c.id), a, "что вид помнит о голосе, на ролик не влияет");
    const b = await sig(s.c.id); await look({ read: "both" }, s.at); assert.notEqual(await sig(s.c.id), b);
    assert.equal((await json(s.at)).settings.voice, null);
    void db;
  } finally { w.restore(); }
});
