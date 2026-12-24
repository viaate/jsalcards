import { fit } from '../camera.ts';
import { mountCaptions } from '../captions.ts';
import { SAFE, fitted, line } from '../look.ts';
import type { Look } from '../look.ts';
import type { ReadyJob } from '../spoken-job.ts';
import { drawGrounds, layGrounds } from '../ground.ts';
import { rungs } from '../camera.ts';
import { onScreen, SCALE } from '../camera.ts';
import { drawLights } from '../lights.ts';

export const look: Look<ReadyJob> = async (job, { g, words }) => {
  const [first] = job.places;
  if (first === undefined) throw new Error('no place');
  const view = fit(
    first.schools.map(([lon, lat]) => ({ lon, lat })),
    { x0: 40, y0: 330, x1: 320, y1: 560 },
    0.05,
  );
  const grounds = await drawGrounds(rungs([view]), Float64Array.from(job.dots));
  const number = line(words, {
    left: `${String(SAFE.left)}px`,
    top: '140px',
    fontSize: '82px',
    color: '#7fd4ff',
  });
  number.textContent = `${String(first.chance)}%`;
  fitted(line(words, { left: `${String(SAFE.left)}px`, top: '96px' }), first.name, 31, 256);
  const box = line(words, {
    left: `${String(SAFE.left)}px`,
    top: '250px',
    width: '256px',
    whiteSpace: 'normal',
    fontSize: '26px',
  });
  const captions = mountCaptions(box, job.phrases);
  return (t) => {
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = '#000';
    g.fillRect(0, 0, 1080, 1920);
    layGrounds(g, grounds, view);
    drawLights(
      g,
      first.schools.map(([lon, lat]) => {
        const [x, y] = onScreen(view, { lon, lat });
        return { x: x * SCALE, y: y * SCALE, status: 0 as const, age: Infinity };
      }),
      5,
    );
    captions(t);
    return Promise.resolve();
  };
};
