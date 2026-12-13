// Кусок «в одну строку» для каждого аята Корана (как его режет приложение), для проверки размера аята в видах.
// node scripts/quran-line-fit/pieces.ts /tmp/q  → /tmp/q/pieces.json (нужна сеть к api.alquran.cloud;
// в облачной сессии: NODE_USE_ENV_PROXY=1 NODE_EXTRA_CA_CERTS=/root/.ccr/ca-bundle.crt). Дальше fit.py.
import { mkdirSync, writeFileSync } from "node:fs";
import { mushafText, splitAyah, stripBasmala } from "../../packages/shared/src/index.ts";
const out = process.argv[2] ?? "/tmp/quran-line-fit";
mkdirSync(out, { recursive: true });
const get = async (ed: string) => (await (await fetch(`https://api.alquran.cloud/v1/quran/${ed}`)).json()).data.surahs;
const [ar, tr] = await Promise.all([get("quran-uthmani"), get("ru.kuliev")]);
const pieces: { key: string; ar: string; last: boolean; n: number }[] = [];
ar.forEach((s: any, si: number) => s.ayahs.forEach((a: any, i: number) => {
  const key = `${si + 1}:${a.numberInSurah}`;
  const sp = splitAyah(stripBasmala(a.text, si + 1, a.numberInSurah), tr[si].ayahs[i].text, undefined, key, "lines");
  sp.ar.forEach((p, k) => pieces.push({ key, ar: p.split(/\s+/).map(mushafText).join(" "), last: k === sp.ar.length - 1, n: a.numberInSurah }));
}));
writeFileSync(`${out}/pieces.json`, JSON.stringify(pieces));
console.log(`${pieces.length} pieces → ${out}/pieces.json`);
