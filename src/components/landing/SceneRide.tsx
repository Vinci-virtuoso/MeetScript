// The How it works scene ride (ticket 031). Ported from .lavish/prototype-src/motion/steps-scroll.mjs:
// from 768 px wide and 600 px tall GSAP ScrollTrigger pins the section and scrubs a horizontal track
// through three scenes with a progress rail, a snap per scene (inertia and directional both false)
// and a velocity skew capped at 7 degrees; below that size each scene scrubs vertically with no pin.
// The markup is the finished state, so no JavaScript and reduced motion show every scene complete.
// Every ScrollTrigger and matchMedia lives inside gsap.context() and is reverted on unmount.
import { useEffect, useRef, type ReactNode } from "react";
import { ErrorBoundary } from "../ErrorBoundary";
import { onReducedMotionChange, prefersReducedMotion } from "../../lib/motion";

export type SceneStep = { num: string; title: string; body: string };

type RideSnapshot = {
  state: "static" | "pinned" | "stacked";
  progress: number;
  pinned: boolean;
  skew: number;
  snap: { inertia: boolean; directional: boolean } | null;
};

type Trigger = { progress: number; getVelocity(): number };
type Gsap = typeof import("gsap").gsap;

const wrap = "mx-auto w-full max-w-[var(--layout-site)] px-4 md:px-8 min-[1200px]:px-12";
const eyebrow =
  "inline-flex flex-wrap items-center gap-x-3 gap-y-2 font-mono text-caption uppercase tracking-eyebrow text-text-muted";
const sectionTitle =
  "font-heading text-title-sm font-normal leading-title tracking-title text-text md:text-title min-[1200px]:text-display-sm";
const lead = "text-lead leading-relaxed text-text-muted";
const chip =
  "inline-flex min-h-6 items-center rounded-full bg-surface-subtle px-2 text-caption font-medium leading-none text-text";

const RAIL = [
  { num: "01", label: "Invite" },
  { num: "02", label: "Attend" },
  { num: "03", label: "Receive" },
];

const ICONS = {
  stop: <rect x="6.5" y="6.5" width="11" height="11" rx="2" />,
  micOff: (
    <>
      <path d="M9 9v2.5a3 3 0 0 0 5.1 2.1M15 10V6.5a3 3 0 0 0-5.6-1.5" />
      <path d="M6.5 11.5a5.5 5.5 0 0 0 9.4 3.9M17.5 11.5a5.5 5.5 0 0 1-.3 1.8M12 17v3M4 4l16 16" />
    </>
  ),
  cameraOff: (
    <path d="M14.5 8.5V8a2 2 0 0 0-2-2H8M4.6 6.6A2 2 0 0 0 4 8v8a2 2 0 0 0 2 2h8.5a2 2 0 0 0 1.4-.6M18.5 9.5 20 8.5v7l-1.5-1M4 4l16 16" />
  ),
  people: (
    <>
      <circle cx="9" cy="9" r="3" />
      <path d="M3.5 19a5.5 5.5 0 0 1 11 0M15.5 6.2a3 3 0 0 1 0 5.6M17 14.2a5.5 5.5 0 0 1 3.5 4.8" />
    </>
  ),
  chat: (
    <>
      <path d="M5 18.5V6.5A2.5 2.5 0 0 1 7.5 4h9A2.5 2.5 0 0 1 19 6.5v7a2.5 2.5 0 0 1-2.5 2.5H9z" />
      <path d="M9 9h6M9 12h4" />
    </>
  ),
  leave: (
    <>
      <rect x="7" y="3.5" width="10" height="17" rx="2.5" />
      <path d="M11 17.5h2" />
    </>
  ),
} as const;

function Icon({ name, className = "size-4" }: { name: keyof typeof ICONS; className?: string }): ReactNode {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

function InviteScene(): ReactNode {
  return (
    <div className="sx-invite">
      <p className="sx-invite-row font-mono text-meta text-text-muted">Invitation · Google Calendar</p>
      <p className="sx-invite-row sx-invite-title">Design crit: onboarding flow v3</p>
      <p className="sx-invite-row text-sm text-text-muted">Wed 9 Dec · 14:00-14:45 GMT · Google Meet</p>
      <div className="sx-invite-row sx-guests">
        <span className="text-sm text-text-muted">Guests</span>
        <span className={chip}>Priya Raman</span>
        <span className={chip}>Dmitri Volkov</span>
        <span className={`${chip} sx-agent-chip gap-1 bg-accent-subtle`}>
          <span className="size-2 rounded-full bg-brand" />
          <span className="font-mono [overflow-wrap:anywhere]">7k2q9f@agent.meetscript.app</span>
        </span>
      </div>
      <span className="sx-stamp">Approved</span>
    </div>
  );
}

function AttendScene(): ReactNode {
  return (
    <div className="sx-call">
      <img className="sx-call-bg" src="/landing/meeting.jpg" alt="" width="900" height="900" loading="lazy" />
      <div className="sx-meet">
        <div className="sx-stopbar">
          <span className="rec" />
          <span className="sx-call-title">
            <b>Design crit</b>
            <span className="sx-time">12:48</span>
          </span>
          <span className="sx-stop">
            <Icon name="stop" />
            Stop recording
          </span>
        </div>
        <div className="sx-grid">
          <div className="sx-tile">
            <span className="sx-avatar">PR</span>
            <span>Priya Raman</span>
            <span className="sx-tile-tag">Host</span>
          </div>
          <div className="sx-tile">
            <span className="sx-avatar">DV</span>
            <span>Dmitri Volkov</span>
          </div>
          <div className="sx-tile">
            <span className="sx-avatar">MO</span>
            <span>Maya Okafor</span>
          </div>
          <div className="sx-tile is-agent">
            <span className="sx-ring" />
            <span className="sx-avatar">MS</span>
            <span className="font-semibold">MeetScript - recording</span>
            <span className="sx-tile-state">
              <Icon name="micOff" />
              <Icon name="cameraOff" />
              Mic and camera off
            </span>
          </div>
        </div>
        <div className="sx-dock">
          <span className="sx-dock-btn">
            <Icon name="micOff" />
          </span>
          <span className="sx-dock-btn">
            <Icon name="cameraOff" />
          </span>
          <span className="sx-dock-btn">
            <Icon name="people" />
          </span>
          <span className="sx-dock-btn">
            <Icon name="chat" />
          </span>
          <span className="sx-dock-btn is-leave">
            <Icon name="leave" />
          </span>
        </div>
      </div>
      <p className="sx-toast">Priya Raman admitted your agent</p>
    </div>
  );
}

function ReceiveScene(): ReactNode {
  const lines: [string, string][] = [
    ["03:12", "Stop is under the fold on phones."],
    ["03:24", "Keep recording controls at the top."],
    ["11:08", "Test the links with five people."],
  ];
  return (
    <div className="sx-receipts">
      <div className="sx-transcript">
        {lines.map(([time, line]) => (
          <p className="sx-line" key={time}>
            <span className="font-mono text-meta text-text-muted">{time}</span>
            {line}
          </p>
        ))}
      </div>
      <svg className="sx-link" viewBox="0 0 120 200" preserveAspectRatio="none" aria-hidden="true">
        <path d="M2 70 C 60 70, 60 40, 118 40" />
        <path d="M2 150 C 60 150, 60 120, 118 120" />
      </svg>
      <div className="sx-sheet">
        <p className="sx-sheet-label">Minutes</p>
        <p className="sx-minute">
          Decision: controls stay at the top <span className="sx-stub">03:24 ↗</span>
        </p>
        <p className="sx-minute">
          Action: test with five participants <span className="sx-stub">11:08 ↗</span>
        </p>
      </div>
      <div className="sx-mails">
        {["To Priya", "To Dmitri", "To Maya", "To Alex"].map((tag) => (
          <span className="sx-mail" key={tag}>
            {tag}
          </span>
        ))}
      </div>
    </div>
  );
}

const SCENES: Record<string, () => ReactNode> = {
  invite: InviteScene,
  attend: AttendScene,
  receive: ReceiveScene,
};
const KINDS = ["invite", "attend", "receive"];

/** Each scene's "from" state; the CSS holds the finished state. Ported from the prototype. */
function sceneTimeline(gsap: Gsap, panel: HTMLElement) {
  const q = (selector: string): Element[] => Array.from(panel.querySelectorAll(selector));
  const timeline = gsap.timeline({ defaults: { ease: "power3.out" } });
  timeline
    .from(q(".sx-num"), { yPercent: 60, autoAlpha: 0, duration: 0.6 }, 0)
    .from(q(".sx-copy > :not(.sx-num)"), { y: 36, autoAlpha: 0, stagger: 0.08, duration: 0.5 }, 0.1);
  const kind = panel.dataset.sx;
  if (kind === "invite") {
    timeline
      .from(q(".sx-invite"), { x: 160, rotate: 9, autoAlpha: 0, duration: 0.7 }, 0.05)
      .from(q(".sx-invite-row"), { x: 30, autoAlpha: 0, stagger: 0.07, duration: 0.35 }, 0.35)
      .from(
        q(".sx-agent-chip"),
        { scale: 0, transformOrigin: "left center", ease: "back.out(2.4)", duration: 0.4 },
        0.65,
      )
      .from(q(".sx-stamp"), { scale: 2.6, rotate: -28, autoAlpha: 0, ease: "power4.in", duration: 0.32 }, 0.95)
      .to(q(".sx-invite"), { keyframes: { x: [0, 7, -5, 3, 0] }, duration: 0.22, ease: "none" }, 1.27);
  } else if (kind === "attend") {
    timeline
      .from(q(".sx-call-bg"), { scale: 1.18, autoAlpha: 0, duration: 0.7 }, 0)
      .from(q(".sx-meet"), { y: 50, scale: 0.94, autoAlpha: 0, duration: 0.55 }, 0.1)
      .from(q(".sx-tile:not(.is-agent)"), { scale: 0.6, autoAlpha: 0, stagger: 0.08, duration: 0.45 }, 0.25)
      .from(
        q(".sx-tile.is-agent"),
        { yPercent: 120, rotate: -6, autoAlpha: 0, ease: "back.out(1.6)", duration: 0.6 },
        0.45,
      )
      .from(q(".sx-ring"), { scale: 1.35, autoAlpha: 0, duration: 0.4 }, 0.85)
      .from(q(".sx-stopbar"), { yPercent: -140, autoAlpha: 0, duration: 0.45 }, 0.95)
      .from(q(".sx-dock-btn"), { y: 20, autoAlpha: 0, stagger: 0.05, duration: 0.3 }, 1.05)
      .from(q(".sx-toast"), { y: 30, autoAlpha: 0, duration: 0.4 }, 1.2);
  } else {
    timeline
      .from(q(".sx-line"), { x: -40, autoAlpha: 0, stagger: 0.1, duration: 0.4 }, 0.05)
      .from(q(".sx-sheet"), { x: 90, rotate: 5, autoAlpha: 0, duration: 0.55 }, 0.3)
      .from(
        q(".sx-link path") as SVGPathElement[],
        {
          strokeDashoffset: (_index: number, target: Element) => (target as SVGPathElement).getTotalLength(),
          stagger: 0.12,
          duration: 0.5,
          ease: "none",
        },
        0.75,
      )
      .from(q(".sx-stub"), { scale: 0.4, autoAlpha: 0, stagger: 0.12, ease: "back.out(2)", duration: 0.3 }, 0.9)
      .from(q(".sx-mail"), { x: -40, y: 40, autoAlpha: 0, stagger: 0.07, duration: 0.4 }, 1.2);
  }
  return timeline;
}

/** The connector paths start drawn; the scene's timeline draws them from the transcript to the stubs. */
function prepareLinks(panel: HTMLElement): void {
  for (const path of Array.from(panel.querySelectorAll<SVGPathElement>(".sx-link path"))) {
    const length = path.getTotalLength();
    path.style.strokeDasharray = `${length}`;
    path.style.strokeDashoffset = "0";
  }
}

function Ride({ scenes }: { scenes: SceneStep[] }): ReactNode {
  const sectionRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    let revision = 0;
    let context: { revert(): void } | undefined;
    let progress = 0;
    let skew = 0;
    let snap: RideSnapshot["snap"] = null;
    const diagnosticHost = window as unknown as { __sceneRide?: () => RideSnapshot };
    const diagnostics = Boolean(import.meta.env.DEV || import.meta.env.SCENE_RIDE_DIAGNOSTICS);
    const read = (): RideSnapshot => ({
      state: (section.dataset.sxState as RideSnapshot["state"]) ?? "static",
      progress,
      pinned: section.dataset.sxState === "pinned",
      skew,
      snap,
    });
    if (diagnostics) diagnosticHost.__sceneRide = read;

    const reset = (): void => {
      section.classList.remove("is-horizontal");
      section.removeAttribute("style");
      section.dataset.sxState = "static";
      progress = 0;
      skew = 0;
      snap = null;
    };

    const setup = async (): Promise<void> => {
      const version = ++revision;
      context?.revert();
      context = undefined;
      reset();
      if (prefersReducedMotion()) return;
      const [{ gsap }, { ScrollTrigger }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger")]);
      if (version !== revision) return;
      gsap.registerPlugin(ScrollTrigger);
      section.classList.add("is-enhanced");
      context = gsap.context(() => {
        const pin = section.querySelector<HTMLElement>(".sx-pin");
        const viewport = section.querySelector<HTMLElement>(".sx-viewport");
        const track = section.querySelector<HTMLElement>(".sx-track");
        const fill = section.querySelector<HTMLElement>(".sx-rail-fill");
        if (!pin || !viewport || !track || !fill) return;
        const panels = Array.from(section.querySelectorAll<HTMLElement>(".sx-panel"));
        const marks = Array.from(section.querySelectorAll<HTMLElement>(".sx-rail-mark"));
        panels.forEach(prepareLinks);

        const media = gsap.matchMedia();
        media.add(
          { wide: "(min-width: 768px) and (min-height: 600px)", narrow: "(max-width: 767px), (max-height: 599px)" },
          (scope) => {
            if (scope.conditions?.wide) {
              section.classList.add("is-horizontal");
              section.dataset.sxState = "pinned";
              const size = (): void => section.style.setProperty("--sx-w", `${viewport.clientWidth}px`);
              size();
              ScrollTrigger.addEventListener("refreshInit", size);
              const distance = (): number => viewport.clientWidth * (panels.length - 1);
              const applySkew = gsap.quickTo(track, "skewX", { duration: 0.35, ease: "power3" });
              // The skew follows the scroll velocity and settles to level as soon as scrolling stops,
              // even when a scroll jump ends without a scrub tween to complete.
              let levelTimer: number | undefined;
              const level = (): void => {
                window.clearTimeout(levelTimer);
                levelTimer = window.setTimeout(() => {
                  skew = 0;
                  applySkew(0);
                }, 200);
              };
              snap = { inertia: false, directional: false };
              const ride = gsap.to(track, {
                x: () => -distance(),
                ease: "none",
                scrollTrigger: {
                  trigger: section,
                  pin,
                  start: "top top",
                  end: () => `+=${Math.round(distance() * 1.25)}`,
                  scrub: 0.8,
                  invalidateOnRefresh: true,
                  anticipatePin: 1,
                  snap: {
                    snapTo: 1 / (panels.length - 1),
                    inertia: false,
                    directional: false,
                    duration: { min: 0.3, max: 0.8 },
                    delay: 0.12,
                    ease: "power2.inOut",
                  },
                  onUpdate: (self: Trigger) => {
                    progress = self.progress;
                    fill.style.transform = `scaleX(${self.progress})`;
                    const at = Math.round(self.progress * (panels.length - 1));
                    marks.forEach((mark, index) => mark.classList.toggle("is-on", index <= at));
                    skew = gsap.utils.clamp(-7, 7, self.getVelocity() / -420);
                    applySkew(skew);
                    level();
                  },
                  onScrubComplete: () => {
                    window.clearTimeout(levelTimer);
                    skew = 0;
                    applySkew(0);
                  },
                },
              });
              panels.forEach((panel, index) => {
                gsap.fromTo(
                  panel.querySelector(".sx-num"),
                  { xPercent: 35 },
                  {
                    xPercent: -35,
                    ease: "none",
                    scrollTrigger: {
                      trigger: panel,
                      containerAnimation: ride,
                      start: "left right",
                      end: "right left",
                      scrub: true,
                    },
                  },
                );
                const timeline = sceneTimeline(gsap, panel);
                if (index === 0) {
                  // The first scene plays as the section arrives, before the track starts moving.
                  ScrollTrigger.create({
                    trigger: section,
                    start: "top 75%",
                    end: "top top",
                    scrub: 0.6,
                    animation: timeline,
                  });
                } else {
                  ScrollTrigger.create({
                    trigger: panel,
                    containerAnimation: ride,
                    start: "left 85%",
                    end: "left 20%",
                    scrub: 0.6,
                    animation: timeline,
                  });
                }
              });
              requestAnimationFrame(() => {
                if (version === revision) ScrollTrigger.refresh();
              });
              return () => {
                window.clearTimeout(levelTimer);
                ScrollTrigger.removeEventListener("refreshInit", size);
                section.style.removeProperty("--sx-w");
                section.classList.remove("is-horizontal");
                section.dataset.sxState = "static";
                fill.style.removeProperty("transform");
                marks.forEach((mark, index) => mark.classList.toggle("is-on", index === 0));
                gsap.set(track, { clearProps: "transform" });
                progress = 0;
                skew = 0;
                snap = null;
              };
            }
            section.dataset.sxState = "stacked";
            panels.forEach((panel) => {
              ScrollTrigger.create({
                trigger: panel,
                start: "top 82%",
                end: "center 55%",
                scrub: 0.6,
                animation: sceneTimeline(gsap, panel),
              });
            });
            return () => {
              section.dataset.sxState = "static";
            };
          },
        );
      }, section);
    };

    void setup().catch(() => {
      context?.revert();
      context = undefined;
      section.classList.remove("is-enhanced");
      reset();
    });

    const stop = onReducedMotionChange(() => {
      void setup().catch(() => undefined);
    });

    return () => {
      revision++;
      stop();
      context?.revert();
      context = undefined;
      section.classList.remove("is-enhanced");
      reset();
      if (diagnostics) delete diagnosticHost.__sceneRide;
    };
  }, []);

  return (
    <section
      id="how"
      ref={sectionRef}
      className="sx"
      aria-labelledby="how-title"
      data-motion="Steps scene"
      data-sx-state="static"
    >
      <div className="sx-pin">
        <div className={`${wrap} sx-head`}>
          <div className="sx-section-head">
            <p className={eyebrow}>
              <span aria-hidden="true" className="size-2 rounded-full bg-brand" />
              How it works
            </p>
            <h2 className={`${sectionTitle} sx-section-title`} id="how-title">
              Three steps, <em>no new habits.</em>
            </h2>
          </div>
          <div className="sx-rail" aria-hidden="true">
            <span className="sx-rail-line">
              <i className="sx-rail-fill" />
            </span>
            {RAIL.map((mark, index) => (
              <span className={`sx-rail-mark${index === 0 ? " is-on" : ""}`} key={mark.num}>
                <b>{mark.num}</b>
                {mark.label}
              </span>
            ))}
          </div>
        </div>
        <div className="sx-viewport">
          <ol className="sx-track">
            {scenes.map((scene, index) => {
              const kind = KINDS[index] ?? "invite";
              const Visual = SCENES[kind];
              return (
                <li className="sx-panel" data-sx={kind} key={scene.num}>
                  <div className="sx-copy">
                    <span className="sx-num" aria-hidden="true">
                      {scene.num}
                    </span>
                    <h3 className="sx-title">{scene.title}</h3>
                    <p className={lead}>{scene.body}</p>
                  </div>
                  <div className="sx-visual" aria-hidden="true">
                    <Visual />
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </section>
  );
}

export default function SceneRide(props: { scenes: SceneStep[] }): ReactNode {
  return (
    <ErrorBoundary component="SceneRide">
      <Ride {...props} />
    </ErrorBoundary>
  );
}
