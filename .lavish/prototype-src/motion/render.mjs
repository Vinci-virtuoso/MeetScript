import {bundle} from '@remotion/bundler';
import {renderMedia, renderStill, selectComposition} from '@remotion/renderer';
import {mkdtemp, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const output = file => fileURLToPath(new URL(file, import.meta.url));
const workspace = await mkdtemp(join(tmpdir(), 'meetscript-remotion-'));
try {
  const serveUrl = await bundle({entryPoint: output('./CardFilm.jsx'), outDir: workspace, onProgress: () => {}});
  const options = {serveUrl, browserExecutable: process.env.CHROMIUM_EXECUTABLE || undefined, logLevel: 'warn'};
  const composition = await selectComposition({...options, id: 'CardFilm'});
  await renderStill({...options, composition, frame: 32, imageFormat: 'jpeg', jpegQuality: 86, output: output('./card-film.jpg')});
  await renderMedia({...options, composition, codec: 'h264', pixelFormat: 'yuv420p', crf: 24, muted: true,
    concurrency: 2, outputLocation: output('./card-film.mp4'),
    onProgress: ({renderedFrames}) => {if (renderedFrames && renderedFrames % 48 === 0) console.log(`${renderedFrames}/${composition.durationInFrames} frames`);},
  });
} finally {
  await rm(workspace, {recursive: true, force: true});
}
