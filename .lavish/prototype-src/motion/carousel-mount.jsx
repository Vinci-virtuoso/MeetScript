import React from 'react';
import {createRoot} from 'react-dom/client';
import {Player} from '@remotion/player';
import {gsap} from 'gsap';
import {ScrollTrigger} from 'gsap/ScrollTrigger';
import {AgentCarousel, SLIDE_FRAMES, totalFrames} from './AgentCarousel.jsx';

gsap.registerPlugin(ScrollTrigger);

const token = (el, name) => getComputedStyle(el).getPropertyValue(name).trim();

// Scroll-pinned journey carousel: native scroll seeks a Remotion Player frame by frame.
export function mountJourneyCarousel(root) {
  const section = root.querySelector('.jc');
  if (!section) return null;
  const stage = section.querySelector('.jc-stage');
  const host = section.querySelector('.jc-player');
  const items = [...section.querySelectorAll('.jc-item')];
  const photos = items.map(item => item.querySelector('img').src);
  const titles = section.querySelector('.jc-caption');
  const counter = section.querySelector('[data-jc-count]');
  const live = section.querySelector('.jc-live');
  const [prev, next] = ['[data-jc-prev]', '[data-jc-next]'].map(s => section.querySelector(s));
  const total = totalFrames(photos.length);
  const last = photos.length - 1;

  section.classList.add('is-enhanced');
  // The composition draws with the same tokens as the page: colours, mono face, type
  // sizes, radius and elevation are read from the live CSS custom properties.
  const px = name => parseFloat(token(root, name)) * (token(root, name).endsWith('rem') ? parseFloat(getComputedStyle(document.documentElement).fontSize) : 1);
  const theme = () => ({
    stages: [1, 2, 3, 4].map(n => token(root, `--color-stage-${n}`)),
    text: token(root, '--color-stage-text'),
    muted: token(root, '--color-stage-muted'),
    ink: token(root, '--color-band'),
    mono: token(root, '--font-mono') || 'monospace',
    label: px(stage.clientWidth < 640 ? '--text-caption' : '--text-meta'),
    chip: px(stage.clientWidth < 640 ? '--text-caption' : '--text-meta'),
    radius: token(root, '--radius-sm'),
    hairline: px('--border-hairline'),
    trackingEyebrow: token(root, '--tracking-eyebrow'),
    trackingLabel: token(root, '--tracking-label'),
    shadowChip: token(root, '--shadow-md'),
    shadowPhoto: token(root, '--shadow-lg'),
  });
  const reactRoot = createRoot(host);
  const ref = React.createRef();
  let size = {w: 0, h: 0};
  // Space the HTML title block needs above the ring: measured with the longest caption,
  // so the photo keeps one size across journeys.
  function clearance() {
    const h3 = titles.querySelector('h3'), p = titles.querySelector('p');
    const keep = [h3.textContent, p.textContent];
    let most = 0;
    for (const item of items) {
      h3.textContent = item.querySelector('h3').textContent;
      p.textContent = item.querySelector('p').textContent;
      most = Math.max(most, section.querySelector('.jc-top').getBoundingClientRect().bottom - stage.getBoundingClientRect().top);
    }
    [h3.textContent, p.textContent] = keep;
    return Math.round(most);
  }
  function render() {
    const w = Math.max(320, Math.round(stage.clientWidth));
    const h = Math.max(420, Math.round(stage.clientHeight));
    const clear = clearance();
    if (w === size.w && h === size.h && clear === size.clear) return false;
    size = {w, h, clear};
    reactRoot.render(<Player ref={ref} component={AgentCarousel} inputProps={{photos, theme: theme(), clear: size.clear}}
      durationInFrames={total} fps={30} compositionWidth={w} compositionHeight={h}
      style={{width: '100%', height: '100%'}} controls={false} clickToPlay={false}
      doubleClickToFullscreen={false} spaceKeyToPlayOrPause={false} acknowledgeRemotionLicense/>);
    return true;
  }
  render();

  let active = -1;
  function show(frame) {
    ref.current?.seekTo(Math.round(frame));
    const index = Math.min(last, Math.max(0, Math.round(frame / SLIDE_FRAMES)));
    if (index === active) return;
    active = index;
    counter.textContent = `0${index + 1} / 0${photos.length}`;
    const item = items[index];
    titles.querySelector('h3').textContent = item.querySelector('h3').textContent;
    titles.querySelector('p').textContent = item.querySelector('p').textContent;
    gsap.fromTo(titles, {autoAlpha: 0.2, y: 14}, {autoAlpha: 1, y: 0, duration: 0.45, ease: 'power3.out', overwrite: true});
    prev.disabled = index === 0;
    next.disabled = index === last;
    live.textContent = `${index + 1} of ${photos.length}: ${item.querySelector('h3').textContent}`;
  }

  const proxy = {frame: 0};
  const tween = gsap.to(proxy, {
    frame: total - 1, ease: 'none', onUpdate: () => show(proxy.frame),
    scrollTrigger: {
      trigger: section, pin: stage, start: 'top top', scrub: 0.5, invalidateOnRefresh: true,
      end: () => `+=${Math.round(innerHeight * 0.95 * last)}`,
      snap: {snapTo: 1 / last, inertia: false, directional: false, duration: {min: 0.25, max: 0.7}, delay: 0.1, ease: 'power2.inOut'},
    },
  });
  const trigger = tween.scrollTrigger;
  const go = step => {
    const target = Math.min(last, Math.max(0, active + step));
    window.scrollTo({top: trigger.start + (trigger.end - trigger.start) * (target / last), behavior: 'smooth'});
  };
  prev.addEventListener('click', () => go(-1));
  next.addEventListener('click', () => go(1));
  const resize = new ResizeObserver(() => { if (render()) requestAnimationFrame(() => show(proxy.frame)); });
  resize.observe(stage);
  show(0);
  return () => { resize.disconnect(); tween.scrollTrigger?.kill(); tween.kill(); reactRoot.unmount(); section.classList.remove('is-enhanced'); };
}
