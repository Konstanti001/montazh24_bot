// Порядок в инструкциях для ассистентов: AGENTS.md короткий, правила по темам лежат в
// .claude/rules, у каждого есть paths:, и каждый путь находит настоящие файлы.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = new URL("..", import.meta.url).pathname;
const read = (p) => readFileSync(join(root, p), "utf8");
const SKIP = new Set([".git", "node_modules", "out"]);

function walk(dir, acc = []) {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, acc);
    else acc.push(relative(root, full));
  }
  return acc;
}
const files = walk(root);

function globToRegExp(glob) {
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") { re += ".*"; i++; if (glob[i + 1] === "/") i++; }
    else if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${re}$`);
}

function frontmatterPaths(text) {
  const m = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!m) return null;
  const lines = m[1].split("\n");
  const start = lines.findIndex((l) => /^paths:\s*$/.test(l));
  if (start < 0) return null;
  const out = [];
  for (const l of lines.slice(start + 1)) {
    const item = l.match(/^\s+-\s+"?([^"]+?)"?\s*$/);
    if (!item) break;
    out.push(item[1]);
  }
  return out;
}

const agents = read("AGENTS.md");
const rules = readdirSync(join(root, ".claude/rules")).filter((f) => f.endsWith(".md"));

test("AGENTS.md не длиннее 200 строк", () => {
  assert.ok(agents.split("\n").length <= 200, `строк: ${agents.split("\n").length}`);
});

test("CLAUDE.md подключает AGENTS.md", () => {
  assert.match(read("CLAUDE.md"), /^@AGENTS\.md$/m);
});

test("каждое правило есть в таблице AGENTS.md, и каждая ссылка таблицы ведёт на файл", () => {
  assert.ok(rules.length > 0);
  const rows = agents.split("\n").filter((l) => l.startsWith("|"));
  for (const f of rules) {
    assert.ok(rows.some((r) => r.includes(`\`.claude/rules/${f}\``)), `нет строки в таблице для ${f}`);
  }
  for (const r of rows) {
    for (const [, p] of r.matchAll(/`(\.claude\/[^`]+)`/g)) assert.ok(existsSync(join(root, p)), `нет файла ${p}`);
  }
});

for (const f of rules) {
  test(`правило ${f}: есть paths:, и каждый путь находит файлы`, () => {
    const text = read(`.claude/rules/${f}`);
    const paths = frontmatterPaths(text);
    assert.ok(paths && paths.length > 0, "нет списка paths: в начале файла");
    for (const p of paths) {
      const re = globToRegExp(p);
      assert.ok(files.some((x) => re.test(x)), `путь ${p} не находит ни одного файла`);
    }
    for (const [, other] of text.matchAll(/`([a-z-]+\.md)`/g)) {
      if (other === "README.md") continue;
      assert.ok(rules.includes(other), `ссылка на несуществующее правило ${other}`);
    }
  });
}

test("пути к файлам репозитория в AGENTS.md существуют", () => {
  const refs = [...agents.matchAll(/`((?:apps|packages|media-engine|scripts|docs|tests|\.github|\.claude)\/[^`*<]+?)`/g)].map((m) => m[1]);
  for (const p of refs) {
    const clean = p.replace(/\/$/, "");
    assert.ok(existsSync(join(root, clean)), `нет пути ${p}`);
  }
});

test("у каждого навыка есть описание и ссылка на правила", () => {
  const dir = join(root, ".claude/skills");
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const text = read(`.claude/skills/${name}/SKILL.md`);
    assert.match(text, /^---\n[\s\S]*?description: .+\n[\s\S]*?---\n/, `${name}: нет description`);
    assert.match(text, /AGENTS\.md|\.claude\/rules\//, `${name}: нет ссылки на правила`);
  }
});
