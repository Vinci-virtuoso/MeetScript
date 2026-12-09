import assert from 'node:assert/strict';
import {chromium} from '/home/ubuntu/Tropos/spec-factory/node_modules/playwright/index.mjs';

// Use the actual served artifact for review checks; --disable-webgl keeps layout and
// scroll checks independent of the host's slow software rasterizer.
const origin = process.env.LAVISH_ORIGIN || 'http://127.0.0.1:4387';
const landing = `${origin}/artifact/a0356bc36ab3aad9/landing-prototype.html`;
const editor = `${origin}/session/80d98a235b39829d`;
const browser = await chromium.launch({args: ['--disable-webgl']});
const settle = page => page.waitForTimeout(2000); // scrub smoothing plus snap
async function glide(page, target) { // small native scroll steps, like a wheel or trackpad
  for (let i = 0; i < 500; i++) {
    const d = target - await page.evaluate(() => scrollY);
    if (Math.abs(d) < 45) break;
    await page.evaluate(dy => scrollBy(0, dy), Math.sign(d) * Math.min(Math.abs(d), 90));
    await page.waitForTimeout(16);
  }
  await page.evaluate(y => scrollTo(0, y), target);
  await settle(page);
}
try {
  for (const [width, theme, motion, height = 860] of [[390, 'light', 'no-preference'], [390, 'light', 'no-preference', 640], [768, 'dark', 'no-preference'], [1024, 'light', 'no-preference'], [1280, 'light', 'no-preference'], [390, 'dark', 'reduce']]) {
    const page = await browser.newPage({viewport: {width, height}, colorScheme: theme, reducedMotion: motion});
    const errors = [];
    const external = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (!request.url().startsWith(origin) && !/^(data|blob):/.test(request.url())) external.push(request.url()); });
    await page.goto(landing);
    assert.equal(await page.locator('h1').innerText(), 'Your meetings,\nwith receipts.');
    await page.waitForFunction(() => document.querySelector('.tw-stage').dataset.twState === 'nowebgl');
    assert.ok(await page.locator('.hero-poster').evaluate(img => img.complete && img.naturalWidth > 0));
    const noOverflow = async where => assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, `no sideways scroll ${where}`);
    await noOverflow('at load');
    const top = sel => page.evaluate(s => document.querySelector(s).getBoundingClientRect().top + scrollY, sel);
    const sx = page.locator('.sx');
    const jc = page.locator('.jc');
    if (motion === 'reduce') {
      assert.doesNotMatch(await sx.getAttribute('class'), /is-enhanced/);
      assert.doesNotMatch(await jc.getAttribute('class'), /is-enhanced/);
      for (const img of await page.locator('.jc-item img').all()) {
        await img.scrollIntoViewIfNeeded();
        await page.waitForFunction(el => el.complete && el.naturalWidth > 0, await img.elementHandle());
      }
      assert.equal(await page.locator('.sx-stamp').evaluate(el => getComputedStyle(el).opacity), '1');
    } else {
      // Steps: every scene arrives finished when scrolled to.
      const wide = width >= 768 && height >= 600;
      assert.equal(/is-horizontal/.test(await sx.getAttribute('class')), wide);
      const how = await top('#how');
      if (wide) {
        const travel = await page.evaluate(() => {
          return document.querySelector('.sx-viewport').clientWidth * 2;
        });
        for (let i = 0; i < 3; i++) {
          await glide(page, how + travel * 1.25 * (i / 2) + 4);
          const panel = page.locator('.sx-panel').nth(i);
          const box = await panel.boundingBox();
          assert.ok(Math.abs(box.x) < 10, `scene ${i + 1} centered at ${width}px (x=${box.x})`);
          assert.equal(await page.locator('.sx-rail-mark.is-on').count(), i + 1);
          const finished = await panel.locator('.sx-copy h3').evaluate(el => getComputedStyle(el).opacity);
          assert.equal(finished, '1', `scene ${i + 1} copy visible`);
        }
      } else {
        for (const panel of await page.locator('.sx-panel').all()) {
          await panel.evaluate(el => scrollTo(0, el.getBoundingClientRect().top + scrollY - innerHeight * 0.3));
          await settle(page);
          assert.ok(+await panel.locator('.sx-visual > *').first().evaluate(el => getComputedStyle(el).opacity) > 0.95);
        }
      }
      // Journey carousel: scroll seeks the Remotion Player and snaps to each journey.
      assert.match(await jc.getAttribute('class'), /is-enhanced/);
      const start = await top('#journeys');
      const titles = ['Invitations wait for your yes', 'It sits at the table, visibly', 'Minutes you can check', 'Ask across every meeting'];
      for (let i = 0; i < 4; i++) {
        await glide(page, start + height * 0.95 * i + (i === 3 ? -2 : 4));
        assert.equal(await page.locator('[data-jc-count]').innerText(), `0${i + 1} / 04`);
        assert.equal(await page.locator('.jc-caption h3').innerText(), titles[i]);
        assert.ok(await page.locator('.jc-stage').evaluate(el => Math.abs(el.getBoundingClientRect().top) < 6), 'carousel pinned');
        assert.ok(await page.locator('.jc-player img').count() >= 1, 'player draws a photo');
      }
      assert.ok(await page.getByRole('button', {name: 'Next journey'}).isDisabled());
      await page.getByRole('button', {name: 'Previous journey'}).click();
      await settle(page);
      assert.equal(await page.locator('[data-jc-count]').innerText(), '03 / 04');
      assert.match(await page.locator('.jc-live').innerText(), /3 of 4: Minutes you can check/);
      await glide(page, start + height * 0.95 * 1.4);
      assert.equal(await page.locator('[data-jc-count]').innerText(), '02 / 04', 'snaps to the nearest journey');
    }
    await noOverflow('after scrolling');
    if (width === 390) {
      await page.evaluate(() => scrollTo(0, 0));
      await page.locator('.mk-menu-btn').click();
      await page.getByRole('navigation', {name: 'Main'}).getByText('How it works').click();
      await page.waitForFunction(() => Math.abs(document.querySelector('#how').getBoundingClientRect().top) < 5);
    }
    await page.locator('.acc-trigger').nth(1).evaluate(el => el.scrollIntoView({block: 'center'}));
    await page.locator('.acc-trigger').nth(1).click();
    assert.equal(await page.locator('.acc-trigger').nth(1).getAttribute('aria-expanded'), 'true');
    await page.locator('.footer').evaluate(el => el.scrollIntoView({block: 'end'}));
    await settle(page);
    assert.ok(await page.locator('.footer').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight + 2));
    assert.deepEqual(errors, []);
    assert.deepEqual(external, []);
    console.log(`PASS ${width}x${height} ${theme} ${motion}: ${motion === 'reduce' ? 'static scenes and journey list' : 'GSAP scenes and Remotion carousel on scroll'}, FAQ, footer, no overflow or external requests`);
    await page.close();
  }
  const page = await browser.newPage({viewport: {width: 1440, height: 900}});
  await page.goto(editor);
  const iframe = page.frameLocator('#artifact');
  await iframe.locator('.final-cta').waitFor();
  await iframe.locator('.footer').evaluate(el => el.scrollIntoView({block: 'end'}));
  await page.waitForTimeout(1400);
  assert.ok(await iframe.locator('.footer').evaluate(el => el.getBoundingClientRect().bottom <= innerHeight + 2));
  await page.locator('#layoutGateOverlay').waitFor({state: 'hidden', timeout: 12000});
  console.log('PASS dedicated Lavish editor: frame renders, layout gate clears and footer is reachable');
} finally {
  await browser.close();
}
