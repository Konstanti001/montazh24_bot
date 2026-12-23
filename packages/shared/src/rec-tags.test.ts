import { test } from "node:test";
import assert from "node:assert/strict";
import { bannedMedia, ourRecTitle } from "./rec-tags.ts";

test("our title of a recording is its surah and ayahs", () => {
  assert.equal(ourRecTitle([{ surah: 9, from: 128, to: 129 }]), "Ат-Тауба 128–129");
  assert.equal(ourRecTitle([{ surah: 1, from: 1, to: 7 }, { surah: 2, from: 255, to: 255 }]), "Аль-Фатиха 1–7 · Аль-Бакара 255");
  assert.equal(ourRecTitle([]), "");
});

test("labels of banned media are found with any spelling of alef, vowel marks and separators", () => {
  for (const t of ["تلاوات للمجاهدين - الدولة الإسلامية", "مؤسسة صرح الخلافة", "تلاوة لأحد المجاهدين", "الدَّوْلَة_الاسلامية", "القارئ المجاهد فايح الحارثي", "Usama Bin-Laden.mp3", "ختمة الصادرة عن أجناد", "ИГИЛ", "Чтец из ДАИШ", "داعش"]) assert.equal(bannedMedia(t), true, t);
});

test("ordinary recordings pass: surah al-Furqan, 4:95, the name Mujahid, well-known reciters", () => {
  for (const t of ["سورة الفرقان", "فضل الله المجاهدين على القاعدين", "مجاهد", "مشاري راشد العفاسي", "Mishary Alafasy", "Аль-Фуркан 10–20", "إذاعة القرآن الكريم", "", null, undefined]) assert.equal(bannedMedia(t), false, String(t));
});
