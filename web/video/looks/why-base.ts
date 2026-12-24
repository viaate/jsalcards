import { mountCaptions } from '../captions.ts';
import { drawLights } from '../lights.ts';
import { SAFE, clamp, fitted, line, smooth } from '../look.ts';
import type { Look } from '../look.ts';
import type { WhyJob } from '../spoken-job.ts';
import { CREDIT, openStreet } from '../street.ts';
import type { Lean } from '../street.ts';

export const look: Look<WhyJob> = async (job, { g, words }) => {
  const [school = { lon: 0, lat: 0 }] = job.places;
  const lean = (t: number): Lean => {
    const out = smooth((t - (job.seconds - 4)) / 4);
    return { ...school, zoom: 15.3 - 10.5 * out, pitch: 50 * (1 - out), bearing: -25 + t * 4 };
  };
  const street = await openStreet(lean(0), job.dots);
  // The place stands a little under the middle, clear of the words.
  street.map.setPadding({ top: 180, bottom: 0, left: 0, right: 0 });
  const wide = SAFE.right - SAFE.left;
  const head = line(words, { left: `${String(SAFE.left)}px`, top: '96px', color: '#7fd4ff' });
  fitted(head, `Closed because of ${job.reason}`, 26, wide);
  const where = line(words, { left: `${String(SAFE.left)}px`, top: '128px' });
  fitted(where, job.school, 17, wide);
  const town = line(words, { left: `${String(SAFE.left)}px`, top: '148px', opacity: '0.75' });
  fitted(town, `${job.town} · ${job.when}`, 13, wide);
  const box = line(words, {
    left: `${String(SAFE.left)}px`,
    top: '190px',
    width: `${String(wide)}px`,
    whiteSpace: 'normal',
    fontSize: '34px',
    lineHeight: '1.08',
    letterSpacing: '-0.02em',
  });
  const captions = mountCaptions(box, job.phrases);
  line(words, {
    left: '8px',
    bottom: '6px',
    fontSize: '7px',
    fontWeight: '400',
    opacity: '0.7',
  }).textContent = CREDIT;
  return async (t) => {
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    await street.draw(g, lean(t));
    const [x, y] = street.at(school);
    drawLights(
      g,
      [{ x, y, status: 0, age: Infinity }],
      16 * (1 + 0.12 * Math.sin(t * 3)) * (1 - 0.4 * clamp((t - job.seconds + 4) / 4)),
    );
    captions(t);
  };
};
