import { interpolate, useCurrentFrame } from "remotion";
import { FONT_BLACK } from "../fonts.ts";
import { alpha, enterStyle, useSpring, useUnit } from "../anim.ts";
import { Region } from "../Region.tsx";
import type { TemplateProps } from "../types.ts";

const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}%]/gu, "");

/** A big phrase: words jump in one after another, key words in the accent colour, a shape behind. */
export const KineticTitle: React.FC<TemplateProps<"kineticTitle">> = ({ scene, palette, place }) => {
  const { u, vertical } = useUnit();
  const frame = useCurrentFrame();
  const full = scene.layout === "fullscreen";
  const words = scene.text.split(/\s+/).filter(Boolean);
  const hl = new Set(scene.highlight.flatMap((h) => h.split(/\s+/)).map(norm));
  const longest = Math.max(...words.map((w) => w.length), 4);
  // Font size: big on full screen, smaller over the video; long words make it smaller so they fit.
  const base = (full ? 150 : 104) * u * (vertical ? 1 : 0.8);
  const size = Math.min(base, ((vertical ? 960 : 1500) * u) / (longest * 0.62));
  const shapeIn = useSpring(0, 16, 90);
  const color = full ? palette.text : "#FFFFFF";
  return (
    <Region layout={scene.layout} place={place}>
      <div style={{ position: "relative", display: "flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", maxWidth: (vertical ? 980 : 1600) * u, gap: `${0.08 * size}px ${0.28 * size}px` }}>
        {scene.shape === "circle" && (
          <div style={{ position: "absolute", left: "50%", top: "50%", width: size * 3.4, height: size * 3.4, borderRadius: "50%",
            transform: `translate(-50%,-50%) scale(${shapeIn})`, background: alpha(palette.primary, full ? 0.55 : 0.85) }} />
        )}
        {scene.shape === "blob" && (
          <div style={{ position: "absolute", left: "50%", top: "50%", width: size * 3.6, height: size * 2.4, borderRadius: "42% 58% 63% 37% / 44% 38% 62% 56%",
            transform: `translate(-50%,-50%) rotate(${interpolate(frame, [0, 300], [0, 40])}deg) scale(${shapeIn})`, background: alpha(palette.primary, full ? 0.55 : 0.85) }} />
        )}
        {scene.shape === "bar" && (
          <div style={{ position: "absolute", left: -0.25 * size, right: -0.25 * size, top: "8%", bottom: "8%", borderRadius: 0.22 * size,
            transform: `scaleX(${shapeIn})`, transformOrigin: "left center", background: alpha(palette.primary, full ? 0.4 : 0.9) }} />
        )}
        {words.map((w, i) => {
          const p = useSpring(3 + i * 3, 11, 170);
          const isHl = hl.has(norm(w));
          return (
            <span key={i} style={{
              position: "relative", fontFamily: FONT_BLACK, fontSize: size, lineHeight: 1.08, textTransform: "uppercase",
              color: isHl ? palette.accent : color, display: "inline-block",
              textShadow: full ? "none" : `0 ${4 * u}px ${18 * u}px rgba(0,0,0,0.45)`,
              ...enterStyle(scene.enter, p, u),
            }}>{w}</span>
          );
        })}
      </div>
    </Region>
  );
};
