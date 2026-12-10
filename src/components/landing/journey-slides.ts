// The journey carousel's frame model, shared by the scroll island and the Remotion composition.
// It holds no Remotion import, so the landing's first-route graph (which includes the island) never
// pulls the Player in: the composition arrives through a dynamic import() when the section nears the
// viewport. Ported from .lavish/prototype-src/motion/AgentCarousel.jsx.

/** One transition between neighbouring journeys lasts this many frames (30 fps, so 3 s). */
export const SLIDE_FRAMES = 90;

/** The ring labels and the corner notes, in journey order. */
export const SLIDES = [
  { label: "invite", chips: ["Wed 9 Dec · 14:00", "Needs your approval"] },
  { label: "attend", chips: ["MeetScript - recording", "Mic and camera off"] },
  { label: "minutes", chips: ["Decision · 03:24 ↗", "Action · Dmitri V."] },
  { label: "ask", chips: ["Stop on mobile?", "1 source cited"] },
];

export const totalFrames = (count = SLIDES.length): number => (count - 1) * SLIDE_FRAMES + 1;

/**
 * The stage's palette and type, read from the page's CSS custom properties at draw time so the
 * composition uses the design tokens and follows the theme without a second palette.
 */
export type CarouselTheme = {
  stages: string[];
  text: string;
  muted: string;
  ink: string;
  mono: string;
  label: number;
  chip: number;
  radius: string;
  hairline: number;
  trackingEyebrow: string;
  trackingLabel: string;
  shadowChip: string;
  shadowPhoto: string;
};

export type AgentCarouselProps = { photos: string[]; theme: CarouselTheme; clear?: number };
