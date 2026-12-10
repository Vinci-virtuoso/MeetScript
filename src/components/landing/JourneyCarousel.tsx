// The journey carousel (ticket 032): "What your agent handles". Ported from
// .lavish/prototype-src/motion/AgentCarousel.jsx and carousel-mount.jsx. The stage is pinned with
// CSS sticky and native scroll seeks a Remotion Player frame by frame; the Player, its composition
// and the theme arrive through dynamic import() calls when the section nears the viewport, so the
// landing's first-route JavaScript never holds remotion. The markup is the static finished state:
// no JavaScript and reduced motion show the four journeys as a real list with round photos, and
// nothing is pinned, scrubbed or seeked.
//
// The pin is CSS sticky and the frame comes from the section's own live rectangles, not from a
// cached absolute offset: the How it works ride above adds its pinned travel when it enhances, and
// a cached offset would pin this stage thousands of pixels too early.
import { createElement, useEffect, useRef, type ComponentType, type CSSProperties, type ReactNode, type Ref } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { PlayerRef } from "@remotion/player";
import { ErrorBoundary } from "../ErrorBoundary";
import { onReducedMotionChange, prefersReducedMotion } from "../../lib/motion";
import { SLIDE_FRAMES, totalFrames, type AgentCarouselProps, type CarouselTheme } from "./journey-slides";

export type Journey = { image: string; alt: string; title: string; body: string };

type CarouselSnapshot = {
  state: "static" | "enhanced";
  pinned: boolean;
  frame: number;
  playerFrame: number;
  index: number;
  start: number;
  end: number;
  snap: { inertia?: boolean; directional?: boolean } | null;
};

type PlayerComponent = ComponentType<{
  ref?: Ref<PlayerRef>;
  component: ComponentType<AgentCarouselProps>;
  inputProps: AgentCarouselProps;
  durationInFrames: number;
  fps: number;
  compositionWidth: number;
  compositionHeight: number;
  style?: CSSProperties;
  controls?: boolean;
  clickToPlay?: boolean;
  doubleClickToFullscreen?: boolean;
  spaceKeyToPlayOrPause?: boolean;
  numberOfSharedAudioTags?: number;
  acknowledgeRemotionLicense?: boolean;
}>;

type Modules = {
  Player: PlayerComponent;
  AgentCarousel: ComponentType<AgentCarouselProps>;
};

const wrap = "mx-auto w-full max-w-[var(--layout-site)] px-4 md:px-8 min-[1200px]:px-12";
/** The scrub's smoothing: how much of the remaining distance one frame closes (about 0.5 s). */
const SCRUB = 0.14;
/** How long the scroll has to rest before the carousel snaps to the nearest journey. */
const SNAP_DELAY = 120;

const ICONS = {
  previous: <path d="M19 12H5M11 6l-6 6 6 6" />,
  next: <path d="M5 12h14M13 6l6 6-6 6" />,
} as const;

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-5"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

/**
 * The stage's palette and type, read from the page's CSS custom properties at draw time, so the
 * composition uses the design tokens and follows the theme.
 */
function readTheme(root: HTMLElement, stage: HTMLElement): CarouselTheme {
  const token = (name: string): string => getComputedStyle(root).getPropertyValue(name).trim();
  const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const px = (name: string): number => {
    const value = token(name);
    return Number.parseFloat(value) * (value.endsWith("rem") ? rem : 1);
  };
  const narrow = stage.clientWidth < 640;
  return {
    stages: [1, 2, 3, 4].map((step) => token(`--color-stage-${step}`)),
    text: token("--color-stage-text"),
    muted: token("--color-stage-muted"),
    ink: token("--color-band"),
    mono: token("--font-mono") || "monospace",
    label: px(narrow ? "--text-caption" : "--text-meta"),
    chip: px(narrow ? "--text-caption" : "--text-meta"),
    radius: token("--radius-sm"),
    hairline: px("--border-hairline"),
    trackingEyebrow: token("--tracking-eyebrow"),
    trackingLabel: token("--tracking-label"),
    shadowChip: token("--shadow-md"),
    shadowPhoto: token("--shadow-lg"),
  };
}

function Carousel({ journeys }: { journeys: Journey[] }): ReactNode {
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const captionRef = useRef<HTMLDivElement>(null);
  const liveRef = useRef<HTMLParagraphElement>(null);
  const countRef = useRef<HTMLSpanElement>(null);
  const previousRef = useRef<HTMLButtonElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const playerRef = useRef<PlayerRef>(null);

  useEffect(() => {
    const section = sectionRef.current;
    const stage = stageRef.current;
    const host = hostRef.current;
    const caption = captionRef.current;
    if (!section || !stage || !host || !caption) return;

    const photos = journeys.map((journey) => journey.image);
    const last = Math.max(0, photos.length - 1);
    const total = totalFrames(photos.length);
    const title = caption.querySelector("h3");
    const lead = caption.querySelector("p");

    let revision = 0;
    let root: Root | undefined;
    let modules: Modules | undefined;
    let size = { w: 0, h: 0, clear: -1 };
    let frame = 0;
    let target = 0;
    let index = -1;
    let loop = 0;
    let snapTimer = 0;
    let snapping = false;
    let observer: IntersectionObserver | undefined;
    let resize: ResizeObserver | undefined;
    let destroy: (() => void) | undefined;
    let destroyed = false;

    const diagnostics = Boolean(import.meta.env.DEV || import.meta.env.JOURNEY_DIAGNOSTICS);
    /** The scroll distance one journey step takes: 0.95 of a viewport per journey. */
    const travel = (): number => window.innerHeight * 0.95 * last;
    const sectionTop = (): number => section.getBoundingClientRect().top + window.scrollY;

    const read = (): CarouselSnapshot => ({
      state: (section.dataset.jcState as CarouselSnapshot["state"]) ?? "static",
      pinned: section.dataset.jcState === "enhanced" && Math.abs(stage.getBoundingClientRect().top) < 6,
      frame,
      playerFrame: playerRef.current?.getCurrentFrame() ?? 0,
      index: Math.max(0, index),
      start: section.dataset.jcState === "enhanced" ? Math.round(sectionTop()) : 0,
      end: section.dataset.jcState === "enhanced" ? Math.round(sectionTop() + travel()) : 0,
      snap: section.dataset.jcState === "enhanced" ? { inertia: false, directional: false } : null,
    });
    const global = window as unknown as { __journeyCarousel?: () => CarouselSnapshot };
    if (diagnostics) global.__journeyCarousel = read;

    /**
     * Space the HTML title block needs above the ring: measured with the longest caption, so the
     * photo keeps one size across journeys.
     */
    const clearance = (): number => {
      if (!title || !lead) return 0;
      const top = section.querySelector<HTMLElement>(".jc-top");
      if (!top) return 0;
      const keep = [title.textContent ?? "", lead.textContent ?? ""];
      let most = 0;
      for (const journey of journeys) {
        title.textContent = journey.title;
        lead.textContent = journey.body;
        most = Math.max(most, top.getBoundingClientRect().bottom - stage.getBoundingClientRect().top);
      }
      [title.textContent, lead.textContent] = keep;
      return Math.round(most);
    };

    /** Seek the Player and, when the journey changes, cross-fade the title and description above it. */
    const show = (next: number): void => {
      frame = next;
      const rounded = Math.max(0, Math.min(total - 1, Math.round(next)));
      playerRef.current?.seekTo(rounded);
      const at = Math.min(last, Math.max(0, Math.round(rounded / SLIDE_FRAMES)));
      if (at === index) return;
      index = at;
      if (countRef.current) countRef.current.textContent = `0${at + 1} / 0${photos.length}`;
      if (title) title.textContent = journeys[at].title;
      if (lead) lead.textContent = journeys[at].body;
      if (previousRef.current) previousRef.current.disabled = at === 0;
      if (nextRef.current) nextRef.current.disabled = at === last;
      if (liveRef.current) liveRef.current.textContent = `${at + 1} of ${photos.length}: ${journeys[at].title}`;
      if (prefersReducedMotion()) return;
      caption.animate(
        [
          { opacity: 0.2, transform: "translateY(14px)" },
          { opacity: 1, transform: "translateY(0)" },
        ],
        // --ease-out, spelled out: Web Animations does not resolve custom properties in `easing`.
        { duration: 450, easing: "cubic-bezier(0.16, 1, 0.3, 1)", fill: "none" },
      );
    };

    /** Draw the Player at the stage's size; a resize redraws only when the size really changed. */
    const draw = (): void => {
      if (!root || !modules) return;
      const width = Math.max(320, Math.round(stage.clientWidth));
      const height = Math.max(420, Math.round(stage.clientHeight));
      const clear = clearance();
      if (width === size.w && height === size.h && clear === size.clear) return;
      size = { w: width, h: height, clear };
      const Player = modules.Player;
      root.render(
        createElement(Player, {
          ref: playerRef,
          component: modules.AgentCarousel,
          inputProps: { photos, theme: readTheme(section, stage), clear },
          durationInFrames: total,
          fps: 30,
          compositionWidth: width,
          compositionHeight: height,
          style: { width: "100%", height: "100%" },
          controls: false,
          clickToPlay: false,
          doubleClickToFullscreen: false,
          spaceKeyToPlayOrPause: false,
          numberOfSharedAudioTags: 0,
          acknowledgeRemotionLicense: true,
        }),
      );
      requestAnimationFrame(() => show(frame));
    };

    const reset = (): void => {
      section.classList.remove("is-enhanced");
      section.dataset.jcState = "static";
      section.style.removeProperty("--jc-travel");
      section.removeAttribute("style");
      host.replaceChildren();
      size = { w: 0, h: 0, clear: -1 };
      frame = 0;
      target = 0;
      index = -1;
      snapping = false;
      window.clearTimeout(snapTimer);
      if (loop) window.cancelAnimationFrame(loop);
      loop = 0;
      if (title) title.textContent = "";
      if (lead) lead.textContent = "";
      if (countRef.current) countRef.current.textContent = `01 / 0${photos.length}`;
      if (previousRef.current) previousRef.current.disabled = false;
      if (nextRef.current) nextRef.current.disabled = false;
      if (liveRef.current) liveRef.current.textContent = "";
    };

    const teardown = (): void => {
      resize?.disconnect();
      resize = undefined;
      destroy?.();
      destroy = undefined;
      modules = undefined;
      const current = root;
      root = undefined;
      current?.unmount();
      reset();
    };

    const load = async (): Promise<Modules> => {
      const [player, composition] = await Promise.all([
        import("@remotion/player"),
        import("./AgentCarousel"),
      ]);
      return {
        Player: player.Player as unknown as PlayerComponent,
        AgentCarousel: composition.AgentCarousel,
      };
    };

    const setup = async (): Promise<void> => {
      const version = ++revision;
      teardown();
      if (prefersReducedMotion() || photos.length < 2) return;
      const loaded = await load();
      if (version !== revision || destroyed) return;
      modules = loaded;
      section.classList.add("is-enhanced");
      section.dataset.jcState = "enhanced";
      section.style.setProperty("--jc-travel", `${Math.round(travel())}px`);
      root = createRoot(host);
      draw();

      /**
       * The frame the scroll asks for, from the section's own rectangle: 0 at its top, the last
       * frame once a whole travel has passed, found afresh on every scroll so a late layout change
       * above can never leave the stage pinned in the wrong place.
       */
      const readTarget = (): number => {
        const distance = travel();
        if (distance <= 0) return 0;
        const progress = Math.min(1, Math.max(0, -section.getBoundingClientRect().top / distance));
        return progress * (total - 1);
      };

      /** Scrub toward the target with a short smoothing, like the prototype's 0.5 s scrub. */
      const tick = (): void => {
        const delta = target - frame;
        if (Math.abs(delta) < 0.06) {
          show(target);
          loop = 0;
          return;
        }
        show(frame + delta * SCRUB);
        loop = requestAnimationFrame(tick);
      };
      const wake = (): void => {
        if (!loop) loop = requestAnimationFrame(tick);
      };
      const update = (): void => {
        target = readTarget();
        wake();
      };

      /** Snap to the nearest journey once the scroll rests inside the pinned range. */
      const settle = (): void => {
        window.clearTimeout(snapTimer);
        snapTimer = window.setTimeout(() => {
          if (snapping || prefersReducedMotion()) return;
          const distance = travel();
          const progress = -section.getBoundingClientRect().top / distance;
          if (distance <= 0 || progress < -0.001 || progress > 1.001) return;
          const nearest = Math.round(progress * last) / last;
          if (Math.abs(nearest - progress) * distance < 8) return;
          snapping = true;
          window.scrollTo({
            top: window.scrollY + (nearest - progress) * distance,
            behavior: "smooth",
          });
          window.setTimeout(() => {
            snapping = false;
            update();
          }, 700);
        }, SNAP_DELAY);
      };

      const onScroll = (): void => {
        update();
        if (!snapping) settle();
      };
      const onResize = (): void => {
        section.style.setProperty("--jc-travel", `${Math.round(travel())}px`);
        draw();
        update();
      };
      /** Step from the journey the scroll is on now, not from a frame a scrub may still be chasing. */
      const go = (step: number): void => {
        const distance = travel();
        const progress =
          distance > 0 ? Math.min(1, Math.max(0, -section.getBoundingClientRect().top / distance)) : 0;
        const next = Math.min(last, Math.max(0, Math.round(progress * last) + step));
        window.clearTimeout(snapTimer);
        snapping = true;
        window.scrollTo({
          top: sectionTop() + distance * (next / last),
          behavior: prefersReducedMotion() ? "auto" : "smooth",
        });
        window.setTimeout(() => {
          snapping = false;
          update();
        }, 700);
      };
      const onPrevious = (): void => go(-1);
      const onNext = (): void => go(1);

      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("resize", onResize);
      previousRef.current?.addEventListener("click", onPrevious);
      nextRef.current?.addEventListener("click", onNext);
      resize = new ResizeObserver(() => draw());
      resize.observe(stage);
      destroy = () => {
        window.removeEventListener("scroll", onScroll);
        window.removeEventListener("resize", onResize);
        previousRef.current?.removeEventListener("click", onPrevious);
        nextRef.current?.removeEventListener("click", onNext);
        window.clearTimeout(snapTimer);
        if (loop) window.cancelAnimationFrame(loop);
        loop = 0;
      };

      show(0);
      update();
      requestAnimationFrame(() => update());
    };

    const start = (): void => {
      void setup().catch(() => {
        teardown();
        section.classList.remove("is-enhanced");
        section.dataset.jcState = "static";
      });
    };

    // The Player's chunk and the composition arrive only when the section nears the viewport.
    if (typeof IntersectionObserver === "function") {
      observer = new IntersectionObserver(
        (entries) => {
          if (!entries.some((entry) => entry.isIntersecting)) return;
          observer?.disconnect();
          observer = undefined;
          start();
        },
        { rootMargin: "200px 0px" },
      );
      observer.observe(section);
    } else {
      start();
    }

    const stop = onReducedMotionChange(() => {
      if (observer) return;
      start();
    });

    return () => {
      destroyed = true;
      revision++;
      stop();
      observer?.disconnect();
      observer = undefined;
      teardown();
      if (diagnostics) delete global.__journeyCarousel;
    };
    // The journeys are static data from the page; they never change at runtime.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section
      id="journeys"
      ref={sectionRef}
      className="jc"
      aria-labelledby="j-title"
      data-motion="Journey carousel"
      data-jc-state="static"
    >
      <div className="jc-stage" ref={stageRef}>
        <div className="jc-top">
          <div className={`${wrap} jc-head`}>
            <p className="jc-eyebrow">
              <span aria-hidden="true" className="jc-dot" />
              What your agent handles
            </p>
            <h2 className="jc-section-title" id="j-title">
              Built around the inbox <em>you already use.</em>
            </h2>
          </div>
          <div className="jc-caption" aria-hidden="true" ref={captionRef}>
            <h3 className="jc-title" />
            <p className="jc-lead" />
          </div>
        </div>
        <div className="jc-player" aria-hidden="true" ref={hostRef} />
        <div className="jc-controls">
          <span className="jc-prev-group">
            <button
              type="button"
              className="btn btn-icon btn-inverse jc-btn"
              ref={previousRef}
              aria-label="Previous journey"
            >
              <Icon name="previous" />
            </button>
            <span className="jc-count" data-jc-count ref={countRef} aria-hidden="true">
              01 / 0{journeys.length}
            </span>
          </span>
          <button type="button" className="btn btn-icon btn-inverse jc-btn" ref={nextRef} aria-label="Next journey">
            <Icon name="next" />
          </button>
        </div>
        <p className="jc-live sr-only" role="status" ref={liveRef} />
        <ol className="jc-list">
          {journeys.map((journey) => (
            <li className="jc-item" key={journey.image}>
              <img src={journey.image} alt={journey.alt} width="900" height="900" loading="lazy" />
              <h3 className="jc-title">{journey.title}</h3>
              <p className="jc-lead">{journey.body}</p>
            </li>
          ))}
        </ol>
        <p className="jc-credit">Photos: rawpixel and StockSnap (CC0).</p>
      </div>
    </section>
  );
}

export default function JourneyCarousel(props: { journeys: Journey[] }): ReactNode {
  return (
    <ErrorBoundary component="JourneyCarousel">
      <Carousel {...props} />
    </ErrorBoundary>
  );
}
