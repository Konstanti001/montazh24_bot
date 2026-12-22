-- «Библиотека тафсиров» (Mi 2026-12-22): всё, что бот уже прочитал и перевёл в тафсирах, и русские книги целиком, в
-- одном месте, с метками и поиском без нейросети. Строка = одно место книги.
-- Новая тема (метка) НЕ требует новых колонок: список тем живёт в коде (packages/shared/src/tafsir-themes.ts), связь
-- места с темами — в tafsir_place_themes, прочие приметы (слово, рассказчики, сборники, достоверность) — в marks (JSON).
CREATE TABLE tafsir_places (
  n INTEGER PRIMARY KEY,              -- отпечаток «книга | текст книги» (48 бит): одно место лежит один раз
  origin TEXT NOT NULL,               -- quote: выбрал и перевёл ИИ; place: место, переведённое по кнопке; whole: перевод тафсира целиком; book: русская книга как есть
  book TEXT NOT NULL,
  surah INTEGER NOT NULL,
  ayah INTEGER NOT NULL,
  ayah_to INTEGER NOT NULL,           -- книга объясняет несколько аятов вместе
  pos INTEGER NOT NULL DEFAULT 0,     -- порядок внутри книги
  main TEXT NOT NULL,                 -- главная тема (ключ из PLACE_THEMES)
  marks TEXT NOT NULL DEFAULT '{}',   -- { themes, word, who, refs, grade, ayahs, own, israil }
  ar TEXT,
  ru TEXT NOT NULL,
  src TEXT NOT NULL DEFAULT '',       -- отпечаток текста книги, из которого вырезано место (имя файла в quran-cache/quotes)
  marks_v INTEGER NOT NULL,           -- версия меток (THEMES_V): после правки тем библиотека сама размечает всё заново
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_tafsir_places_ayah ON tafsir_places (surah, ayah);
CREATE INDEX idx_tafsir_places_src ON tafsir_places (src) WHERE src <> '';
CREATE INDEX idx_tafsir_places_marks ON tafsir_places (marks_v);

CREATE TABLE tafsir_place_themes (
  theme TEXT NOT NULL,
  n INTEGER NOT NULL,
  PRIMARY KEY (theme, n)
) WITHOUT ROWID;
CREATE INDEX idx_tafsir_place_themes_n ON tafsir_place_themes (n);

-- Какое чтение ИИ выбрало место: режим и версия наказа («sense/s3»), тема и пояснение, которые ИИ дал в этом чтении.
CREATE TABLE tafsir_picks (
  n INTEGER NOT NULL,
  pass TEXT NOT NULL,
  tag TEXT NOT NULL,
  why TEXT,
  PRIMARY KEY (n, pass)
) WITHOUT ROWID;

-- Что ИИ уже читал: по этому завод решает, читать ли книгу ещё раз, и видно, что книга прочитана, но ничего не нашлось.
CREATE TABLE tafsir_reads (
  key TEXT PRIMARY KEY,               -- файл чтения в общей базе (R2)
  book TEXT NOT NULL,
  surah INTEGER,
  ayah INTEGER,
  src TEXT NOT NULL,
  pass TEXT NOT NULL,
  focus TEXT NOT NULL DEFAULT '',     -- отпечаток темы или вопроса, с которым читали
  found INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_tafsir_reads_src ON tafsir_reads (src, pass);

-- Где остановилось наполнение библиотеки.
CREATE TABLE tafsir_lib_state (k TEXT PRIMARY KEY, v TEXT NOT NULL, updated_at INTEGER NOT NULL);

-- Поиск: основы слов (stemsRu, stemsAr), rowid = n.
CREATE VIRTUAL TABLE tafsir_fts USING fts5(s_ru, s_ar, tokenize='unicode61 remove_diacritics 0');
