import { useEffect, useRef } from 'react';
import { ErrorBoundary } from '../ErrorBoundary';
import { hasWebGL, onReducedMotionChange, prefersReducedMotion } from '../../lib/motion';

function RevealEffects() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const root = ref.current!.closest('main')!;
    let revision = 0;
    let context: {revert():void} | undefined;
    async function setup() {
      const version = ++revision; context?.revert();
      if (prefersReducedMotion() || !hasWebGL()) return;
      const [{gsap},{ScrollTrigger},{CustomEase}] = await Promise.all([import('gsap'),import('gsap/ScrollTrigger'),import('gsap/CustomEase')]);
      if (version !== revision) return;
      gsap.registerPlugin(ScrollTrigger, CustomEase);
      const tokens = getComputedStyle(root);
      const number = (token:string) => parseFloat(tokens.getPropertyValue(token));
      const ease = CustomEase.create('landing-out',tokens.getPropertyValue('--ease-out').replace(/.*\((.*)\).*/, '$1').trim());
      const timing = {duration:number('--duration-reveal') / 1000, stagger:number('--motion-stagger') / 1000, ease};
      context = gsap.context(() => {
        const headline = root.querySelector('#hero-title')!;
        const children = headline.parentElement!.children;
        gsap.from([...headline.children,children[0],children[2],children[3]],{...timing,opacity:0,y:(i:number)=>number(i < 2 ? '--motion-rise-lg' : '--motion-rise')});
        for (const selector of ['[data-proof-pane]','[data-final-item]']) {
          const targets = root.querySelectorAll(selector);
          gsap.from(targets,{...timing,y:number('--motion-rise'),opacity:0,scrollTrigger:{trigger:targets[0],start:'top 82%',once:true}});
        }
        const proof = root.querySelector('[data-motion="Proof reveal"]')!;
        gsap.from(proof.querySelectorAll('[data-cited], [aria-current="true"]'), {opacity:0, duration:timing.duration, ease, scrollTrigger:{trigger:proof.querySelector('[data-proof-pane]'),start:'top 82%',once:true}});
        const tagline = root.querySelector('[data-motion="Tagline reveal"]')!;
        gsap.from(tagline.querySelectorAll('span'),{opacity:0.6,stagger:1,ease:'none',scrollTrigger:{trigger:tagline,start:'top 82%',end:'top 40%',scrub:true}});
      },root);
    }
    const update = () => { void setup().catch(() => context?.revert()); };
    update(); const stop = onReducedMotionChange(update);
    return () => { revision++; stop(); context?.revert(); };
  },[]);
  return <span ref={ref} aria-hidden="true" className="pointer-events-none absolute size-px"/>;
}
export default function Reveal() { return <ErrorBoundary component="Reveal"><RevealEffects/></ErrorBoundary>; }
