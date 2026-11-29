import { z } from "zod";

/**
 * Motion graphics over the video: a timeline of scenes, each one drawn by a ready-made template.
 * The model never writes code: it only fills this strict JSON, and every value has a fixed range
 * or a closed list, so a scene can always be drawn.
 */

const hexColor = z.string().regex(/^#[0-9A-Fa-f]{6}$/, "color must look like #RRGGBB");

export const MOTION_TEMPLATES = ["kineticTitle", "statCounter", "lowerThird", "listReveal", "comparisonSplit"] as const;
export type MotionTemplate = (typeof MOTION_TEMPLATES)[number];

/** Icons the templates can draw (Lucide, ISC licence). Keys are what the model and the JSON use. */
export const MOTION_ICONS = [
  "check", "x", "star", "zap", "trending-up", "trending-down", "alert-triangle", "lightbulb", "target", "users",
  "user", "clock", "dollar-sign", "heart", "rocket", "shield", "book-open", "message-circle", "thumbs-up",
  "gift", "map-pin", "phone", "calendar", "percent", "award", "flame", "sparkles", "brain", "briefcase", "home",
] as const;
export type MotionIcon = (typeof MOTION_ICONS)[number];

/** How often graphics appear: min = only a few accents, mid = every 5–7 s, max = dense storytelling. */
export const MOTION_DENSITY = ["min", "mid", "max"] as const;
export type MotionDensity = (typeof MOTION_DENSITY)[number];

export const PaletteSchema = z.object({
  /** Main brand colour: cards, bars, shapes. */
  primary: hexColor.default("#6C4DFF"),
  /** Accent: highlighted words, numbers, icons. */
  accent: hexColor.default("#FFD23F"),
  /** Background of full-screen scenes and of cards. */
  background: hexColor.default("#101018"),
  /** Main text colour. */
  text: hexColor.default("#FFFFFF"),
});
export type Palette = z.infer<typeof PaletteSchema>;

/** Ready-made palettes; "🎨 Изменить цвета" in the bot goes through them in turn. */
export const PALETTES: { id: string; title: string; palette: Palette }[] = [
  { id: "violet", title: "Фиолетовая", palette: { primary: "#6C4DFF", accent: "#FFD23F", background: "#101018", text: "#FFFFFF" } },
  { id: "blue", title: "Синяя деловая", palette: { primary: "#1E5BFF", accent: "#4FC3F7", background: "#0B1530", text: "#FFFFFF" } },
  { id: "red", title: "Красная", palette: { primary: "#E53935", accent: "#FFE600", background: "#140808", text: "#FFFFFF" } },
  { id: "green", title: "Зелёная", palette: { primary: "#00A86B", accent: "#C6FF00", background: "#06140E", text: "#FFFFFF" } },
  { id: "light", title: "Светлая", palette: { primary: "#111111", accent: "#FF6B00", background: "#F5F3EE", text: "#111111" } },
];

/** Motion settings inside the brandbook (style). */
export const MotionSettingsSchema = z.object({
  /** Graphics over the video at all (trial feature, off by default). */
  enabled: z.boolean().default(false),
  density: z.enum(MOTION_DENSITY).default("mid"),
  palette: PaletteSchema.default(PaletteSchema.parse({})),
  /** The user's brief: a post, key points or numbers the graphics should show. */
  brief: z.string().max(2000).default(""),
});
export type MotionSettings = z.infer<typeof MotionSettingsSchema>;

/** How a scene comes in. */
export const MOTION_ENTERS = ["pop", "slide", "fade"] as const;

const short = (n: number) => z.string().trim().min(1).max(n);

const SceneBase = {
  /** Short id, so an edit can name the scene ("s3"). */
  id: z.string().regex(/^[a-z0-9_-]{1,12}$/),
  /** Seconds on the source video (before pauses are cut). */
  start: z.number().min(0).max(24 * 3600),
  end: z.number().min(0).max(24 * 3600),
  /** overlay: a card over the speaker; fullscreen: the scene covers the frame, the voice goes on. */
  layout: z.enum(["overlay", "fullscreen"]).default("overlay"),
  enter: z.enum(MOTION_ENTERS).default("pop"),
  /** Colours of this scene only; anything not set comes from the palette. */
  colors: PaletteSchema.partial().optional(),
};

export const KineticTitleSchema = z.object({
  ...SceneBase,
  template: z.literal("kineticTitle"),
  text: short(60),
  /** Words of `text` drawn in the accent colour. */
  highlight: z.array(short(30)).max(4).default([]),
  shape: z.enum(["none", "circle", "bar", "blob"]).default("bar"),
});

export const StatCounterSchema = z.object({
  ...SceneBase,
  template: z.literal("statCounter"),
  /** The number counts up from `from` to `value`. */
  value: z.number().min(-1e9).max(1e9),
  from: z.number().min(-1e9).max(1e9).default(0),
  decimals: z.number().int().min(0).max(2).default(0),
  prefix: z.string().max(6).default(""),
  suffix: z.string().max(8).default(""),
  label: z.string().max(50).default(""),
  /** none: just the number; progress: a bar to `value` % ; bars / line: a small chart of `series`. */
  chart: z.enum(["none", "progress", "bars", "line"]).default("none"),
  series: z.array(z.number().min(-1e9).max(1e9)).max(8).default([]),
  seriesLabels: z.array(z.string().max(12)).max(8).default([]),
});

export const LowerThirdSchema = z.object({
  ...SceneBase,
  template: z.literal("lowerThird"),
  title: short(40),
  subtitle: z.string().max(60).default(""),
  icon: z.enum(MOTION_ICONS).default("star"),
  /** lowerThird: a wide strip; badge: a compact rounded badge. */
  style: z.enum(["strip", "badge"]).default("strip"),
});

export const ListRevealSchema = z.object({
  ...SceneBase,
  template: z.literal("listReveal"),
  title: z.string().max(40).default(""),
  items: z
    .array(z.object({
      text: short(40),
      /** Second on the source video when this item appears; empty = evenly spread. */
      at: z.number().min(0).max(24 * 3600).optional(),
    }))
    .min(2)
    .max(5),
  icon: z.enum(MOTION_ICONS).default("check"),
});

export const ComparisonSplitSchema = z.object({
  ...SceneBase,
  template: z.literal("comparisonSplit"),
  kind: z.enum(["beforeAfter", "mistakeFix", "versus"]).default("beforeAfter"),
  left: z.object({ label: short(20), text: short(60) }),
  right: z.object({ label: short(20), text: short(60) }),
});

export const MotionSceneSchema = z.discriminatedUnion("template", [
  KineticTitleSchema, StatCounterSchema, LowerThirdSchema, ListRevealSchema, ComparisonSplitSchema,
]);
export type MotionScene = z.infer<typeof MotionSceneSchema>;

export const MIN_SCENE_SEC = 1.2;
export const MAX_SCENE_SEC = 8;
export const MAX_SCENES = 30;

export const MotionTimelineSchema = z.object({
  version: z.literal(1).default(1),
  /** The density and brief the timeline was made for; a new timeline is made when they change. */
  density: z.enum(MOTION_DENSITY).default("mid"),
  brief: z.string().max(2000).default(""),
  scenes: z.array(MotionSceneSchema).max(MAX_SCENES),
});
export type MotionTimeline = z.infer<typeof MotionTimelineSchema>;

export class MotionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "MotionError";
  }
}

/** Validate one scene; null when it can't be drawn. Times are put in order and the length kept in range. */
export function cleanScene(raw: unknown): MotionScene | null {
  const r = MotionSceneSchema.safeParse(raw);
  if (!r.success) return null;
  const s = r.data;
  let end = Math.max(s.end, s.start + MIN_SCENE_SEC);
  end = Math.min(end, s.start + MAX_SCENE_SEC);
  const out = { ...s, end: round3(end), start: round3(s.start) } as MotionScene;
  if (out.template === "listReveal") {
    out.items = out.items.map((it) => (it.at === undefined || it.at < out.start || it.at > out.end ? { text: it.text } : it));
  }
  if (out.template === "statCounter" && out.seriesLabels.length > out.series.length) out.seriesLabels = out.seriesLabels.slice(0, out.series.length);
  return out;
}

/**
 * Anything (model output, an edited timeline from storage) → a valid timeline:
 * bad scenes are dropped, the rest sorted, overlaps removed, ids made unique.
 */
export function cleanTimeline(raw: unknown): MotionTimeline {
  const o = (typeof raw === "object" && raw !== null ? raw : {}) as Record<string, unknown>;
  const density = (MOTION_DENSITY as readonly string[]).includes(o.density as string) ? (o.density as MotionDensity) : "mid";
  const brief = typeof o.brief === "string" ? o.brief.slice(0, 2000) : "";
  const list = Array.isArray(o.scenes) ? o.scenes : [];
  const scenes = list.map(cleanScene).filter((s): s is MotionScene => Boolean(s)).sort((a, b) => a.start - b.start);
  const out: MotionScene[] = [];
  const ids = new Set<string>();
  for (const s of scenes) {
    const prev = out[out.length - 1];
    if (prev && s.start < prev.end + 0.3) continue;
    let id = s.id;
    for (let n = 2; ids.has(id); n++) id = `${s.id.slice(0, 9)}-${n}`;
    ids.add(id);
    out.push({ ...s, id });
    if (out.length >= MAX_SCENES) break;
  }
  return { version: 1, density, brief, scenes: out };
}

/** Colours a scene is drawn with: its own where set, the palette otherwise. */
export function sceneColors(scene: Pick<MotionScene, "colors">, palette: Palette): Palette {
  return { ...palette, ...Object.fromEntries(Object.entries(scene.colors ?? {}).filter(([, v]) => typeof v === "string")) } as Palette;
}

/** Roughly how many seconds apart scenes are for each density. */
export const DENSITY_GAP_SEC: Record<MotionDensity, number> = { min: 15, mid: 6, max: 3.5 };

/** The most scenes a video of `durationSec` gets. */
export function maxScenesFor(density: MotionDensity, durationSec: number): number {
  const n = Math.floor(durationSec / DENSITY_GAP_SEC[density]);
  const cap = density === "min" ? 3 : MAX_SCENES;
  return Math.max(1, Math.min(cap, n));
}

/** The next palette after the current one (by primary colour), for the "change colours" button. */
export function nextPalette(current: Palette): Palette {
  const i = PALETTES.findIndex((p) => p.palette.primary.toLowerCase() === current.primary.toLowerCase());
  return { ...PALETTES[(i + 1) % PALETTES.length]!.palette };
}

export function nextDensity(d: MotionDensity): MotionDensity {
  return d === "min" ? "mid" : "max";
}

/** Replace scenes by id with edited ones; an edited scene that is not valid leaves the old one in place. */
export function replaceScenes(t: MotionTimeline, edited: unknown[]): MotionTimeline {
  const byId = new Map<string, MotionScene>();
  for (const e of edited) {
    const id = (e as { id?: unknown })?.id;
    if (typeof id !== "string") continue;
    const old = t.scenes.find((s) => s.id === id);
    if (!old) continue;
    const merged = cleanScene({ ...old, ...(e as object), id, template: (e as { template?: unknown }).template ?? old.template });
    if (merged) byId.set(id, merged);
  }
  return cleanTimeline({ ...t, scenes: t.scenes.map((s) => byId.get(s.id) ?? s) });
}

/** Does a kept timeline fit the current settings, so it can be reused without asking the model again? */
export function timelineFits(t: MotionTimeline | null | undefined, m: MotionSettings): t is MotionTimeline {
  return Boolean(t) && t!.density === m.density && t!.brief.trim() === m.brief.trim();
}

function round3(n: number) {
  return Math.round(n * 1000) / 1000;
}
