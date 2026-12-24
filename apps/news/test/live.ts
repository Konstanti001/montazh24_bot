/**
 * Проба на настоящих лентах и с настоящей нейросетью (Actions → News check, или `node apps/news/test/live.ts`). Без
 * ключа проверяет только ленты. В Telegram ничего не отправляет.
 */
import type { Env } from "../src/env.ts";
import { IDEAS } from "../src/ideas.ts";
import { claude } from "../src/llm.ts";
import { readAll, readDetails, SOURCES } from "../src/sources.ts";
import { FIT_SCORE, pickNews, rewritePost, writeIdea, writeNews, type Written } from "../src/write.ts";
import { listPosts } from "../src/db.ts";
import { makeD1 } from "./d1.ts";

const { items, errors } = await readAll(fetch, Date.now());
for (const key of Object.keys(SOURCES)) console.log(`${key}: ${items.filter((i) => i.source === key).length}`);
for (const e of errors) console.log(`::warning::${e}`);
if (!items.length || errors.length > 2) { console.log("::error::Ленты не читаются"); process.exit(1); }

const key = process.env.ANTHROPIC_API_KEY;
if (!key) { console.log("Нет ANTHROPIC_API_KEY: проверены только ленты."); process.exit(0); }
const ask = claude({ ANTHROPIC_API_KEY: key } as Env);
let usd = 0;
const show = (w: Written) => {
  usd += w.usd;
  console.log("skip" in w ? `ПРОПУСК: ${w.skip}` : `\n${w.draft.title}\n\n${w.draft.body}\n\n${w.draft.sourceLabel ?? ""} ${w.draft.sourceUrl ?? ""}\n[${w.draft.title.length + w.draft.body.length} знаков, замечания: ${w.draft.warning ?? "нет"}]`);
  console.log(`(${w.usd.toFixed(3)} $)`);
};

const picked = await pickNews(ask, items, []);
usd += picked.usd;
const best = picked.scored.filter((s) => s.score >= 5).sort((a, b) => b.score - a.score);
console.log(`\n== Отбор (${picked.usd.toFixed(3)} $)`);
for (const s of best) { const it = items.find((i) => i.id === s.id)!; console.log(`${s.score} · ${SOURCES[it.source].name} · ${it.title} · ${s.reason}`); }
for (const s of best.filter((x) => x.score >= FIT_SCORE).slice(0, 2)) {
  const it = items.find((i) => i.id === s.id)!;
  console.log(`\n== Что вышло: ${it.title}`);
  show(await writeNews(ask, it, await readDetails(fetch, it)));
}
console.log("\n== Что можно собрать");
show(await writeIdea(ask, IDEAS[0]!.topic));
const first = (await listPosts({ DB: makeD1().d1 } as unknown as Env, ["draft"], 10)).find((p) => p.source_url)!;
for (const words of ["А что такое Lovable? Я не знаю, и люди не поймут.", "Убери последний абзац и заголовок сделай короче", "поставь картинку"]) {
  const r = await rewritePost(ask, first, words, "", null, "есть");
  usd += r.usd;
  console.log(`\n== Правка: ${words}\n${r.title}\n\n${r.body}\n[ссылка: ${r.source}, ответ Mi: ${r.note || "нет"}, замечания: ${r.warning ?? "нет"}] (${r.usd.toFixed(3)} $)`);
}
console.log(`\nВсего: ${usd.toFixed(3)} $`);
