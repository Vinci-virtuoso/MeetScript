import { readFile, writeFile } from 'node:fs/promises';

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
      await writeFile(file,updated);
    },
  }};
}
