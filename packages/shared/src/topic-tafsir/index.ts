// Собрано scripts/topic-tafsir.ts
import type { TopicText } from "../topic-tafsir.ts";
import { TEXTS as S78 } from "./78.ts";
import { TEXTS as S79 } from "./79.ts";
import { TEXTS as S80 } from "./80.ts";
import { TEXTS as S81 } from "./81.ts";
import { TEXTS as S82 } from "./82.ts";
import { TEXTS as S83 } from "./83.ts";
import { TEXTS as S84 } from "./84.ts";
import { TEXTS as S85 } from "./85.ts";
import { TEXTS as S86 } from "./86.ts";
import { TEXTS as S87 } from "./87.ts";
import { TEXTS as S94 } from "./94.ts";
import { TEXTS as S101 } from "./101.ts";

export const TOPIC_TEXTS: Record<string, TopicText> = Object.fromEntries([...S78, ...S79, ...S80, ...S81, ...S82, ...S83, ...S84, ...S85, ...S86, ...S87, ...S94, ...S101].map((t) => [`${t.surah}:${t.from}-${t.to}`, t]));
