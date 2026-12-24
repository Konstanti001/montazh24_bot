-- Ан-Наба: Геенна отдельной темой (просьба Mi 2026-12-24: «если в одной теме две, разбить на две»). Правка руку 518 из
-- 0034–0035 делит его на 1–5, 6–16 и 17–30; дописываем начало с 21-го аята, названия остаются, какие есть (их мог
-- поменять Mi). Если деление уже другое, не трогаем. Остальные руку 30-го джуза — в packages/shared/src/quran-subtopics-ours.ts.
UPDATE quran_subtopic_edits
SET parts = json_insert(parts, '$[#]', json_array(21, 'Геенна для преступивших')), updated_at = 1798072200000
WHERE ruku = 518 AND json_array_length(parts) = 3
  AND json_extract(parts, '$[0][0]') = 1 AND json_extract(parts, '$[1][0]') = 6 AND json_extract(parts, '$[2][0]') = 17;
