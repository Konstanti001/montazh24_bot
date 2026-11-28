import { interpolate } from "remotion";
import { FONT, FONT_BLACK } from "../fonts.ts";
import { alpha, enterStyle, onColor, useSpring, useUnit } from "../anim.ts";
import { Icon } from "../icons.tsx";
import { Region } from "../Region.tsx";
import type { TemplateProps } from "../types.ts";

/** A card with an icon, a title and a subtitle: a wide strip that unrolls, or a compact badge that pops. */
export const LowerThird: React.FC<TemplateProps<"lowerThird">> = ({ scene, palette, place }) => {
  const { u, vertical } = useUnit();
  const full = scene.layout === "fullscreen";
  const p = useSpring(0, 13, 140);
  const reveal = useSpring(5, 18, 90);
  const textIn = useSpring(9, 14, 120);
  const iconSize = (scene.style === "badge" ? 74 : 92) * u;
  const titleSize = (scene.style === "badge" ? 54 : 64) * u * (full ? 1.25 : 1);
  const strip = scene.style === "strip";
  const icon = (
    <div style={{ width: iconSize * 1.7, height: iconSize * 1.7, borderRadius: strip ? 30 * u : "50%", flexShrink: 0,
      background: palette.accent, display: "flex", alignItems: "center", justifyContent: "center",
      transform: `scale(${p}) rotate(${interpolate(p, [0, 1], [-30, 0])}deg)` }}>
      <Icon name={scene.icon} size={iconSize} color={onColor(palette.accent)} />
    </div>
  );
  const texts = (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 * u, minWidth: 0, opacity: textIn, transform: `translateX(${(1 - textIn) * 40 * u}px)` }}>
      <div style={{ fontFamily: FONT_BLACK, fontSize: titleSize, lineHeight: 1.08, color: onColor(palette.primary) }}>{scene.title}</div>
      {scene.subtitle ? <div style={{ fontFamily: FONT, fontSize: titleSize * 0.62, lineHeight: 1.2, color: alpha(onColor(palette.primary), 0.85) }}>{scene.subtitle}</div> : null}
    </div>
  );
  return (
    <Region layout={scene.layout} place={place} align={strip && !vertical && !full ? "start" : "center"}>
      <div style={{ ...enterStyle(scene.enter, p, u, "left"), maxWidth: (vertical ? 960 : 1300) * u }}>
        <div style={{
          display: "flex", alignItems: "center", gap: 30 * u, background: palette.primary,
          borderRadius: strip ? 36 * u : 999, padding: strip ? `${26 * u}px ${46 * u}px ${26 * u}px ${26 * u}px` : `${18 * u}px ${48 * u}px ${18 * u}px ${18 * u}px`,
          boxShadow: `0 ${16 * u}px ${44 * u}px rgba(0,0,0,0.35)`,
          clipPath: strip ? `inset(0 ${(1 - reveal) * 100}% 0 0 round ${36 * u}px)` : undefined,
        }}>
          {icon}
          {texts}
        </div>
        {strip ? <div style={{ height: 10 * u, width: `${reveal * 70}%`, marginTop: 14 * u, borderRadius: 5 * u, background: palette.accent }} /> : null}
      </div>
    </Region>
  );
};
