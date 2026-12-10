// The journey carousel's composition: a Remotion film of one large round CC0 photo turning and
// swapping into the next journey, the stage colour blending between the four stage tokens, a dot
// gliding along the ring of four labels and two paper notes sliding in at the corners. Ported from
// .lavish/prototype-src/motion/AgentCarousel.jsx; native scroll seeks it frame by frame through the
// Player, so it runs forward and backward with the reader.
//
// This file is only ever reached through `await import("./AgentCarousel")` inside the island, which
// keeps remotion and @remotion/player out of the landing's first-route script graph.
import React from "react";
import {
  AbsoluteFill,
  Easing,
  Img,
  interpolate,
  interpolateColors,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { SLIDE_FRAMES, SLIDES, type AgentCarouselProps } from "./journey-slides";

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const turn = Easing.bezier(0.65, 0, 0.35, 1);

/** Map a linear frame to an eased slide position, so each turn settles on its journey. */
export function slidePosition(frame: number): number {
  const raw = frame / SLIDE_FRAMES;
  const base = Math.floor(raw);
  return base + turn(Math.min(1, raw - base));
}

function Chip({
  children,
  side,
  slide,
  t,
  theme,
  top,
}: {
  children: React.ReactNode;
  side: "left" | "right";
  slide: number;
  t: number;
  theme: AgentCarouselProps["theme"];
  top: number;
}): React.ReactNode {
  const shown = 1 - Math.min(1, Math.abs(t));
  const out = interpolate(shown, [0, 1], [side === "left" ? -140 : 140, 0], clamp);
  const placement: React.CSSProperties = side === "left" ? { left: "5%" } : { right: "5%" };
  return (
    <div
      data-chip={side}
      data-slide={slide}
      style={{
        position: "absolute",
        top,
        ...placement,
        padding: "0.5em 0.85em",
        borderRadius: theme.radius,
        background: theme.text,
        color: theme.ink,
        font: `500 ${theme.chip}px/1.35 ${theme.mono}`,
        letterSpacing: theme.trackingLabel,
        whiteSpace: "nowrap",
        opacity: shown,
        transform: `translateX(${out}px) rotate(${(side === "left" ? -4 : 4) * (1 - shown)}deg)`,
        boxShadow: theme.shadowChip,
      }}
    >
      {children}
    </div>
  );
}

export function AgentCarousel({ photos, theme, clear = 0 }: AgentCarouselProps): React.ReactNode {
  const frame = useCurrentFrame();
  const { width: w, height: h } = useVideoConfig();
  const count = photos.length;
  const p = slidePosition(frame);
  const last = Math.max(0, count - 1);
  const stops = photos.map((_, i) => i * SLIDE_FRAMES);
  const background =
    count > 1 ? interpolateColors(frame, stops, theme.stages.slice(0, count)) : theme.stages[0];

  const portrait = h > w * 1.1;
  // Largest circle whose ring labels stay below the HTML title block (clear) and whose upper half
  // stays on the stage.
  const sink = portrait ? 0.43 : 0.36;
  const label = theme.label * 2.6;
  const notes = portrait ? theme.chip * 3.4 : 0; // phones: the corner notes sit in a row above the ring
  const fit = (d: number): boolean =>
    h - d * sink - (d / 2 + Math.max(22, d * 0.075)) - label - notes >= clear + 16;
  let diameter = Math.min(w * (portrait ? 0.92 : 0.5), h * (portrait ? 0.6 : 0.72));
  while (diameter > 160 && !fit(diameter)) diameter -= 8;
  const cx = w / 2;
  const cy = h - diameter * sink;
  const ring = diameter / 2 + Math.max(22, diameter * 0.075);
  const spread = portrait ? 30 : 26;
  const angles = SLIDES.slice(0, count).map((_, i) => (i - last / 2) * spread);
  const dot = interpolate(p, angles.map((_, i) => i), angles, clamp);
  const at = (deg: number, r: number): [number, number] => [
    cx + r * Math.sin((deg * Math.PI) / 180),
    cy - r * Math.cos((deg * Math.PI) / 180),
  ];
  const [dx, dy] = at(dot, ring);
  const arcFrom = at(angles[0] - spread * 0.85, ring);
  const arcTo = at(angles[count - 1] + spread * 0.85, ring);
  // Corner notes sit clear of the HTML title at the top and of the ring below.
  const chipTop = portrait ? clear + 12 : Math.max(clear + 12, cy - ring);

  return (
    <AbsoluteFill style={{ overflow: "hidden" }}>
      <div data-stage style={{ position: "absolute", inset: 0, background }} />
      <svg width={w} height={h} style={{ position: "absolute", inset: 0 }} aria-hidden="true">
        <path
          d={`M ${arcFrom[0]} ${arcFrom[1]} A ${ring} ${ring} 0 0 1 ${arcTo[0]} ${arcTo[1]}`}
          fill="none"
          stroke={theme.muted}
          strokeOpacity="0.5"
          strokeWidth={theme.hairline}
        />
        {angles.map((deg, i) => {
          const [x, y] = at(deg, ring + theme.label * 1.5);
          const near = 1 - Math.min(1, Math.abs(p - i));
          return (
            <text
              key={i}
              data-ring-label={i}
              x={x}
              y={y}
              textAnchor="middle"
              dominantBaseline="middle"
              transform={`rotate(${deg} ${x} ${y})`}
              fill={theme.text}
              opacity={0.5 + near * 0.5}
              style={{
                font: `${near > 0.5 ? 600 : 400} ${theme.label}px ${theme.mono}`,
                letterSpacing: theme.trackingEyebrow,
              }}
            >
              {SLIDES[i].label.toUpperCase()}
            </text>
          );
        })}
        <circle data-ring-dot cx={dx} cy={dy} r={Math.max(5, theme.label * 0.42)} fill={theme.text} />
      </svg>
      {photos.map((src, i) => {
        const t = p - i;
        if (Math.abs(t) >= 1) return null;
        const near = 1 - Math.abs(t);
        return (
          <div
            key={i}
            data-photo={i}
            style={{
              position: "absolute",
              left: cx - diameter / 2,
              top: cy - diameter / 2,
              width: diameter,
              height: diameter,
              borderRadius: "50%",
              overflow: "hidden",
              opacity: interpolate(near, [0, 0.35, 1], [0, 0.9, 1]),
              transform: `rotate(${-t * 95}deg) scale(${0.86 + near * 0.14})`,
              zIndex: Math.round(near * 10),
              boxShadow: theme.shadowPhoto,
            }}
          >
            <Img
              src={src}
              style={{
                width: "100%",
                height: "100%",
                objectFit: "cover",
                transform: `rotate(${t * 40}deg) scale(1.08)`,
              }}
            />
          </div>
        );
      })}
      {SLIDES.slice(0, count).map((slide, i) => (
        <React.Fragment key={i}>
          <Chip side="left" slide={i} t={p - i} theme={theme} top={chipTop}>
            {slide.chips[0]}
          </Chip>
          <Chip side="right" slide={i} t={p - i} theme={theme} top={chipTop}>
            {slide.chips[1]}
          </Chip>
        </React.Fragment>
      ))}
    </AbsoluteFill>
  );
}
