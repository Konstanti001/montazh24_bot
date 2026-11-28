import { FONT, FONT_BLACK } from "../fonts.ts";
import { alpha, enterStyle, onColor, useSpring, useUnit } from "../anim.ts";
import { Icon } from "../icons.tsx";
import { Region } from "../Region.tsx";
import type { MotionIcon } from "@montazher/shared";
import type { TemplateProps } from "../types.ts";

const MARKS: Record<"beforeAfter" | "mistakeFix" | "versus", [MotionIcon, MotionIcon, string]> = {
  beforeAfter: ["clock", "sparkles", "→"],
  mistakeFix: ["x", "check", "→"],
  versus: ["user", "users", "VS"],
};

/** Two sides: before / after, mistake / fix or A vs B. Side by side in wide frames, one above the other in tall ones. */
export const ComparisonSplit: React.FC<TemplateProps<"comparisonSplit">> = ({ scene, palette, place }) => {
  const { u, vertical } = useUnit();
  const full = scene.layout === "fullscreen";
  const a = useSpring(0, 14, 120);
  const b = useSpring(10, 14, 120);
  const mid = useSpring(6, 10, 160);
  const [iconL, iconR, sep] = MARKS[scene.kind];
  const size = (full ? 58 : 46) * u * (vertical ? 1 : 0.85);
  const muted = scene.kind === "versus" ? palette.primary : alpha(palette.text === "#111111" ? "#888888" : "#7A7A85", 1);
  const panel = (side: { label: string; text: string }, color: string, icon: MotionIcon, p: number, from: "left" | "right") => (
    <div style={{
      flex: 1, background: color, borderRadius: 40 * u, padding: `${36 * u}px ${40 * u}px`, display: "flex", flexDirection: "column", gap: 16 * u,
      boxShadow: full ? "none" : `0 ${14 * u}px ${40 * u}px rgba(0,0,0,0.35)`, ...enterStyle("slide", p, u, vertical ? "below" : from),
    }}>
      <div style={{ display: "flex", alignItems: "center", gap: 16 * u }}>
        <Icon name={icon} size={size * 1.1} color={onColor(color)} stroke={3} />
        <div style={{ fontFamily: FONT_BLACK, fontSize: size * 0.9, color: onColor(color), textTransform: "uppercase", letterSpacing: 1 * u }}>{side.label}</div>
      </div>
      <div style={{ fontFamily: FONT, fontSize: size, lineHeight: 1.2, color: onColor(color) }}>{side.text}</div>
    </div>
  );
  return (
    <Region layout={scene.layout} place={place}>
      <div style={{ display: "flex", flexDirection: vertical ? "column" : "row", alignItems: "stretch", gap: 26 * u,
        width: (vertical ? 940 : 1500) * u, position: "relative", ...enterStyle(scene.enter === "pop" ? "fade" : scene.enter, a, u) }}>
        {panel(scene.left, muted, iconL, a, "left")}
        <div style={{ alignSelf: "center", fontFamily: FONT_BLACK, fontSize: size * 1.1, color: onColor(palette.accent), background: palette.accent,
          borderRadius: 999, padding: `${10 * u}px ${28 * u}px`, transform: `scale(${mid})`, margin: vertical ? `${-46 * u}px 0` : `0 ${-46 * u}px`, zIndex: 2 }}>{sep}</div>
        {panel(scene.right, palette.primary, iconR, b, "right")}
      </div>
    </Region>
  );
};
