// Собрано scripts/topic-tafsir.ts
import type { TopicText } from "../topic-tafsir.ts";
import { TEXTS as S78 } from "./78.ts";
import { TEXTS as S79 } from "./79.ts";
import { TEXTS as S81 } from "./81.ts";
import { TEXTS as S84 } from "./84.ts";
import { TEXTS as S94 } from "./94.ts";
import { TEXTS as S101 } from "./101.ts";

export const TOPIC_TEXTS: Record<string, TopicText> = Object.fromEntries([...S78, ...S79, ...S81, ...S84, ...S94, ...S101].map((t) => [`${t.surah}:${t.from}-${t.to}`, t]));
