import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

// The Remotion Player injects one static <style> element into <head> when it mounts (its
// box-sizing and object-fit rules, `makeDefaultPreviewCSS(".__remotion-player", ...)`). The page's
// style-src carries no 'unsafe-inline', so the build names that rule by its hash instead of
// loosening the policy. Keep the string in step with the pinned remotion version.
const PLAYER_CSS = `
    .__remotion-player * {
      box-sizing: border-box;
    }
    .__remotion-player *:-webkit-full-screen {
      width: 100%;
      height: 100%;
    }
    .__remotion-player .__remotion_objectfitcontain {
      object-fit: contain;
    }
  `;
const PLAYER_STYLE_HASH = `'sha256-${createHash('sha256').update(PLAYER_CSS).digest('base64')}'`;

// Browsers enforce frame-ancestors only in an HTTP header. Astro emits a meta
// policy for static pages. Keep its generated hashes and deliver this one
// directive through Cloudflare static asset headers instead.
export default function landingCsp() {
  let file;
  return { name: 'landing-csp', hooks: {
    'astro:config:done': ({config}) => { file = new URL('index.html',config.build.client); },
    'astro:build:done': async () => {
      const html = await readFile(file,'utf8');
      const updated = html.replace(/(<meta http-equiv="content-security-policy" content="[^"]*?)frame-ancestors 'none';/, '$1');
      if (updated === html) throw new Error('Expected the prerendered landing CSP');
      const styled = updated.replace(/(<meta http-equiv="content-security-policy" content="[^"]*?style-src [^";]*)/, `$1 ${PLAYER_STYLE_HASH}`);
      if (styled === updated) throw new Error('Expected a style-src directive in the prerendered landing CSP');
      await writeFile(file, styled);
    },
  }};
}
