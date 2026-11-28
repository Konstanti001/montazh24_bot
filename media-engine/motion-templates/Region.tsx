import { AbsoluteFill } from "remotion";
import { useUnit } from "./anim.ts";

/**
 * Where a scene sits. Full screen: centred. Overlay: a band at the top (or bottom when the subtitles are high),
 * clear of the subtitles and of phone app buttons.
 */
export const Region: React.FC<{ layout: "overlay" | "fullscreen"; place: "top" | "bottom"; children: React.ReactNode; align?: "center" | "start" }> = ({ layout, place, children, align = "center" }) => {
  const { u, vertical, H } = useUnit();
  if (layout === "fullscreen") {
    return <AbsoluteFill style={{ justifyContent: "center", alignItems: "center", padding: `${90 * u}px ${70 * u}px` }}>{children}</AbsoluteFill>;
  }
  const edge = vertical ? H * 0.11 : 70 * u;
  return (
    <AbsoluteFill style={{
      justifyContent: place === "top" ? "flex-start" : "flex-end",
      alignItems: align === "center" ? "center" : "flex-start",
      paddingTop: place === "top" ? edge : 0, paddingBottom: place === "bottom" ? edge : 0,
      paddingLeft: 60 * u, paddingRight: 60 * u,
    }}>{children}</AbsoluteFill>
  );
};
