import { AbsoluteFill, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import "./fonts.ts";
import { alpha, useExit } from "./anim.ts";
import type { SceneProps } from "./types.ts";
import { KineticTitle } from "./templates/KineticTitle.tsx";
import { StatCounter } from "./templates/StatCounter.tsx";
import { LowerThird } from "./templates/LowerThird.tsx";
import { ListReveal } from "./templates/ListReveal.tsx";
import { ComparisonSplit } from "./templates/ComparisonSplit.tsx";

/** One motion scene. Overlay scenes keep a transparent background; full-screen ones draw their own. */
export const Scene: React.FC<SceneProps> = (props) => {
  const { scene } = props;
  const exit = useExit();
  const body = (() => {
    switch (scene.template) {
      case "kineticTitle": return <KineticTitle {...props} scene={scene} />;
      case "statCounter": return <StatCounter {...props} scene={scene} />;
      case "lowerThird": return <LowerThird {...props} scene={scene} />;
      case "listReveal": return <ListReveal {...props} scene={scene} />;
      case "comparisonSplit": return <ComparisonSplit {...props} scene={scene} />;
    }
  })();
  return (
    <AbsoluteFill style={{ opacity: exit }}>
      {scene.layout === "fullscreen" ? <Backdrop {...props} /> : null}
      {body}
    </AbsoluteFill>
  );
};

/** Full-screen background: the palette colour with two soft shapes drifting slowly. */
const Backdrop: React.FC<SceneProps> = ({ palette }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const r = Math.max(width, height);
  const fadeIn = interpolate(frame, [0, 6], [0, 1], { extrapolateRight: "clamp" });
  return (
    <AbsoluteFill style={{ backgroundColor: palette.background, opacity: fadeIn, overflow: "hidden" }}>
      <div style={{ position: "absolute", width: r * 0.9, height: r * 0.9, borderRadius: "50%", left: -r * 0.3 + frame * 0.6, top: -r * 0.35,
        background: `radial-gradient(circle, ${alpha(palette.primary, 0.45)} 0%, ${alpha(palette.primary, 0)} 70%)` }} />
      <div style={{ position: "absolute", width: r * 0.7, height: r * 0.7, borderRadius: "50%", right: -r * 0.25 + frame * 0.4, bottom: -r * 0.25,
        background: `radial-gradient(circle, ${alpha(palette.accent, 0.25)} 0%, ${alpha(palette.accent, 0)} 70%)` }} />
    </AbsoluteFill>
  );
};
