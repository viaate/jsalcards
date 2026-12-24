/**
 * The page a spoken video is drawn on (film.ts drives it, as it does stage.ts): the picture and
 * the captions of a job, whose times are the voice's own.
 */
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';

import { HEIGHT, WIDTH } from './camera.ts';
import { element, frames } from './ground.ts';
import type { Paint } from './look.ts';
import { look as ready } from './looks/ready.ts';
import { look as why } from './looks/why.ts';
import type { TalkJob } from './spoken-job.ts';
import { FPS } from './story.ts';

let paint: Paint | null = null;

const stage = {
  async open(job: TalkJob): Promise<number> {
    await document.fonts.ready;
    await Promise.all(
      ['400 20px', '600 20px', '700 20px'].flatMap((font) =>
        ['Geist Variable', 'Geist Mono Variable'].map((f) => document.fonts.load(`${font} "${f}"`)),
      ),
    );
    const canvas = element('picture') as HTMLCanvasElement;
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const g = canvas.getContext('2d');
    if (g === null) throw new Error('no 2d canvas');
    g.imageSmoothingQuality = 'high';
    const canvases = { g, words: element('words') };
    paint = job.kind === 'why' ? await why(job, canvases) : await ready(job, canvases);
    return Math.round(job.seconds * FPS);
  },
  async draw(frame: number): Promise<void> {
    if (paint === null) throw new Error('the stage is not open');
    await paint(frame / FPS, frame);
    await frames(1);
  },
};

(window as unknown as { stage: typeof stage }).stage = stage;
