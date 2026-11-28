import { interpolate, useCurrentFrame, useVideoConfig, Easing } from "remotion";
import { FONT, FONT_BLACK } from "../fonts.ts";
import { alpha, enterStyle, formatNumber, useSpring, useUnit } from "../anim.ts";
import { Card } from "../Card.tsx";
import { Region } from "../Region.tsx";
import type { TemplateProps } from "../types.ts";

/** A number that counts up, with an optional progress bar, bar chart or line chart. */
export const StatCounter: React.FC<TemplateProps<"statCounter">> = ({ scene, palette, place }) => {
  const { u, vertical } = useUnit();
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const full = scene.layout === "fullscreen";
  const p = useSpring(0);
  // The count takes most of the first second and a half, slowing down at the end.
  const countEnd = Math.min(45, Math.round(durationInFrames * 0.6));
  const t = interpolate(frame, [4, countEnd], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.out(Easing.cubic) });
  const value = scene.from + (scene.value - scene.from) * t;
  const numSize = (full ? 230 : 150) * u * (vertical ? 1 : 0.85);
  const width = (vertical ? 920 : full ? 1300 : 900) * u;
  const text = `${scene.prefix}${formatNumber(value, scene.decimals)}${scene.suffix}`;
  const fit = Math.min(numSize, (width * 1.5) / Math.max(4, text.length));
  return (
    <Region layout={scene.layout} place={place}>
      <Card palette={palette} full={full} style={{ width, ...enterStyle(scene.enter, p, u) }}>
        <div style={{ fontFamily: FONT_BLACK, fontSize: fit, lineHeight: 1, color: palette.accent, textAlign: "center", fontVariantNumeric: "tabular-nums" }}>{text}</div>
        {scene.label ? (
          <div style={{ fontFamily: FONT, fontSize: 52 * u, color: full ? palette.text : "#FFFFFF", textAlign: "center", marginTop: 18 * u, lineHeight: 1.2 }}>{scene.label}</div>
        ) : null}
        {scene.chart === "progress" && <Progress pct={Math.max(0, Math.min(100, scene.value)) * t} {...{ palette, u }} />}
        {scene.chart === "bars" && scene.series.length > 0 && <Bars series={scene.series} labels={scene.seriesLabels} {...{ palette, u, full }} />}
        {scene.chart === "line" && scene.series.length > 1 && <Line series={scene.series} {...{ palette, u, frame, width: width - 104 * u }} />}
      </Card>
    </Region>
  );
};

const Progress: React.FC<{ pct: number; palette: TemplateProps<"statCounter">["palette"]; u: number }> = ({ pct, palette, u }) => (
  <div style={{ marginTop: 36 * u, height: 34 * u, borderRadius: 17 * u, background: alpha(palette.text, 0.15), overflow: "hidden" }}>
    <div style={{ width: `${pct}%`, height: "100%", borderRadius: 17 * u, background: `linear-gradient(90deg, ${palette.primary}, ${palette.accent})` }} />
  </div>
);

const Bars: React.FC<{ series: number[]; labels: string[]; palette: TemplateProps<"statCounter">["palette"]; u: number; full: boolean }> = ({ series, labels, palette, u, full }) => {
  const max = Math.max(...series.map(Math.abs), 1e-9);
  const h = 280 * u;
  return (
    <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "center", gap: 22 * u, marginTop: 36 * u, height: h + 50 * u }}>
      {series.map((v, i) => {
        const g = useSpring(10 + i * 5, 13, 110);
        const last = i === series.length - 1;
        return (
          <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10 * u, flex: 1, maxWidth: 120 * u }}>
            <div style={{ width: "100%", height: Math.max(6 * u, (Math.abs(v) / max) * h * g), borderRadius: 14 * u,
              background: last ? palette.accent : alpha(palette.primary, 0.9) }} />
            <div style={{ fontFamily: FONT, fontSize: 30 * u, color: full ? palette.text : "#FFFFFF", opacity: 0.85, whiteSpace: "nowrap" }}>{labels[i] ?? ""}</div>
          </div>
        );
      })}
    </div>
  );
};

const Line: React.FC<{ series: number[]; palette: TemplateProps<"statCounter">["palette"]; u: number; frame: number; width: number }> = ({ series, palette, u, frame, width }) => {
  const h = 260 * u;
  const lo = Math.min(...series);
  const hi = Math.max(...series);
  const span = hi - lo || 1;
  const pts = series.map((v, i) => [(i / (series.length - 1)) * width, h - ((v - lo) / span) * (h - 20 * u) - 10 * u] as const);
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1]);
  const drawn = interpolate(frame, [8, 50], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp", easing: Easing.inOut(Easing.cubic) });
  const [lx, ly] = pts[pts.length - 1]!;
  return (
    <svg width={width} height={h} style={{ marginTop: 36 * u, overflow: "visible" }}>
      <path d={d} fill="none" stroke={palette.primary} strokeWidth={12 * u} strokeLinecap="round" strokeLinejoin="round" strokeDasharray={len} strokeDashoffset={len * (1 - drawn)} />
      <circle cx={lx} cy={ly} r={18 * u * drawn} fill={palette.accent} />
    </svg>
  );
};
