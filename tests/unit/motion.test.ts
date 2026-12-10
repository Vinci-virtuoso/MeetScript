import { afterEach, expect, it, vi } from 'vitest';
import { prefersReducedMotion, onReducedMotionChange, hasWebGL, startLenis } from '../../src/lib/motion';

afterEach(() => vi.unstubAllGlobals());
it('uses native scroll under reduced motion and releases preference listeners', () => {
  const query = Object.assign(new EventTarget(), { matches: true });
  const matchMedia = vi.fn(() => query);
  vi.stubGlobal('window', { matchMedia });
  expect(prefersReducedMotion()).toBe(true);
  expect(matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)');
  expect(startLenis()).toBeNull();
  const listener = vi.fn();
  const stop = onReducedMotionChange(listener);
  const change = Object.assign(new Event('change'), { matches: false });
  query.dispatchEvent(change);
  expect(listener).toHaveBeenCalledWith(false);
  stop(); query.dispatchEvent(change);
  expect(listener).toHaveBeenCalledTimes(1);
});
it('treats a refused graphics context as unavailable', () => {
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => null }) });
  expect(hasWebGL()).toBe(false);
});
