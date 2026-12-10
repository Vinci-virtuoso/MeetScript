import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import sharp from 'sharp';
import AxeBuilder from '@axe-core/playwright';

// Software WebGL compiles the typewriter's shaders on the CPU and the fast-4G case throttles the
// CPU four times more, so the first frame can outlast the 30 s default; the waits inside the file
// allow 90 s and need a test timeout that is longer than they are.
test.setTimeout(180000);

async function shot(page: Page, name: string) {
  await page.evaluate(async () => {
    for (const img of document.images) { img.loading = 'eager'; await img.decode(); }
    for (const section of document.querySelectorAll('main section')) {
      section.scrollIntoView(); await new Promise(resolve => setTimeout(resolve, 80));
    }
    window.scrollTo(0, 0);
    await document.fonts.ready;
  });
  await page.waitForTimeout(1100);
  await page.screenshot({ path: `evidence/015/S-1-${name}.png`, fullPage: true });
}

test.beforeEach(async ({ page }) => { await page.route('**/auth/web/refresh', r => r.fulfill({ status: 204 })); });
for (const width of [390, 768, 1280]) {
  test(`reduced motion is static and accessible at ${width}`, async ({ page }) => {
    await page.setViewportSize({width, height: width === 390 ? 844 : 900});
    await page.goto('/');
    await expect(page.locator('picture img[fetchpriority="high"]')).toBeVisible();
    await page.locator('footer').scrollIntoViewIfNeeded();
    await expect(page.locator('canvas,.pin-spacer,.lenis')).toHaveCount(0);
    for (const section of await page.locator('main section').all()) await expect(section).toBeVisible();
    if (width !== 768) await shot(page, `reduced-${width === 390 ? 'mobile' : 'desktop'}`);
    for (const colorScheme of ['light','dark'] as const) {
      await page.emulateMedia({ colorScheme });
      const {violations} = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa','wcag22aa']).analyze();
      expect(violations.filter(v => ['serious','critical'].includes(v.impact ?? ''))).toEqual([]);
    }
  });
}
test.describe('landing enhancements', () => {
  test.use({ reducedMotion: 'no-preference' });
  test('poster paints before the lazy scene on fast 4G', async ({page,context}) => {
    await page.setViewportSize({width:390,height:844});
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:40,downloadThroughput:1_250_000,uploadThroughput:375_000});
    await page.addInitScript(() => {
      Object.assign(window,{cls:0});
      new PerformanceObserver(l => { for (const e of l.getEntries() as (PerformanceEntry & {url:string})[]) Object.assign(window,{lcp:e.startTime,asset:e.url}); }).observe({type:'largest-contentful-paint',buffered:true});
      new PerformanceObserver(l => { for (const e of l.getEntries() as (PerformanceEntry & {hadRecentInput:boolean,value:number})[]) if (!e.hadRecentInput) (window as Window & {cls:number}).cls += e.value; }).observe({type:'layout-shift',buffered:true});
    });
    // The scene compiles its shaders on the CPU under software WebGL, so the first frame can take a
    // while here; the poster is the LCP either way and the frame counter is what the pause reads.
    await page.goto('/'); await expect(page.locator('canvas[data-ready="true"]')).toBeAttached({timeout:90000});
    const metrics = await page.evaluate(() => {
      const {cls,lcp,asset} = window as Window & {cls:number,lcp:number,asset:string};
      return {cls,lcp,asset,first:performance.getEntriesByName('first-paint')[0]?.startTime,three:performance.getEntriesByType('resource').find(e=>/\/three[^/]*\.js/.test(e.name))?.startTime};
    });
    console.log(metrics); expect(metrics.asset).toContain('hero-poster'); expect(metrics.lcp).toBeLessThan(2500); expect(metrics.cls).toBeLessThan(.1); expect(metrics.three).toBeGreaterThanOrEqual(metrics.first!);
  });
  test('the first frame contains the vermilion machine and context loss restores the poster', async ({page}) => {
    await page.goto('/');
    const canvas = page.locator('canvas[data-ready="true"]');
    await expect(canvas).toHaveCSS('opacity','1',{timeout:90000});
    const {data,info} = await sharp(await canvas.screenshot()).removeAlpha().raw().toBuffer({resolveWithObject:true});
    let ink = 0;
    for (let i=0; i<data.length; i+=info.channels) if (data[i]! > 1.7 * data[i+1]!) ink++;
    expect(ink / (info.width * info.height)).toBeGreaterThan(.05);
    await canvas.evaluate(el => (el as HTMLCanvasElement).getContext('webgl2')!.getExtension('WEBGL_lose_context')!.loseContext());
    await expect(canvas).toHaveCount(0);
    await expect(page.locator('picture img')).toHaveCSS('opacity','1');
  });
  test('retains a usable poster without WebGL', async ({page}) => {
    const errors:string[]=[]; page.on('console',m=>{if(m.type()==='error')errors.push(m.text());}); page.on('pageerror',e=>errors.push(e.message));
    await page.addInitScript(()=>{ const original=HTMLCanvasElement.prototype.getContext; Object.defineProperty(HTMLCanvasElement.prototype,'getContext',{value:function(kind:string,...args:unknown[]){return kind.includes('webgl') ? null : Reflect.apply(original,this,[kind,...args]);}}); });
    await page.goto('/'); await expect(page.locator('[data-scene-state="fallback"]')).toBeAttached(); await expect(page.locator('picture img')).toBeVisible(); await expect(page.locator('canvas')).toHaveCount(0); expect(errors).toEqual([]);
  });
  test('the simple reveals finish in place and the tagline reverses with native scroll', async ({ page }) => {
    await page.goto('/');
    const line = page.locator('#hero-title > span').first();
    await expect(line).toHaveCSS('opacity','1');
    const pane = page.locator('[data-proof-pane]').last();
    await expect(pane).toHaveCSS('opacity','0');
    await pane.scrollIntoViewIfNeeded();
    await expect(pane).toHaveCSS('opacity','1',{timeout:30000});
    const tagline = page.locator('[data-motion="Tagline reveal"]');
    const word = tagline.locator('span').last();
    await tagline.evaluate(el=>el.scrollIntoView({block:'start'}));
    await expect(word).toHaveCSS('opacity','1');
    await page.evaluate(()=>window.scrollTo(0,0));
    await expect(word).toHaveCSS('opacity','0.6');
    const question = page.getByRole('button',{name:'Who receives the minutes?'});
    await question.click(); await expect(question).toHaveAttribute('aria-expanded','true');
    await expect(page.getByText(/Each person gets a separate email/)).toHaveCSS('opacity','1');
  });
  for (const width of [390,1280]) test(`scene stops outside view and reveals settle at ${width}`,async ({page})=>{
    // The landing now carries the pinned How it works ride (ticket 031), so the page is longer and
    // the full-page evidence shot needs more than the 30 s default under software WebGL.
    test.setTimeout(120000);
    await page.setViewportSize({width,height:width===390?844:900}); await page.goto('/');
    const canvas=page.locator('canvas[data-ready="true"]'); await expect(canvas).toBeAttached({timeout:90000});
    const frames=()=>canvas.evaluate(el=>Number((el as HTMLElement).dataset.frames));
    await page.locator('#final-title').scrollIntoViewIfNeeded(); await expect(page.locator('#final-title')).toHaveCSS('opacity','1'); await page.waitForTimeout(200);
    const paused=await frames(); await page.waitForTimeout(1000); expect(await frames()).toBe(paused);
    await canvas.scrollIntoViewIfNeeded(); await expect.poll(frames).toBeGreaterThan(paused);
    await page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable:true, value:true }); document.dispatchEvent(new Event('visibilitychange')); });
    const hidden = await frames(); await page.waitForTimeout(1000); expect(await frames()).toBe(hidden);
    await page.evaluate(() => { Reflect.deleteProperty(document, 'hidden'); document.dispatchEvent(new Event('visibilitychange')); });
    await expect.poll(frames).toBeGreaterThan(hidden);
    await shot(page,`default-${width===390?'mobile':'desktop'}`);
  });
});
