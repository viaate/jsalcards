/**
 * The page a video is drawn on, one frame at a time, in headless Chromium (make.ts drives it).
 *
 * The map is the site's own: its code (src/map/basemap), its lines and names, its dust of plain
 * schools and its glow, without the site's page around it. The ground is drawn at rest, larger
 * than the screen, and the camera moves over that picture, so no name jumps or blinks as it
 * goes. The lights go over it as the approved storm cards draw them (lights.ts).
 *
 * window.stage.draw(frame) puts a frame on the page and answers once it is there. A frame is
 * the same whichever were drawn before it, so several browsers can share a video.
 */
import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';

import { HEIGHT, SCALE, WIDTH, onScreen, rungs } from './camera.ts';
import { count } from './count.ts';
import type { Job } from './design.ts';
import { drawGrounds, element, frames, glowOf, layGrounds } from './ground.ts';
import { coreOf, drawLights } from './lights.ts';
import type { Light } from './lights.ts';
import { litOn } from './lit.ts';
import { CLOSED } from './record.ts';
import { FPS } from './story.ts';

/**
 * A storm card is 1600 pixels wide and a video 1080, and a phone shows both from side to side:
 * its lights are as large on the phone as a card's.
 */
const CARD_ON_PHONE = 1080 / 1600;
/** How strong the glow of the schools outside the place is, so they are not taken for its own. */
const BESIDE = 0.5;

export interface Drawn {
  readonly closed: number;
  readonly late: number;
}

export interface Stage {
  /** Reads the job and draws its ground; answers with how many frames it has. */
  open(job: Job): Promise<number>;
  draw(frame: number): Promise<Drawn>;
}

declare global {
  interface Window {
    stage: Stage;
  }
}

let shown: ((frame: number) => Drawn) | null = null;

window.stage = {
  async open(job) {
    const design = count(job);
    await document.fonts.ready;
    await Promise.all(
      ['400 20px', '600 20px', '700 20px'].flatMap((font) =>
        ['Geist Variable', 'Geist Mono Variable'].map((f) => document.fonts.load(`${font} "${f}"`)),
      ),
    );
    const grounds = await drawGrounds(
      rungs(design.beats.map((_, frame) => design.camera(frame))),
      Float64Array.from(job.dots),
    );
    const glow = await glowOf();
    const canvas = element('picture') as HTMLCanvasElement;
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const g = canvas.getContext('2d');
    if (g === null) throw new Error('no 2d canvas');
    g.imageSmoothingQuality = 'high';
    const core = coreOf(job.story.closed + job.story.late) * CARD_ON_PHONE;
    design.mount(element('words'));
    shown = (frame) => {
      const view = design.camera(frame);
      const beat = design.beats[frame];
      if (beat === undefined) throw new Error(`there is no frame ${String(frame)}`);
      g.globalCompositeOperation = 'source-over';
      g.globalAlpha = 1;
      g.fillStyle = '#000';
      g.fillRect(0, 0, WIDTH, HEIGHT);
      layGrounds(g, grounds, view);
      const lit = litOn(design, job.story.changes, frame);
      const beside = litOn(design, job.story.around.changes, frame);
      const lights: Light[] = [];
      let closed = 0;
      for (const [school, light] of lit) {
        const place = job.story.schools[school];
        if (place === undefined) continue;
        if (light.status === CLOSED) closed++;
        const [x, y] = onScreen(view, place);
        const age = light.since < 0 ? Infinity : (frame - light.since + 1) / FPS;
        lights.push({ x: x * SCALE, y: y * SCALE, status: light.status, age });
      }
      // The glow is light on black: screened over the ground, as the site's layer lays it.
      g.globalCompositeOperation = 'screen';
      if (beside.size > 0) {
        g.globalAlpha = BESIDE;
        g.drawImage(glow.draw(view, beside, job.story.around.schools), 0, 0, WIDTH, HEIGHT);
        g.globalAlpha = 1;
      }
      g.drawImage(glow.draw(view, lit, job.story.schools), 0, 0, WIDTH, HEIGHT);
      drawLights(g, lights, core);
      const counts = { closed, late: lit.size - closed };
      design.paint({ frame, t: frame / FPS, minute: beat.minute, ...counts });
      return counts;
    };
    return design.beats.length;
  },
  async draw(frame) {
    if (shown === null) throw new Error('the stage is not open');
    const drawn = shown(frame);
    await frames(1);
    return drawn;
  },
};
