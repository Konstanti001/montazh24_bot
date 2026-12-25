import { test } from "node:test";
import assert from "node:assert/strict";
import { mushafLine, FACTORY_LOGO, FACTORY_QURAN_STYLE, FACTORY_STYLE, LogoSchema, TextStyleSchema, ayahIsMain, titleAnimOf, trAnimOf } from "./index.ts";

test("стандартный вид нового пользователя: YouTube, фраза плавно появляется и гаснет", () => {
  assert.deepEqual(TextStyleSchema.parse(FACTORY_STYLE), FACTORY_STYLE, "проходит проверку схемой как есть");
  assert.equal(FACTORY_STYLE.styleId, "youtube");
  assert.equal(FACTORY_STYLE.anim, "fade");
  assert.ok((FACTORY_STYLE.animOutMs ?? 0) > 0);
  assert.equal(trAnimOf(FACTORY_STYLE).anim, "fade");
  // The schema's own defaults stay as they were: styles saved earlier read the same.
  assert.equal(TextStyleSchema.parse({}).anim, "none");
});

test("стандартный стиль Корана: аят главный, перевод ниже своим слоем, заголовок сверху, все слои плавно появляются и гаснут", () => {
  const s = FACTORY_QURAN_STYLE;
  assert.deepEqual(TextStyleSchema.parse(s), s);
  assert.ok(ayahIsMain(s));
  assert.equal(s.font, "Amiri Quran Regular");
  assert.equal(s.translation.place, "free");
  assert.ok(s.translation.positionY > s.positionY, "перевод ниже аята");
  for (const a of [s, trAnimOf(s), titleAnimOf(s.title)!]) {
    assert.equal(a.anim, "fade");
    assert.ok(a.animMs! >= 200 && a.animMs! <= 500, "появление 200–500 мс");
    assert.ok(a.animOutMs! > 0 && a.animOutMs! < a.animMs!, "затухание короче появления");
  }
  // Top to bottom: the logo, the title, the text; the lower quarter of the frame stays empty.
  assert.ok(FACTORY_LOGO.y < s.title.positionY && s.title.positionY < s.positionY && s.positionY <= 0.75);
  assert.equal(s.title.uppercase, true);
  assert.ok(s.title.sizePx < s.translation.sizePx && s.translation.sizePx < s.sizePx);
  assert.equal(LogoSchema.parse(FACTORY_LOGO).enabled, false, "логотип выключен, пока его не загрузили");
});

test("Коран: готовые виды «как на образце» — полные стили на открытых шрифтах, каждый со своими настройками страницы", async () => {
  const { QURAN_PIN_LOOKS, pinLook, TextStyleSchema, fontInfo } = await import("./index.ts");
  assert.ok(QURAN_PIN_LOOKS.length >= 6);
  for (const l of QURAN_PIN_LOOKS) {
    assert.ok(TextStyleSchema.safeParse(l.style).success, l.id);
    for (const f of [l.style.font, l.style.translation.font, l.style.reciter.font]) if (f !== "auto") assert.ok(fontInfo(f), f);
    assert.equal(pinLook(`pin:${l.id}`), l);
  }
  assert.equal(pinLook("std"), undefined);
});

test("аяты шрифтом мусхафа: номера в скобках становятся его знаками, буквы те же", () => {
  assert.equal(mushafLine("نَبَؤٌا۟ عَظِيمٌ (٦٧) أَنتُمْ (٦٨)"), "نَبَؤٌا۠ عَظِيمٌ\u00A0٦٧ أَنتُمْ\u00A0٦٨");
  assert.equal(mushafLine("عَارِضٌ مُّمْطِرُنَا"), "عَارِضٌ مُّمْطِرُنَا");
});
