/**
 * Проба на настоящих лентах и с настоящей нейросетью (Actions → News check, или `node apps/news/test/live.ts`). Без
 * ключа проверяет только ленты. В Telegram ничего не отправляет.
 */
import type { Env } from "../src/env.ts";
import { IDEAS } from "../src/ideas.ts";
import { claude } from "../src/llm.ts";
import { readAll, readDetails, SOURCES } from "../src/sources.ts";
import { FIT_SCORE, pickNews, rewriteOpinion, rewriteText, writeIdea, writeNews, type Written } from "../src/write.ts";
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
  console.log("skip" in w ? `ПРОПУСК: ${w.skip}` : `\n${w.draft.title}\n(на картинке: ${w.draft.cover ?? "весь заголовок"})\n\n${w.draft.body}\n\nМНЕНИЕ: ${w.draft.opinion}\n\n${w.draft.tags}\n${w.draft.sourceLabel ?? ""} ${w.draft.sourceUrl ?? ""}\n[${w.draft.title.length + w.draft.body.length} знаков, замечания: ${w.draft.warning ?? "нет"}]`);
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
for (const words of ["Заголовок сделай короче и убери тег про сервис", "напиши что я думаю, что это рано"]) {
  const r = await rewriteText(ask, first, words, "", null, "есть");
  usd += r.usd;
  console.log(`\n== Изменить текст: ${words}\n${r.title}\n(на картинке: ${r.cover})\n\n${r.body}\n\n${r.tags}\n[ссылка: ${r.source}, ответ Mi: ${r.note || "нет"}, замечания: ${r.warning ?? "нет"}] (${r.usd.toFixed(3)} $)`);
}
for (const words of ["я думаю ну э что приложение это хорошо но сначала надо просто бота сделать потому что бота никто ставить не будет он и так в телеграме", "другое мнение дай"]) {
  const r = await rewriteOpinion(ask, first, words, "", null);
  usd += r.usd;
  console.log(`\n== Экспертное мнение: ${words}\n${r.opinion}\n[ответ Mi: ${r.note || "нет"}, замечания: ${r.warning ?? "нет"}] (${r.usd.toFixed(3)} $)`);
}
console.log(`\nВсего: ${usd.toFixed(3)} $`);
