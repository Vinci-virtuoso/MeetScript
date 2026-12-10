import { useEffect, useRef } from 'react';
import { ErrorBoundary } from '../ErrorBoundary';
import { hasWebGL, onReducedMotionChange, prefersReducedMotion } from '../../lib/motion';

function Stage({label}: {label?: string}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const host = ref.current!;
    const poster = host.closest('[data-motion="Hero scene"]')!.querySelector('img')!;
    let generation = 0;
    let release = () => {};
    let visible = false;
    let invalidate = () => {};
    let pending = false;
    function reset(state: string) {
      generation++;
      pending = false;
      release(); release = () => {}; invalidate = () => {};
      host.dataset.sceneState = state;
    }
    async function prepare() {
      if (prefersReducedMotion() || !visible || document.hidden || pending || host.dataset.sceneState !== 'poster') return;
      pending = true;
      const version = generation;
      try {
        await poster.decode();
        await new Promise<void>(done => requestAnimationFrame(() => requestAnimationFrame(() => done())));
        await new Promise<void>(done => window.requestIdleCallback ? window.requestIdleCallback(() => done(), {timeout:500}) : setTimeout(done, 0));
        if (version !== generation || !visible || document.hidden) return;
        if (!hasWebGL()) { reset('fallback'); return; }
        const THREE = await import("three");
        if (version !== generation || !visible || document.hidden) return;
        // A responsive img reports density-corrected dimensions, not the decoded texture dimensions.
        const frame = new Image(); frame.src = poster.currentSrc; await frame.decode();
        if (version !== generation || !visible || document.hidden) return;
        const renderer = new THREE.WebGLRenderer({alpha:true});
        const canvas = renderer.domElement;
        canvas.className = 'absolute inset-0 size-full opacity-0 transition-opacity duration-[var(--duration-slow)] ease-[var(--ease-out)] data-[ready=true]:opacity-100';
        canvas.setAttribute('aria-hidden', 'true');
        // The foundation displays the original poster frame. Ticket 030 supplies the interactive model.
        const texture = new THREE.Texture(frame); texture.colorSpace = THREE.SRGBColorSpace; texture.needsUpdate = true;
        const geometry = new THREE.PlaneGeometry(2,2);
        const material = new THREE.MeshBasicMaterial({map:texture,transparent:true});
        const scene = new THREE.Scene(); scene.add(new THREE.Mesh(geometry,material));
        const camera = new THREE.OrthographicCamera(-1,1,1,-1,.1,2); camera.position.z = 1;
        let frames = 0;
        const debug = import.meta.env.DEV || import.meta.env.HERO_FRAME_DIAGNOSTICS;
        function draw() {
          renderer.setAnimationLoop(null);
          if (!visible || document.hidden) return;
          renderer.setPixelRatio(Math.min(devicePixelRatio,2)); renderer.setSize(host.clientWidth,host.clientHeight,false);
          renderer.render(scene,camera);
          if (debug) { canvas.dataset.frames = String(++frames); Object.assign(window,{__heroFrames:frames}); }
          canvas.dataset.ready = 'true'; host.dataset.sceneState = 'ready';
        }
        invalidate = () => renderer.setAnimationLoop(visible && !document.hidden ? draw : null);
        const resize = new ResizeObserver(invalidate);
        const lost = () => reset('fallback');
        release = () => {
          resize.disconnect(); canvas.removeEventListener('webglcontextlost', lost);
          renderer.setAnimationLoop(null); texture.dispose(); geometry.dispose(); material.dispose(); renderer.dispose(); canvas.remove();
        };
        canvas.addEventListener('webglcontextlost',lost);
        host.appendChild(canvas); resize.observe(host); invalidate();
      } catch { if (version === generation) reset('fallback'); }
      finally { if (version === generation) pending = false; }
    }
    function update() { invalidate(); void prepare(); }
    const observer = new IntersectionObserver(([entry]) => { visible = !!entry?.isIntersecting; update(); });
    observer.observe(host); document.addEventListener('visibilitychange',update);
    const unsubscribe = onReducedMotionChange(reduce => { reset(reduce ? 'reduced' : 'poster'); update(); });
    return () => { unsubscribe(); observer.disconnect(); document.removeEventListener('visibilitychange',update); reset('poster'); };
  }, []);
  return <div ref={ref} className="pointer-events-none absolute inset-0" aria-hidden="true" data-label={label} data-scene-state="poster" />;
}
export default function HeroScene(props:{label?:string}) { return <ErrorBoundary component="HeroScene"><Stage {...props}/></ErrorBoundary>; }
