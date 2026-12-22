// Собрано scripts/tafsir-read.ts
import type { ReadPlace } from "../tafsir-read.ts";
import { PLACES as S1 } from "./1.ts";
import { PLACES as S73 } from "./73.ts";
import { PLACES as S108 } from "./108.ts";
import { PLACES as S109 } from "./109.ts";
import { PLACES as S110 } from "./110.ts";
import { PLACES as S111 } from "./111.ts";
import { PLACES as S112 } from "./112.ts";
import { PLACES as S113 } from "./113.ts";
import { PLACES as S114 } from "./114.ts";

export const READ_BY_SURAH: Record<number, ReadPlace[]> = { 1: S1, 73: S73, 108: S108, 109: S109, 110: S110, 111: S111, 112: S112, 113: S113, 114: S114 };
