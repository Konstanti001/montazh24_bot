import { alpha, useUnit } from "./anim.ts";
import type { Palette } from "@montazher/shared";
import type { CSSProperties } from "react";

/** A rounded card in the palette's background colour. On full screen it is lighter, over the video it is solid. */
export const Card: React.FC<{ palette: Palette; full: boolean; style?: CSSProperties; children: React.ReactNode }> = ({ palette, full, style, children }) => {
  const { u } = useUnit();
  return (
    <div style={{
      background: full ? alpha(palette.text, 0.06) : alpha(palette.background, 0.92),
      border: `${3 * u}px solid ${alpha(palette.primary, full ? 0.5 : 0.8)}`,
      borderRadius: 44 * u, padding: `${44 * u}px ${52 * u}px`,
      boxShadow: full ? "none" : `0 ${18 * u}px ${50 * u}px rgba(0,0,0,0.35)`,
      ...style,
    }}>{children}</div>
  );
};
