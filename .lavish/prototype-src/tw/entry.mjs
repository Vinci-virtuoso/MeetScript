import { boot, mount, hasWebGL, VERSION } from './typewriter-scene.mjs';
window.MeetScriptTypewriter = { boot, mount, hasWebGL, VERSION };
// Keep the board and reference screenshots static. Only start WebGL in a landing preview.
function go() {
  if (new URLSearchParams(location.search).has('ds-shot')) return;
  const landing = document.querySelector('.ds-artboard[data-screen="S-1"]');
  if (!landing) return;
  const viewer = landing.closest('ds-screens');
  function sync() {
    if (!viewer || viewer.classList.contains('ds-prototype')) boot(landing);
  }
  if (viewer) new MutationObserver(sync).observe(viewer, {attributes: true, attributeFilter: ['class']});
  sync();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', go, { once: true });
else go();
