import {wordPose} from './motion/scroll-poses.mjs';
import {mountStepsScroll} from './motion/steps-scroll.mjs';
import {mountJourneyCarousel} from './motion/carousel-mount.jsx';

(() => {
  if (new URLSearchParams(location.search).has('ds-shot')) return;
  const root = document.querySelector('.ds-artboard[data-screen="S-1"]');
  if (!root) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const duration = (name, fallback) => {
    const value = getComputedStyle(root).getPropertyValue(name).trim();
    return value.endsWith('ms') ? parseFloat(value) : value.endsWith('s') ? parseFloat(value) * 1000 : fallback;
  };
  const easing = getComputedStyle(root).getPropertyValue('--ease-out').trim() || 'ease-out';
  const animations = new Set();
  function animate(node, frames, ms, delay = 0, curve = easing) {
    if (!node?.animate || reduced.matches) return;
    const a = node.animate(frames, {duration: ms, delay, easing: curve, fill: 'backwards'});
    animations.add(a);
    a.finished.then(() => animations.delete(a), () => animations.delete(a));
  }
  reduced.addEventListener('change', () => { if (reduced.matches) animations.forEach(a => a.cancel()); });
  const lift = (node, i = 0, amount = 'var(--motion-rise)') => animate(node, [
    {opacity: 0.45, transform: `translateY(${amount})`}, {opacity: 1, transform: 'none'},
  ], duration('--duration-reveal', 800), i * duration('--motion-stagger', 70));
  const play = new Map([
    [root.querySelector('.hero-copy'), node => {
      const title = node.querySelector('h1');
      [...title.children].filter(el => el.tagName === 'SPAN').forEach((el, i) => lift(el, i, 'var(--motion-rise-lg)'));
      [...node.children].filter(el => el !== title).forEach((el, i) => lift(el, i + 1));
    }],
    [root.querySelector('.proof-grid'), node => [...node.children].forEach((el, i) => lift(el, i))],
    [root.querySelector('.consent'), node => [...node.children].forEach((el, i) => lift(el, i))],
    [root.querySelector('.final-cta'), node => [...node.children].forEach((el, i) => lift(el, i))],
  ]);
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(entries => entries.forEach(({target, isIntersecting}) => {
      if (!isIntersecting) return;
      // Board cells are static reference artboards. Animate only the landing review.
      if (!root.matches('.proto-root .ds-artboard, .ds-prototype .ds-artboard')) return;
      observer.unobserve(target);
      play.get(target)?.(target);
    }), {rootMargin: '0px 0px -12% 0px', threshold: 0});
    const observe = () => play.forEach((_, node) => { if (node) { observer.unobserve(node); observer.observe(node); } });
    observe();
    document.querySelector('ds-screens')?.addEventListener('click', e => {
      if (e.target.closest('[data-key="view"]')) observe();
    });
  }

  const tagline = root.querySelector('.tagline');
  const words = [...tagline.querySelectorAll('.w')];
  const activeLanding = () => root.matches('.proto-root .ds-artboard, .ds-prototype .ds-artboard');
  const clamp = n => Math.min(1, Math.max(0, n));
  const setProgress = (el, prop, n) => {
    const value = clamp(n).toFixed(3);
    if (el.style.getPropertyValue(prop) !== value) el.style.setProperty(prop, value);
  };
  // GSAP and the Remotion Player pin sections to the window, so they run only in the
  // full-width landing preview. The design board keeps the static, finished states.
  let teardown = [];
  function syncEnhancements() {
    const want = root.matches('.proto-root .ds-artboard') && !reduced.matches;
    if (want && !teardown.length) teardown = [mountStepsScroll(root), mountJourneyCarousel(root)].filter(Boolean);
    if (!want && teardown.length) { teardown.forEach(stop => stop()); teardown = []; }
  }
  syncEnhancements();
  reduced.addEventListener('change', syncEnhancements);
  let scheduled = false;
  function updateScroll() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      if (reduced.matches || !activeLanding()) return;
      const device = root.closest('.ds-device') ? root.getBoundingClientRect() : null;
      const top = Math.max(0, device?.top ?? 0);
      const height = Math.min(innerHeight, device?.bottom ?? innerHeight) - top;
      if (height <= 0) return;
      const y = fraction => top + height * fraction;
      const wordProgress = clamp((y(0.84) - tagline.getBoundingClientRect().top) / (height * 0.50));
      words.forEach((word, i) => setProgress(word, '--word-reveal', wordPose(wordProgress, i, words.length)));
    });
  }
  window.addEventListener('scroll', updateScroll, {passive: true, capture: true});
  window.addEventListener('resize', updateScroll, {passive: true});
  window.addEventListener('pageshow', updateScroll);
  reduced.addEventListener('change', updateScroll);
  document.querySelector('ds-screens')?.addEventListener('click', updateScroll);
  updateScroll();

  root.addEventListener('click', e => {
    const button = e.target.closest('.acc-trigger');
    if (button) {
      const panel = document.getElementById(button.getAttribute('aria-controls'));
      if (!panel) return;
      const open = button.getAttribute('aria-expanded') === 'true';
      button.setAttribute('aria-expanded', String(!open));
      panel.hidden = open;
      if (!open) animate(panel, [{opacity: 0.45}, {opacity: 1}], duration('--duration-normal', 200));
    }
    const menu = e.target.closest('.mk-menu-btn');
    if (menu) {
      const nav = root.querySelector('.mk-nav');
      const open = menu.getAttribute('aria-expanded') === 'true';
      menu.setAttribute('aria-expanded', String(!open));
      menu.setAttribute('aria-label', open ? 'Open the menu' : 'Close the menu');
      nav.classList.toggle('is-open', !open);
    }
    const heroSample = e.target.closest('.hero a[data-goto="S-10:sample"]');
    if (heroSample && root.matches('.proto-root .ds-artboard')) {
      e.preventDefault();
      root.querySelector('#proof-title').scrollIntoView({block: 'center'});
    }
    const link = e.target.closest('.mk-nav a, .footer a');
    if (link?.textContent.trim() === 'How it works') {
      e.preventDefault();
      e.stopPropagation();
      root.querySelector('.mk-menu-btn[aria-expanded="true"]')?.click();
      root.querySelector('#how').scrollIntoView();
    }
  });
  root.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      const menu = root.querySelector('.mk-menu-btn[aria-expanded="true"]');
      if (menu) { menu.click(); menu.focus(); }
    }
  });
})();
