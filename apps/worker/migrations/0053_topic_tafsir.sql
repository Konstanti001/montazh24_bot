-- «Тафсир» в описании роликов «Коран по темам» (Mi 2026-12-25). Текст темы, который написал ИИ (text), и слова владельца
-- (own; пустая строка — под этим роликом тафсира нет). Ключ — аяты темы, а не ролик: текст можно посмотреть и поправить
-- до сборки, и он тот же, пока ролик не вышел. Наши готовые тексты лежат в коде (packages/shared/src/topic-tafsir).
CREATE TABLE IF NOT EXISTS factory_tafsir (
  cycle_id TEXT NOT NULL,
  surah INTEGER NOT NULL,
  ayah_from INTEGER NOT NULL,
  ayah_to INTEGER NOT NULL,
  -- Ступень лесенки, текст и места, на которых он стоит: [{k, book, ru, ar}].
  step TEXT,
  text TEXT,
  sources TEXT,
  -- Почему ступени выше не подошли: [{step, why}].
  passed TEXT,
  own TEXT,
  -- Чем написан (tafsirSig): другое значение — настройки с тех пор поменялись.
  sig TEXT,
  -- ИИ за работой: reading | writing | checking; не вышло — failed, причина в error; иначе NULL.
  state TEXT,
  error TEXT,
  -- Сколько стоил, в долларах.
  cost REAL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (cycle_id, surah, ayah_from, ayah_to)
);

-- Вставка {тафсир} теперь сам тафсир, а строка «По тафсирам: …» — {книги}. Свои шаблоны получают обе: тафсир встаёт после
-- мысли ролика, как в исходном шаблоне, а без неё — первым.
UPDATE publish_settings SET template = replace(template, '{тафсир}', '{книги}') WHERE template IS NOT NULL;
UPDATE publish_settings SET template = CASE WHEN instr(template, '{мысль}') > 0
    THEN replace(template, '{мысль}', '{мысль}' || char(10) || char(10) || '{тафсир}') ELSE '{тафсир}' || char(10) || char(10) || template END
  WHERE template IS NOT NULL AND length(template) < 880;
UPDATE factory_cycles SET settings = json_set(settings, '$.post.text', replace(json_extract(settings, '$.post.text'), '{тафсир}', '{книги}'))
  WHERE json_extract(settings, '$.post.text') IS NOT NULL;
UPDATE factory_cycles SET settings = json_set(settings, '$.post.text', CASE WHEN instr(json_extract(settings, '$.post.text'), '{мысль}') > 0
    THEN replace(json_extract(settings, '$.post.text'), '{мысль}', '{мысль}' || char(10) || char(10) || '{тафсир}') ELSE '{тафсир}' || char(10) || char(10) || json_extract(settings, '$.post.text') END)
  WHERE json_extract(settings, '$.post.text') IS NOT NULL AND length(json_extract(settings, '$.post.text')) < 880;
