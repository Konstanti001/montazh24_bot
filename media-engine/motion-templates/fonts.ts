import { continueRender, delayRender, staticFile } from "remotion";

/** Fonts come from media-engine/fonts (the bundle's public folder), the same ones the subtitles use. */
export const FONT = "Montserrat Motion";
export const FONT_BLACK = "Montserrat Motion Black";

const handle = delayRender("fonts");
Promise.all([
  new FontFace(FONT, `url(${staticFile("Montserrat-ExtraBold.ttf")})`).load(),
  new FontFace(FONT_BLACK, `url(${staticFile("Montserrat-Black.ttf")})`).load(),
])
  .then((faces) => { for (const f of faces) document.fonts.add(f); })
  .catch((e) => console.error("font load failed", e))
  .finally(() => continueRender(handle));
