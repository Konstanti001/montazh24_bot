import type { MotionScene, Palette } from "@montazher/shared";

/** What the media engine passes to one scene render. */
export type SceneProps = {
  scene: MotionScene;
  /** Colours already merged: the scene's own over the palette. */
  palette: Palette;
  width: number;
  height: number;
  fps: number;
  durationInFrames: number;
  /** Seconds after the scene start when each list item appears (listReveal). */
  itemTimes?: number[];
  /** Where overlay cards go so they don't cover the subtitles. */
  place: "top" | "bottom";
};

/** Props of one template: the scene narrowed to that template. */
export type TemplateProps<T extends MotionScene["template"]> = Omit<SceneProps, "scene"> & { scene: Extract<MotionScene, { template: T }> };
