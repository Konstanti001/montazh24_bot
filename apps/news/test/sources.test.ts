import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFeed, parseRss, plain, readAll, readDetails, SOURCES } from "../src/sources.ts";

const NOW = Date.parse("2026-12-24T08:00:00Z");
const rss = (items: string) => `<?xml version="1.0"?><rss><channel><title>t</title>${items}</channel></rss>`;

test("RSS: заголовок и текст из CDATA и из экранированного HTML, без даты новость не берём", () => {
  const got = parseRss(rss(`<item><title><![CDATA[A & B]]></title><link>https://x.dev/a?x=1&amp;y=2</link><guid>1</guid><pubDate>Tue, 22 Dec 2026 00:00:00 GMT</pubDate><description>&lt;p&gt;Hi &amp;amp; bye&lt;/p&gt;</description></item>
    <item><title>No date</title><link>https://x.dev/b</link></item>`));
  assert.equal(got.length, 1);
  assert.equal(got[0]!.title, "A & B");
  assert.equal(got[0]!.url, "https://x.dev/a?x=1&y=2");
  assert.equal(plain(got[0]!.html), "Hi & bye");
});

test("Lovable: новость дня делится на отдельные, ссылки только на свой сайт", async () => {
  const body = rss(`<item><title>Dec 17, 2026</title><link>https://docs.lovable.dev/changelog#dec-17-2026</link><guid>g</guid><pubDate>Thu, 17 Dec 2026 10:00:00 GMT</pubDate>
    <content:encoded><![CDATA[<h3>Build native apps</h3><p>In beta. <a href="https://docs.lovable.dev/features/mobile-apps#start">Docs</a> <a href="https://evil.example/x">x</a></p><h3>Azure</h3><p>Sync</p>]]></content:encoded></item>`);
  const got = await parseFeed("lovable", body, SOURCES.lovable.feed, NOW);
  assert.deepEqual(got.map((i) => i.title), ["Build native apps", "Azure"]);
  assert.deepEqual(got[0]!.links, ["https://docs.lovable.dev/features/mobile-apps"]);
  assert.notEqual(got[0]!.id, got[1]!.id);
  assert.equal((await parseFeed("lovable", body, SOURCES.lovable.feed, NOW))[0]!.id, got[0]!.id, "номер новости не меняется от запуска к запуску");
});

test("Старше двух недель не берём", async () => {
  const it = (d: string) => `<item><title>${d}</title><link>https://openai.com/${d}</link><pubDate>${new Date(d).toUTCString()}</pubDate><description>x</description></item>`;
  const got = await parseFeed("openai", rss(it("2026-12-20") + it("2026-12-09")), SOURCES.openai.feed, NOW);
  assert.deepEqual(got.map((i) => i.title), ["2026-12-20"]);
});

test("Telegram: дата, версия и список изменений", async () => {
  const md = "# Bot API changelog\n\n### 2026\n\n#### December 20, 2026\n\n**Bot API 10.6**\n\n- Added [widgets](/bots/widgets.md) for *bots*.\n\n#### November 9, 2026\n\n**Bot API 10.4**\n\n- old\n";
  const got = await parseFeed("telegram", md, SOURCES.telegram.feed, NOW);
  assert.equal(got.length, 1);
  assert.equal(got[0]!.title, "Bot API 10.6");
  assert.equal(got[0]!.url, "https://core.telegram.org/bots/api-changelog#december-20-2026");
  assert.deepEqual(got[0]!.links, ["https://core.telegram.org/bots/widgets.md"]);
  assert.match(got[0]!.text, /^- Added widgets for|Bot API 10\.6\n+- Added widgets/);
});

test("Replit: страница недели, каждая новость со своим адресом", async () => {
  const md = "---\nx: 1\n---\n\n# December 18, 2026\n\n## Platform\n\n### Dictate anywhere\n\nIn beta. See [docs](https://docs.replit.com/voice.md).\n\n### New themes\n\nText\n";
  const got = await parseFeed("replit", md, "https://docs.replit.com/updates/2026/12/18/changelog.md", NOW);
  assert.deepEqual(got.map((i) => i.url), ["https://docs.replit.com/updates/2026/12/18/changelog#dictate-anywhere", "https://docs.replit.com/updates/2026/12/18/changelog#new-themes"]);
  assert.equal(new Date(got[0]!.publishedAt).toISOString().slice(0, 10), "2026-12-18");
});

test("Одна лента не открылась: остальные читаются, причина видна", async () => {
  const { items, errors } = await readAll(async (url) => url.includes("openai")
    ? new Response(rss(`<item><title>T</title><link>https://openai.com/a</link><pubDate>Tue, 22 Dec 2026 00:00:00 GMT</pubDate></item>`))
    : new Response("no", { status: 503 }), NOW);
  assert.equal(items.length, 1);
  assert.equal(errors.length, Object.keys(SOURCES).length - 1);
  assert.match(errors[0]!, /503/);
});

test("Подробности: только тот же сайт, текстовая копия страницы, прежние новости отрезаны", async () => {
  const asked: string[] = [];
  const page = "<main><nav>menu</nav><h1>New</h1><p>" + "Long text. ".repeat(40) + "</p><h2>Earlier updates</h2><p>Old thing</p></main>";
  const fetcher = async (url: string) => {
    asked.push(url);
    return new Response(url.endsWith(".md") ? "---\na: b\n---\n# Doc\n" + "Costs $99 a year. ".repeat(20) : page, { headers: { "content-type": url.endsWith(".md") ? "text/markdown" : "text/html" } });
  };
  const lov = await readDetails(fetcher, { source: "lovable", url: "https://docs.lovable.dev/changelog#d", text: "short", links: ["https://docs.lovable.dev/features/mobile-apps"] });
  assert.equal(asked.pop(), "https://docs.lovable.dev/features/mobile-apps.md");
  assert.match(lov!.text, /Costs \$99/);
  const cl = await readDetails(fetcher, { source: "claude", url: "https://claude.com/changelog/x", text: "", links: [] });
  assert.match(cl!.text, /Long text/);
  assert.doesNotMatch(cl!.text, /Old thing|menu/);
  asked.length = 0;
  assert.equal(await readDetails(fetcher, { source: "claude", url: "https://claude.com/changelog#x", text: "", links: ["https://evil.example/"] }), null);
  assert.deepEqual(asked, []);
});
