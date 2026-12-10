// Motion helpers for the landing (ticket 015, motion platform skill contract).
// prefersReducedMotion() is read before any scene or scroll library starts; startLenis() refuses
// to take over the scroll when the reader asked for reduced motion. The approved design uses
// native scroll, so no page calls startLenis(): Lenis is installed for the platform contract only.

type MediaQueryListLike = {
  matches: boolean;
  addEventListener?: (type: string, listener: (event: { matches: boolean }) => void) => void;
  removeEventListener?: (type: string, listener: (event: { matches: boolean }) => void) => void;
  addListener?: (listener: (event: { matches: boolean }) => void) => void;
  removeListener?: (listener: (event: { matches: boolean }) => void) => void;
};

const QUERY = "(prefers-reduced-motion: reduce)";

function mediaQuery(): MediaQueryListLike | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return null;
  return window.matchMedia(QUERY) as unknown as MediaQueryListLike;
}

/** True when the system asks for reduced motion. Safe on the server: it answers false without a window. */
export function prefersReducedMotion(): boolean {
  return mediaQuery()?.matches === true;
}

/** Subscribe to reduced-motion changes. Returns the unsubscribe function. */
export function onReducedMotionChange(callback: (reduced: boolean) => void): () => void {
  const query = mediaQuery();
  if (!query) return () => {};
  const listener = (event: { matches: boolean }) => callback(event.matches);
  if (typeof query.addEventListener === "function") {
    query.addEventListener("change", listener);
    return () => query.removeEventListener?.("change", listener);
  }
  query.addListener?.(listener);
  return () => query.removeListener?.(listener);
}

/** A throwaway canvas, so the probe never touches the hero canvas or a real GL context. */
export function hasWebGL(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("webgl2");
    // Release the probe context right away; some drivers cap the number of live contexts.
    const gl = context as WebGL2RenderingContext | null;
    gl?.getExtension?.("WEBGL_lose_context")?.loseContext?.();
    return Boolean(context);
  } catch {
    return false;
  }
}

/**
 * Start Lenis with GSAP's ticker, as the motion skill's contract requires. It returns null under
 * reduced motion (before Lenis is even loaded) and otherwise a stop function. A caller that wants
 * to tear it down can call the returned function; the landing never starts it because the approved
 * design keeps native scroll (architecture section 8b).
 */
export function startLenis(): (() => void) | null {
  if (prefersReducedMotion()) return null;
  if (typeof window === "undefined") return null;

  let cancelled = false;
  let stop: (() => void) | null = null;

  void (async () => {
    const [{ default: Lenis }, { gsap }, { ScrollTrigger }] = await Promise.all([
      import("lenis"),
      import("gsap"),
      import("gsap/ScrollTrigger"),
    ]);
    if (cancelled) return;
    gsap.registerPlugin(ScrollTrigger);
    const lenis = new Lenis();
    const tick = (time: number) => lenis.raf(time * 1000);
    lenis.on("scroll", ScrollTrigger.update);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    (window as unknown as { __lenisStarted?: boolean }).__lenisStarted = true;
    stop = () => {
      gsap.ticker.remove(tick);
      lenis.off("scroll", ScrollTrigger.update);
      lenis.destroy();
      (window as unknown as { __lenisStarted?: boolean }).__lenisStarted = false;
    };
  })();

  return () => {
    cancelled = true;
    stop?.();
    stop = null;
  };
}
