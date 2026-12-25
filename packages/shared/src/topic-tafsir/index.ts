// Собрано scripts/topic-tafsir.ts
import type { TopicText } from "../topic-tafsir.ts";
import { TEXTS as S78 } from "./78.ts";
import { TEXTS as S79 } from "./79.ts";
import { TEXTS as S81 } from "./81.ts";
import { TEXTS as S84 } from "./84.ts";
import { TEXTS as S94 } from "./94.ts";
import { TEXTS as S100 } from "./100.ts";
import { TEXTS as S101 } from "./101.ts";
import { TEXTS as S102 } from "./102.ts";
import { TEXTS as S103 } from "./103.ts";
import { TEXTS as S104 } from "./104.ts";
import { TEXTS as S105 } from "./105.ts";
import { TEXTS as S106 } from "./106.ts";
import { TEXTS as S107 } from "./107.ts";
import { TEXTS as S108 } from "./108.ts";
import { TEXTS as S109 } from "./109.ts";
import { TEXTS as S110 } from "./110.ts";
import { TEXTS as S111 } from "./111.ts";
import { TEXTS as S112 } from "./112.ts";
import { TEXTS as S113 } from "./113.ts";
import { TEXTS as S114 } from "./114.ts";

export const TOPIC_TEXTS: Record<string, TopicText> = Object.fromEntries([...S78, ...S79, ...S81, ...S84, ...S94, ...S100, ...S101, ...S102, ...S103, ...S104, ...S105, ...S106, ...S107, ...S108, ...S109, ...S110, ...S111, ...S112, ...S113, ...S114].map((t) => [`${t.surah}:${t.from}-${t.to}`, t]));
