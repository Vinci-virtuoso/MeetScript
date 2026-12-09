import {gsap} from 'gsap';
import {ScrollTrigger} from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

// Each scene's "from" state. CSS holds the finished state, so no-JS and reduced motion
// readers see every step complete.
function sceneTimeline(panel) {
  const q = gsap.utils.selector(panel);
  const tl = gsap.timeline({defaults: {ease: 'power3.out'}});
  tl.from(q('.sx-num'), {yPercent: 60, autoAlpha: 0, duration: 0.6}, 0)
    .from(q('.sx-copy > :not(.sx-num)'), {y: 36, autoAlpha: 0, stagger: 0.08, duration: 0.5}, 0.1);
  const kind = panel.dataset.sx;
  if (kind === 'invite') {
    tl.from(q('.sx-invite'), {x: 160, rotate: 9, autoAlpha: 0, duration: 0.7}, 0.05)
      .from(q('.sx-invite-row'), {x: 30, autoAlpha: 0, stagger: 0.07, duration: 0.35}, 0.35)
      .from(q('.sx-agent-chip'), {scale: 0, transformOrigin: 'left center', ease: 'back.out(2.4)', duration: 0.4}, 0.65)
      .from(q('.sx-stamp'), {scale: 2.6, rotate: -28, autoAlpha: 0, ease: 'power4.in', duration: 0.32}, 0.95)
      .to(q('.sx-invite'), {keyframes: {x: [0, 7, -5, 3, 0]}, duration: 0.22, ease: 'none'}, 1.27);
  } else if (kind === 'attend') {
    tl.from(q('.sx-call-bg'), {scale: 1.18, autoAlpha: 0, duration: 0.7}, 0)
      .from(q('.sx-meet'), {y: 50, scale: 0.94, autoAlpha: 0, duration: 0.55}, 0.1)
      .from(q('.sx-tile:not(.is-agent)'), {scale: 0.6, autoAlpha: 0, stagger: 0.08, duration: 0.45}, 0.25)
      .from(q('.sx-tile.is-agent'), {yPercent: 120, rotate: -6, autoAlpha: 0, ease: 'back.out(1.6)', duration: 0.6}, 0.45)
      .from(q('.sx-ring'), {scale: 1.35, autoAlpha: 0, duration: 0.4}, 0.85)
      .from(q('.sx-stopbar'), {yPercent: -140, autoAlpha: 0, duration: 0.45}, 0.95)
      .from(q('.sx-dock-btn'), {y: 20, autoAlpha: 0, stagger: 0.05, duration: 0.3}, 1.05)
      .from(q('.sx-toast'), {y: 30, autoAlpha: 0, duration: 0.4}, 1.2);
  } else {
    tl.from(q('.sx-line'), {x: -40, autoAlpha: 0, stagger: 0.1, duration: 0.4}, 0.05)
      .from(q('.sx-sheet'), {x: 90, rotate: 5, autoAlpha: 0, duration: 0.55}, 0.3)
      .from(q('.sx-link path'), {strokeDashoffset: (i, el) => el.getTotalLength(), stagger: 0.12, duration: 0.5, ease: 'none'}, 0.75)
      .from(q('.sx-stub'), {scale: 0.4, autoAlpha: 0, stagger: 0.12, ease: 'back.out(2)', duration: 0.3}, 0.9)
      .from(q('.sx-mail'), {x: -40, y: 40, autoAlpha: 0, stagger: 0.07, duration: 0.4}, 1.2);
  }
  return tl;
}

function prepareLinks(panel) {
  panel.querySelectorAll('.sx-link path').forEach(path => {
    const length = path.getTotalLength();
    path.style.strokeDasharray = `${length}`;
    path.style.strokeDashoffset = '0';
  });
}

export function mountStepsScroll(root) {
  const section = root.querySelector('.sx');
  if (!section) return null;
  const pin = section.querySelector('.sx-pin');
  const viewport = section.querySelector('.sx-viewport');
  const track = section.querySelector('.sx-track');
  const panels = [...section.querySelectorAll('.sx-panel')];
  const fill = section.querySelector('.sx-rail-fill');
  const marks = [...section.querySelectorAll('.sx-rail-mark')];
  panels.forEach(prepareLinks);
  section.classList.add('is-enhanced');

  const mm = gsap.matchMedia();
  mm.add({wide: '(min-width: 768px) and (min-height: 600px)', narrow: '(max-width: 767px), (max-height: 599px)'}, ({conditions}) => {
    if (conditions.wide) {
      section.classList.add('is-horizontal');
      const size = () => section.style.setProperty('--sx-w', `${viewport.clientWidth}px`);
      size();
      ScrollTrigger.addEventListener('refreshInit', size);
      const distance = () => viewport.clientWidth * (panels.length - 1);
      const skew = gsap.quickTo(track, 'skewX', {duration: 0.35, ease: 'power3'});
      const ride = gsap.to(track, {
        x: () => -distance(), ease: 'none',
        scrollTrigger: {
          trigger: section, pin, start: 'top top', end: () => `+=${Math.round(distance() * 1.25)}`,
          scrub: 0.8, invalidateOnRefresh: true, anticipatePin: 1,
          snap: {snapTo: 1 / (panels.length - 1), inertia: false, directional: false, duration: {min: 0.3, max: 0.8}, delay: 0.12, ease: 'power2.inOut'},
          onUpdate: self => {
            fill.style.transform = `scaleX(${self.progress})`;
            const at = Math.round(self.progress * (panels.length - 1));
            marks.forEach((mark, i) => mark.classList.toggle('is-on', i <= at));
            skew(gsap.utils.clamp(-7, 7, self.getVelocity() / -420));
          },
          onScrubComplete: () => skew(0),
        },
      });
      panels.forEach((panel, i) => {
        gsap.fromTo(panel.querySelector('.sx-num'), {xPercent: 35}, {
          xPercent: -35, ease: 'none',
          scrollTrigger: {trigger: panel, containerAnimation: ride, start: 'left right', end: 'right left', scrub: true},
        });
        const tl = sceneTimeline(panel);
        if (i === 0) {
          // The first scene plays as the section arrives, before the track starts moving.
          ScrollTrigger.create({trigger: section, start: 'top 75%', end: 'top top', scrub: 0.6, animation: tl});
        } else {
          ScrollTrigger.create({trigger: panel, containerAnimation: ride, start: 'left 85%', end: 'left 20%', scrub: 0.6, animation: tl});
        }
      });
      return () => { ScrollTrigger.removeEventListener('refreshInit', size); section.style.removeProperty('--sx-w'); section.classList.remove('is-horizontal'); gsap.set(track, {clearProps: 'transform'}); };
    }
    panels.forEach(panel => ScrollTrigger.create({
      trigger: panel, start: 'top 82%', end: 'center 55%', scrub: 0.6, animation: sceneTimeline(panel),
    }));
    return undefined;
  });
  return () => { mm.revert(); section.classList.remove('is-enhanced'); };
}
