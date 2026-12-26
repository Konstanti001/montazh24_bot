import { z } from "zod";
import { MotionSettingsSchema } from "./motion.ts";
import { STOCK_SOURCE_IDS } from "./stock.ts";
import { AnimTimes, CaptionStyles, LabelStyleSchema, LineBox, FONT_IDS, FontIdSchema, NEUTRAL_FX, ReciterStyleSchema, DecoStyleSchema, TEXT_ANIMS, TextFxSchema, TitleStyleSchema, TranslationStyleSchema } from "./fonts.ts";
import { QuranZonesSchema } from "./zones.ts";

/**
 * Brandbook = the editing style of a video, as strict JSON.
 * Every field has a fixed range or a closed list of values, so nothing a user
 * or an LLM writes can reach FFmpeg as free text (except subtitle/title text,
 * which only ever goes into an .ass file after escaping).
 */

/** Subtitle fonts: see fonts.ts. */
export const FONTS = FONT_IDS;
/** "mine" = a track from the user's own collection (audio.music.myTrackId says which one). */
export const MUSIC_TRACKS = ["none", "lofi-01", "upbeat-01", "cinematic-01", "corporate-01", "mine"] as const;
/** Longest music segment a user can pick, in seconds. */
export const MAX_MUSIC_SEC = 1200;

const hexColor = z.string().regex(/^#[0-9A-Fa-f]{6}$/, "color must look like #RRGGBB");

export const CutsSchema = z.object({
  /** Remove pauses at all. */
  removePauses: z.boolean().default(true),
  /**
   * How pauses are found. words: gaps between recognised words (works with street noise, wind, music);
   * volume: stretches where the sound is quieter than silenceThresholdDb (only works in a quiet room).
   */
  method: z.enum(["words", "volume"]).default("words"),
  /** Audio quieter than this counts as silence. */
  silenceThresholdDb: z.number().int().min(-60).max(-20).default(-35),
  /** Only pauses longer than this are cut. */
  minPauseMs: z.number().int().min(150).max(3000).default(400),
  /** Silence kept on each side of a cut so speech is not clipped. */
  keepPaddingMs: z.number().int().min(0).max(500).default(80),
  zoom: z
    .object({
      /** none: static frame; punch: jump in/out every N sec; push: slow push-in restarting every N sec */
      mode: z.enum(["none", "punch", "push"]).default("punch"),
      to: z.number().min(1).max(1.3).default(1.08),
      everySec: z.number().min(1).max(20).default(4),
    })
    .default({ mode: "punch", to: 1.08, everySec: 4 }),
});

export const SubtitlesSchema = z.object({
  enabled: z.boolean().default(true),
  /** The main line (the words of the speech) is drawn. Off with `enabled` on: only the translation shows. */
  mainOn: z.boolean().default(true),
  /** Which ready-made text look it started from ("" = by hand). */
  styleId: z.string().max(40).default(""),
  font: FontIdSchema.default("Montserrat ExtraBold"),
  /** For Arabic words when the main font has no Arabic letters. */
  arabicFont: FontIdSchema.default("Amiri Bold"),
  sizePx: z.number().int().min(36).max(140).default(76),
  color: hexColor.default("#FFFFFF"),
  activeWordColor: hexColor.default("#FFE600"),
  outlineColor: hexColor.default("#000000"),
  outlinePx: z.number().min(0).max(12).default(6),
  shadow: z.boolean().default(true),
  /** Vertical position of the subtitle baseline, 0 = top, 1 = bottom. */
  positionY: z.number().min(0.1).max(0.95).default(0.72),
  /** Horizontal middle of the text, 0 = left edge, 1 = right edge. */
  positionX: z.number().min(0.1).max(0.9).default(0.5),
  wordsOnScreen: z.number().int().min(1).max(4).default(2),
  uppercase: z.boolean().default(true),
  /** Slightly enlarge the active word. */
  popActiveWord: z.boolean().default(true),
  /** How each new group of words appears. */
  anim: z.enum(TEXT_ANIMS).default("none"),
  ...AnimTimes,
  ...LineBox,
  /** Shadow offset, glow, plate, slant, rotation, 3D, letter spacing and width. */
  fx: TextFxSchema.default(NEUTRAL_FX),
  /** Look of the translation line. */
  translation: TranslationStyleSchema.default(TranslationStyleSchema.parse({})),
  /** The title layer: its own look and place, or (by default) the look of the main line. */
  title: TitleStyleSchema.default(TitleStyleSchema.parse({})),
  /** The small surah and ayah label of a Quran reel. */
  label: LabelStyleSchema.default(LabelStyleSchema.parse({})),
  /** The reciter's name over a Quran reel. */
  reciter: ReciterStyleSchema.default(ReciterStyleSchema.parse({})),
  /** «Тема», the ayah number's sign and the source line, when they have a look of their own (Mi 2026-12-26). */
  ...CaptionStyles,
  /** Lines, cinema bars and a card behind the text (Quran looks). */
  deco: DecoStyleSchema.default(DecoStyleSchema.parse({})),
  /**
   * The ayah number's sign: the mushaf's own ornament (KFGQPC HAFS, Mi 2026-12-13 default), our round ring, or the
   * ornament of Scheherazade New with the number inside («узор», Mi 2026-12-16).
   */
  numMark: z.enum(["mushaf", "ring", "rosette"]).default("mushaf"),
  /** Which layer's look the title and the small label take (a Quran reel whose first line took the Arabic look: "translation"). */
  headLook: z.enum(["main", "translation"]).default("main"),
  /**
   * Единый экран Корана (Mi 2026-12-18): куда человек перенёс подписи кадра (зоны, см. zones.ts) и на сколько сдвинул
   * блок аята с переводом от его места (доля высоты кадра, плюс — вниз). Без них кадр раскладывается как раньше.
   */
  zones: QuranZonesSchema.optional(),
  blockDy: z.number().min(-0.5).max(0.5).optional(),
});

export const AudioSchema = z.object({
  voiceLoudnessLufs: z.number().min(-24).max(-9).default(-14),
  /** Clean up the voice: cut rumble and hiss, reduce steady noise. */
  cleanVoice: z.boolean().default(false),
  music: z
    .object({
      trackId: z.enum(MUSIC_TRACKS).default("none"),
      /** With trackId "mine": which track of the user's collection. Missing = the old single track. */
      myTrackId: z.string().regex(/^[0-9a-f-]{36}$/).optional(),
      /** ducking: music dips under speech; fixed: constant level */
      mode: z.enum(["ducking", "fixed"]).default("ducking"),
      levelLufs: z.number().min(-40).max(-14).default(-26),
      /** Music starts from this second of the track. */
      startSec: z.number().min(0).max(MAX_MUSIC_SEC).default(0),
      /** Music stops at this second of the track; 0 = play to the end and loop. */
      endSec: z.number().min(0).max(MAX_MUSIC_SEC).default(0),
    })
    .refine((m) => m.endSec === 0 || m.endSec - m.startSec >= 1, { message: "music end must be at least 1 s after start", path: ["endSec"] })
    .default({ trackId: "none", mode: "ducking", levelLufs: -26, startSec: 0, endSec: 0 }),
});

export const LOGO_CUTS = ["none", "bg", "mark"] as const;
export const LOGO_SHAPES = ["none", "rounded", "circle"] as const;
export const LOGO_PLATES = ["none", "white", "dark", "glass"] as const;
export const LOGO_FRAMES = ["none", "white", "gold", "dark"] as const;
/** Room for the shadow on each side of the logo picture, as a part of the logo's width (the same number in logostyle.js). */
export const LOGO_SHADOW_PAD = 0.12;
/** How much wider than the logo its picture is: the shadow needs room around it. */
export const logoPad = (l: { shadow?: boolean }): number => (l.shadow ? LOGO_SHADOW_PAD : 0);

/** The user's logo over the video. Also the saved «Настройки → Логотип» (users.logo_prefs). */
export const LogoSchema = z.object({
  enabled: z.boolean().default(false),
  corner: z.enum(["topLeft", "topRight", "bottomLeft", "bottomRight"]).default("topRight"),
  opacity: z.number().min(0.1).max(1).default(0.85),
  widthPx: z.number().int().min(60).max(400).default(180),
  /** A place set by hand in the style editor: the logo's middle as parts of the frame. Absent = the corner. */
  x: z.number().min(0).max(1).optional(),
  y: z.number().min(0).max(1).optional(),
  // The look of the logo, chosen in the style editor. The Mini App draws it into the picture the video takes
  // (the uploaded original is kept beside it), so these fields only remember the choice; `shadow` also widens the picture.
  /** "bg": the background around the sign is removed; "mark": only the sign itself stays. */
  cut: z.enum(LOGO_CUTS).optional(),
  /** One colour for the sign («Только знак»); "" or absent = its own colours. */
  tint: z.union([z.literal(""), z.string().regex(/^#[0-9a-fA-F]{6}$/)]).optional(),
  shape: z.enum(LOGO_SHAPES).optional(),
  plate: z.enum(LOGO_PLATES).optional(),
  frame: z.enum(LOGO_FRAMES).optional(),
  shadow: z.boolean().optional(),
});
export type LogoPrefs = z.infer<typeof LogoSchema>;

/** Saved logo settings; anything broken or missing falls back to «off, top right». `strict` throws instead. */
export function parseLogoPrefs(raw: unknown, strict = false): LogoPrefs {
  const r = LogoSchema.safeParse(raw ?? {});
  if (r.success) return r.data;
  if (strict) throw new BrandbookError(r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  return LogoSchema.parse({});
}

export const OverlaySchema = z.object({
  logo: LogoSchema.default({ enabled: false, corner: "topRight", opacity: 0.85, widthPx: 180 }),
  titleCard: z
    .object({
      text: z.string().max(80).default(""),
      durationSec: z.number().min(0.5).max(6).default(2),
    })
    .default({ text: "", durationSec: 2 }),
});

export const COLOR_LOOKS = ["none", "warm", "cool", "cinema", "vivid", "bw", "vintage"] as const;
export const TRANSITIONS = ["none", "zoom", "flash"] as const;
export const BACKGROUNDS = ["none", "blur", "color"] as const;

export const LookSchema = z.object({
  /** Ready-made colour grade. */
  color: z.enum(COLOR_LOOKS).default("none"),
  /** Even out brightness and contrast automatically. */
  autoLight: z.boolean().default(false),
  /** What happens where a pause was cut: a short zoom-in or a light flash. */
  transitions: z.enum(TRANSITIONS).default("none"),
  /** Soften skin texture and add a little light. */
  face: z.boolean().default(false),
  /** Background behind the person: blurred or one colour (needs a person in frame). */
  background: z.enum(BACKGROUNDS).default("none"),
  backgroundColor: hexColor.default("#1E1E1E"),
});

/** Trial extras. */
export const ExtrasSchema = z.object({
  /** Emoji over key words, picked by the model from a fixed list. */
  emoji: z.boolean().default(false),
  /** Sound effects: a whoosh on transitions, a pop on emoji. */
  sfx: z.boolean().default(false),
  /** Short stock video inserts that match what is said. */
  broll: z.boolean().default(false),
  /** Where the inserts come from: Pixabay, Pexels or both in turn. */
  brollSource: z.enum(STOCK_SOURCE_IDS).default("pixabay"),
});

/** Ready-made voices (OpenAI text-to-speech), as in Firdaws. */
export const VOICES = ["none", "onyx", "echo", "fable", "nova", "coral", "shimmer"] as const;

/** Speech language and a second subtitle line with a translation. */
export const SpeechSchema = z.object({
  /** Language of the speech; "auto" lets speech recognition detect it. */
  language: z.enum(["auto", "ru", "ar", "en"]).default("ru"),
  translate: z.boolean().default(false),
  /** Language of the translation line; "auto": Russian goes to Arabic, Arabic and English go to Russian. */
  translateTo: z.enum(["auto", "ru", "ar", "en"]).default("auto"),
  /** Voice-over of the translation with a ready-made voice; the speaker's own voice is turned down. */
  voice: z.enum(VOICES).default("none"),
});

/** Frame shapes and their size in pixels. The short side is always 1080, so text sizes fit every shape. */
export const FORMATS = {
  "9:16": [1080, 1920],
  "1:1": [1080, 1080],
  "4:5": [1080, 1350],
  "3:4": [1080, 1440],
  "16:9": [1920, 1080],
} as const;
export type FrameFormat = keyof typeof FORMATS;
export const FORMAT_IDS = Object.keys(FORMATS) as [FrameFormat, ...FrameFormat[]];

export const BrandbookSchema = z.object({
  version: z.literal(1).default(1),
  name: z.string().min(1).max(60).default("Мой стиль"),
  /** Shape of the finished video; the picture is cropped to fill it. */
  format: z.enum(FORMAT_IDS).default("9:16"),
  /** The end blends softly into the first frame, for videos that play in a loop (Reels, Shorts, TikTok). */
  loop: z.boolean().default(false),
  cuts: CutsSchema.default(CutsSchema.parse({})),
  subtitles: SubtitlesSchema.default(SubtitlesSchema.parse({})),
  audio: AudioSchema.default(AudioSchema.parse({})),
  overlay: OverlaySchema.default(OverlaySchema.parse({})),
  look: LookSchema.default(LookSchema.parse({})),
  extras: ExtrasSchema.default(ExtrasSchema.parse({})),
  speech: SpeechSchema.default(SpeechSchema.parse({})),
  /** Motion graphics over the video (cards, numbers, lists), drawn from ready-made templates. */
  motion: MotionSettingsSchema.default(MotionSettingsSchema.parse({})),
});

export type Brandbook = z.infer<typeof BrandbookSchema>;

/** Width and height of the finished video. */
export function frameSize(b: Pick<Brandbook, "format">): { w: number; h: number } {
  const [w, h] = FORMATS[b.format] ?? FORMATS["9:16"];
  return { w, h };
}

/** Parse anything (preset, user JSON, LLM output) into a valid brandbook or throw a readable error. */
export function parseBrandbook(input: unknown): Brandbook {
  const r = BrandbookSchema.safeParse(input);
  if (!r.success) {
    const msg = r.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`).join("; ");
    throw new BrandbookError(msg);
  }
  return r.data;
}

export class BrandbookError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BrandbookError";
  }
}

/** Deep-merge a partial patch onto a brandbook, then validate. */
export function patchBrandbook(base: Brandbook, patch: unknown): Brandbook {
  return parseBrandbook(deepMerge(base, patch));
}

function deepMerge(a: unknown, b: unknown): unknown {
  if (isPlainObject(a) && isPlainObject(b)) {
    const out: Record<string, unknown> = { ...a };
    for (const [k, v] of Object.entries(b)) {
      if (k === "__proto__" || k === "constructor" || k === "prototype") continue;
      out[k] = k in out ? deepMerge(out[k], v) : v;
    }
    return out;
  }
  return b === undefined ? a : b;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
