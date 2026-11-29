import { Composition } from "remotion";
import { Scene } from "./Scene.tsx";
import type { SceneProps } from "./types.ts";

const defaults: SceneProps = {
  scene: { id: "demo", template: "kineticTitle", start: 0, end: 3, layout: "overlay", enter: "pop", text: "Моушн-графика", highlight: ["графика"], shape: "bar" },
  palette: { primary: "#6C4DFF", accent: "#FFD23F", background: "#101018", text: "#FFFFFF" },
  width: 1080, height: 1920, fps: 30, durationInFrames: 90, place: "top",
};

export const Root: React.FC = () => (
  <Composition
    id="Scene"
    component={Scene}
    width={1080}
    height={1920}
    fps={30}
    durationInFrames={90}
    defaultProps={defaults}
    calculateMetadata={({ props }) => ({ width: props.width, height: props.height, fps: props.fps, durationInFrames: props.durationInFrames })}
  />
);
