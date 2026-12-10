// The hero typewriter island. The poster paints first and stays the largest contentful paint; only
// after it has decoded, the stage is visible and the browser is idle does three.js arrive through a
// dynamic import that returns the ported scene from .lavish/prototype-src/tw/. The canvas fades in
// over the poster after its own first rendered frame. Under reduced motion the poster stays with
// "Start the typewriter"; without WebGL (or after a lost context) it stays with a one-line note.
import { useEffect, useRef, useState } from "react";
import { ErrorBoundary } from "../ErrorBoundary";
import HeroControls from "./HeroControls";
import { hasWebGL, onReducedMotionChange, prefersReducedMotion } from "../../lib/motion";
import type { Ink, SceneApi } from "./typewriter";

const POSTER_ALT =
  "A vermilion typewriter with a sheet of sample minutes for a product design review. The decision to keep recording controls at the top on mobile and two actions each end in a vermilion time stamp that points to the transcript.";
const INITIAL_COUNTER =
  '<b>Sheet 001</b> / Ln 13 · Col 22 / 46 words<span class="cursor" aria-hidden="true"></span>';

type StageState = "poster" | "reduced" | "nowebgl" | "live";

function Stage({ label }: { label?: string }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);
  const sheetRef = useRef<HTMLTextAreaElement>(null);
  const counterRef = useRef<HTMLParagraphElement>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const apiRef = useRef<SceneApi | null>(null);
  const startRef = useRef<(reduced: boolean) => void>(() => {});
  const [ink, setInk] = useState<Ink>("type");
  const [sound, setSound] = useState(false);

  useEffect(() => {
    const stage = stageRef.current!;
    const frame = frameRef.current!;
    const host = hostRef.current!;
    const poster = frame.querySelector("img");
    let alive = true;
    let pending = false;
    let visible = false;
    let instance: SceneApi | null = null;
    let cancelIdle = () => {};

    const publish = (state: StageState) => {
      stage.dataset.twState = state;
    };
    const fallBack = (state: StageState) => {
      host.dataset.sceneState = state === "nowebgl" ? "fallback" : "poster";
      publish(state);
    };

    async function start(reduced: boolean) {
      if (!alive || instance || pending) return;
      pending = true;
      try {
        if (poster && !poster.complete) await poster.decode().catch(() => {});
        // Two frames of the poster, then the idle callback: the first paint is never delayed.
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
        if (!alive) return;
        const { mount } = await import("./typewriter");
        if (!alive) return;
        const mounted = await mount({
          stage,
          frame,
          host,
          label: labelRef.current,
          input: sheetRef.current,
          counter: counterRef.current,
          status: statusRef.current,
          reduced,
          onInk: setInk,
          onSound: setSound,
        });
        if (!alive) {
          mounted.destroy();
          return;
        }
        instance = mounted;
        apiRef.current = mounted;
      } catch {
        if (alive) fallBack("nowebgl");
      } finally {
        pending = false;
      }
    }

    startRef.current = (reduced: boolean) => {
      void start(reduced);
    };

    function schedule() {
      if (!alive || instance || pending) return;
      if (prefersReducedMotion()) {
        fallBack("reduced");
        return;
      }
      if (!hasWebGL()) {
        fallBack("nowebgl");
        return;
      }
      if (!visible || document.hidden) return;
      const idle = (
        callback: () => void,
      ) => {
        if (typeof window.requestIdleCallback === "function") {
          const handle = window.requestIdleCallback(callback, { timeout: 800 });
          return () => window.cancelIdleCallback(handle);
        }
        const handle = window.setTimeout(callback, 200);
        return () => window.clearTimeout(handle);
      };
      cancelIdle = idle(() => {
        if (alive && visible && !document.hidden) void start(false);
      });
    }

    const observer = new IntersectionObserver((entries) => {
      visible = entries.some((entry) => entry.isIntersecting);
      if (visible) schedule();
    });
    observer.observe(stage);
    const onVisibility = () => {
      if (!document.hidden) schedule();
    };
    document.addEventListener("visibilitychange", onVisibility);
    const unsubscribe = onReducedMotionChange((reduced) => {
      if (!reduced) {
        schedule();
        return;
      }
      instance?.destroy();
      instance = null;
      apiRef.current = null;
      fallBack("reduced");
    });
    schedule();

    return () => {
      alive = false;
      cancelIdle();
      unsubscribe();
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      instance?.destroy();
      instance = null;
      apiRef.current = null;
      startRef.current = () => {};
    };
  }, []);

  const onAction = (name: "type" | "return" | "feed" | "sheet" | "sound") => {
    const api = apiRef.current;
    if (!api) {
      if (name === "type") sheetRef.current?.focus();
      return;
    }
    api.action(name);
  };
  const onInk = (next: Ink) => {
    setInk(next);
    apiRef.current?.setInk(next);
  };
  const onHover = (action: string | null, fromFocus = false) => {
    apiRef.current?.hover(action, fromFocus);
  };
  const startReduced = () => startRef.current(true);

  return (
    <div
      ref={stageRef}
      className="tw-stage min-w-0"
      data-scene="typewriter"
      data-tw-state="poster"
      data-motion="Hero scene"
      data-label={label}
    >
      <div ref={frameRef} className="tw-frame">
        <picture>
          <source
            type="image/avif"
            srcSet="/hero-poster-780.avif 780w, /hero-poster.avif 1120w"
            sizes="(min-width:1200px) 672px, 100vw"
          />
          <img
            className="hero-poster"
            src="/hero-poster.webp"
            srcSet="/hero-poster-780.webp 780w, /hero-poster.webp 1120w"
            sizes="(min-width:1200px) 672px, 100vw"
            width={1120}
            height={960}
            fetchPriority="high"
            decoding="async"
            alt={POSTER_ALT}
          />
        </picture>
        <div ref={hostRef} className="absolute inset-0" data-scene-state="poster" aria-hidden="true" />
        <span ref={labelRef} className="tw-label" data-visible="false" aria-hidden="true" />
      </div>
      <span className="stage-chip">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="size-4 shrink-0"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="8.5" />
          <path d="M12 11v5M12 8h.01" />
        </svg>
        <span className="chip-idle">Sample sheet · local demo, not a live recording</span>
        <span className="chip-typing">Typing on the sample sheet · Esc to stop</span>
      </span>
      <label className="sr-only" htmlFor="tw-input">
        Type on the sample sheet
      </label>
      <textarea
        ref={sheetRef}
        className="tw-input"
        id="tw-input"
        rows={2}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
      />
      <p ref={statusRef} className="sr-only" role="status" data-tw="status" />
      <div className="mt-2 flex flex-col items-start gap-2">
        <p
          ref={counterRef}
          className="sheet-counter"
          data-tw="counter"
          aria-hidden="true"
          dangerouslySetInnerHTML={{ __html: INITIAL_COUNTER }}
        />
        <HeroControls ink={ink} sound={sound} onAction={onAction} onInk={onInk} onHover={onHover} />
        <p className="tw-note tw-note-reduced">
          Motion is reduced on this device, so this is a still frame.
          <button
            type="button"
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border-control px-4 text-sm font-semibold text-text"
            data-tw-action="start"
            onClick={startReduced}
          >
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
              <rect x="3" y="6" width="18" height="12" rx="2.5" />
              <path d="M7 10h.01M10.5 10h.01M14 10h.01M17.5 10h.01M8 14.5h8" />
            </svg>
            Start the typewriter
          </button>
        </p>
        <p className="tw-note tw-note-nowebgl">
          This browser cannot draw the 3D typewriter, so this is a still frame of the sample sheet.
        </p>
      </div>
    </div>
  );
}

export default function HeroScene(props: { label?: string }) {
  return (
    <ErrorBoundary component="HeroScene">
      <Stage {...props} />
    </ErrorBoundary>
  );
}
