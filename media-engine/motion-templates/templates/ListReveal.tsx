import { useVideoConfig } from "remotion";
import { FONT, FONT_BLACK } from "../fonts.ts";
import { alpha, enterStyle, onColor, useSpring, useUnit } from "../anim.ts";
import { Card } from "../Card.tsx";
import { Icon } from "../icons.tsx";
import { Region } from "../Region.tsx";
import type { TemplateProps } from "../types.ts";

/** A title and items that appear one by one, each when it is said (or evenly spread). */
export const ListReveal: React.FC<TemplateProps<"listReveal">> = ({ scene, palette, place, itemTimes }) => {
  const { u, vertical } = useUnit();
  const { fps, durationInFrames } = useVideoConfig();
  const full = scene.layout === "fullscreen";
  const p = useSpring(0);
  const n = scene.items.length;
  // Items appear at their spoken moment; otherwise evenly over the first 60% of the scene.
  const even = (i: number) => Math.round(8 + (i * (durationInFrames * 0.6 - 8)) / Math.max(1, n - 1));
  const at = (i: number) => {
    const t = itemTimes?.[i];
    const f = t !== undefined && t >= 0 ? Math.round(t * fps) : even(i);
    return Math.min(Math.max(6, f), durationInFrames - 12);
  };
  const size = (full ? 64 : 50) * u * (vertical ? 1 : 0.85);
  const textColor = full ? palette.text : "#FFFFFF";
  return (
    <Region layout={scene.layout} place={place}>
      <Card palette={palette} full={full} style={{ width: (vertical ? 940 : 1100) * u, ...enterStyle(scene.enter, p, u) }}>
        {scene.title ? (
          <div style={{ fontFamily: FONT_BLACK, fontSize: size * 1.25, color: palette.accent, marginBottom: 26 * u, lineHeight: 1.1, textTransform: "uppercase" }}>{scene.title}</div>
        ) : null}
        <div style={{ display: "flex", flexDirection: "column", gap: 22 * u }}>
          {scene.items.map((it, i) => {
            const q = useSpring(at(i), 13, 150);
            return (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 24 * u, ...enterStyle("slide", q, u, "left") }}>
                <div style={{ width: size * 1.35, height: size * 1.35, borderRadius: "50%", flexShrink: 0, background: palette.primary,
                  display: "flex", alignItems: "center", justifyContent: "center", boxShadow: `0 0 0 ${6 * u}px ${alpha(palette.primary, 0.25)}` }}>
                  <Icon name={scene.icon} size={size * 0.8} color={onColor(palette.primary)} stroke={3} />
                </div>
                <div style={{ fontFamily: FONT, fontSize: size, lineHeight: 1.15, color: textColor }}>{it.text}</div>
              </div>
            );
          })}
        </div>
      </Card>
    </Region>
  );
};
