/**
 * The count is the hero. The video opens on the finished map under its huge number, runs back
 * to the evening before in a blink, then the number climbs again, burst by burst, to the same
 * number over the same picture. Camera, clock and words end where they began, so the app's
 * loop has no seam.
 */
import { closest } from './aim.ts';
import { SCREEN, between, fit, mercator } from './camera.ts';
import type { View } from './camera.ts';
import type { Design, Job } from './design.ts';
import { litOn } from './lit.ts';
import { CLOSED, LATE } from './record.ts';
import { FPS } from './story.ts';
import { timing } from './timing.ts';
import {
  ADDRESS,
  REWIND,
  clockText,
  dayWords,
  labelWords,
  numberText,
  secondWords,
} from './words.ts';
import * as voice from './voice-times.ts';

/** Seconds of the finished map first, of the run back, and of the finished map at the end. */
const OPEN = 0.6;
const BACK = 0.8;
const HOLD = 0.9;

/** The words' own column, in CSS pixels: inside what the apps leave free. */
const LEFT = 40;
const TOP = 96;
const WIDE = 256;

/** Where the number's line starts and the label's under it, and the number at its largest. */
const NUMBER_TOP = TOP + 49;
const LABEL_TOP = TOP + 125;
const NUMBER_SIZE = 82;
/** With a comma, whose tail hangs to the line's foot, the line ends where the label starts. */
const COMMA_SIZE = LABEL_TOP - NUMBER_TOP;

/** How much closer the camera comes over the build, in zoom levels. */
const PUSH = 0.5;
/** How much of the way it comes evenly; the rest is quick at first and slows. */
const EVEN = 0.2;
/** How much the number swells at the biggest burst. */
const SWELL = 0.07;
/** The point on the screen it comes closer to. */
const HEART = { x: SCREEN.width / 2, y: 420 };

const CLOSED_COLOR = '#7fd4ff';
const LATE_COLOR = '#ffc46b';

const smooth = (t: number): number => t * t * (3 - 2 * t);
const clamp = (t: number): number => Math.min(1, Math.max(0, t));

/** `view` from `out` zoom levels farther, with the place under HEART kept there. */
function back(view: View, out: number): View {
  const zoom = view.zoom - out;
  const [x, y] = mercator(view);
  const shift = 1 / (512 * 2 ** view.zoom) - 1 / (512 * 2 ** zoom);
  const north = y + (HEART.y - SCREEN.height / 2) * shift;
  return {
    lon: (x + (HEART.x - SCREEN.width / 2) * shift) * 360 - 180,
    lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * north))) * 180) / Math.PI,
    zoom,
  };
}

export function count(job: Job): Design {
  const { story } = job;
  const { bpm, clock } = job;
  const ends =
    clock === null
      ? { open: OPEN, back: BACK, hold: HOLD }
      : { open: voice.OPEN, back: voice.BACK, hold: 0 };
  const { beats, from } = timing(story, { seconds: job.seconds, ...ends, bpm, clock });
  const total = beats.length;
  const turn = Math.round(ends.open * FPS);
  const near = closest(job.aim, story.schools);
  const far =
    job.wide === null ? back(near, PUSH) : fit(job.wide, { x0: 14, y0: 300, x1: 346, y1: 600 }, 0);

  /** 0 at the start of the build, 1 where the video turns back; it runs on over the loop. */
  const along = (frame: number): number => {
    const share = ((frame - from + total) % total) / (total - from + turn);
    // Close early on a wide start, so the lights that make the story come on over a near map.
    if (job.wide !== null) return EVEN * share + (1 - EVEN) * (1 - (1 - share) ** 3);
    // Else faster toward the end, where the lights are done and the camera alone moves.
    return 0.6 * share + 0.4 * share ** 3;
  };
  const camera = (frame: number): View => {
    const out =
      frame >= turn && frame < from ? smooth((frame - turn) / (from - turn)) : 1 - along(frame);
    return between(far, near, 1 - out);
  };

  const lateLeads = story.lead === LATE;
  const both = story.closed > 0 && story.late > 0;

  /** Both counts on each frame, the lead's first. */
  const counts = beats.map((_, frame) => {
    const lit = [...litOn({ beats }, story.changes, frame).values()];
    const lead = lit.filter(({ status }) => (status === CLOSED) !== lateLeads).length;
    return [lead, lit.length - lead] as const;
  });
  /** The lead's, for the kick the number gets as a burst lands. */
  const leads = counts.map(([lead]) => lead);
  // The second count can be there on the way and gone at the end: late starts that all closed.
  // "Rewind" then stands below it, and the address waits until its place is free. Under a voice
  // the address is up all the way, so there it stands below too.
  const seconds = counts.map(([, second]) => second);
  const under = both || seconds.slice(turn, from).some((second) => second > 0);
  const low = both || (clock !== null && seconds.some((second) => second > 0));
  const free = low ? 0 : seconds.findLastIndex((second) => second > 0) + 1;
  const whole = Math.max(1, leads[0] ?? 1);
  const kick = (frame: number): number => {
    let sum = 0;
    for (let f = Math.max(from, frame - 12); f <= frame; f++) {
      const more = Math.max(0, (leads[f] ?? 0) - (leads[f - 1] ?? 0));
      sum += Math.min(1, Math.sqrt(more / whole) * 2.4) * Math.exp(-(frame - f) / 3.5);
    }
    return Math.min(1, sum);
  };

  const parts: Record<
    'number' | 'label' | 'second' | 'day' | 'clock' | 'address' | 'rewind',
    HTMLElement[]
  > = { number: [], label: [], second: [], day: [], clock: [], address: [], rewind: [] };
  const write = (part: keyof typeof parts, words: string): void => {
    for (const element of parts[part])
      if (element.textContent !== words) element.textContent = words;
  };

  const line = (root: HTMLElement, style: Readonly<Record<string, string>>): HTMLElement => {
    const element = document.createElement('div');
    Object.assign(element.style, {
      position: 'absolute',
      left: `${String(LEFT)}px`,
      whiteSpace: 'nowrap',
      fontWeight: '700',
      lineHeight: '1',
      transformOrigin: '0 100%',
      fontVariantNumeric: 'tabular-nums',
      textShadow: '0 0 3px #000, 0 0 8px #000, 0 0 14px rgb(0 0 0 / 0.8)',
      ...style,
    });
    root.append(element);
    return element;
  };

  return {
    beats,
    camera,
    mount(root) {
      const shade = line(root, { left: '0', top: '0', width: '360px', height: '316px' });
      shade.style.background =
        'linear-gradient(#000 0, #000 62%, rgb(0 0 0 / 0.86) 78%, rgb(0 0 0 / 0.4) 90%, transparent)';

      const place = line(root, {
        top: `${String(TOP)}px`,
        fontSize: '31px',
        letterSpacing: '-0.02em',
      });
      place.textContent = job.place;
      const size = Math.min(31, (31 * WIDE) / place.getBoundingClientRect().width);
      place.style.fontSize = `${String(size)}px`;

      const row = line(root, { top: `${String(TOP + 34)}px`, fontSize: '18px' });
      const day = document.createElement('span');
      const clock = document.createElement('span');
      day.style.display = 'inline-block';
      row.append(day, clock);
      // As wide as its widest day, so the clock beside it never jumps at midnight.
      const widths = [story.start, story.end].map((minute) => {
        day.textContent = dayWords(job.day, minute);
        return day.getBoundingClientRect().width;
      });
      day.style.width = `${String(Math.ceil(Math.max(...widths)) + 11)}px`;
      parts.day.push(day);
      parts.clock.push(clock);

      const lead = lateLeads ? LATE_COLOR : CLOSED_COLOR;
      parts.number.push(
        line(root, {
          top: `${String(NUMBER_TOP)}px`,
          fontSize: `${String(NUMBER_SIZE)}px`,
          letterSpacing: '-0.045em',
          color: lead,
        }),
      );
      // The biggest number the video says fits its column even as it swells.
      for (const number of parts.number) {
        const biggest = numberText(Math.max(...leads));
        number.textContent = biggest;
        const wide = number.getBoundingClientRect().width * (1 + SWELL);
        const tall = biggest.includes(',') ? COMMA_SIZE : NUMBER_SIZE;
        number.style.fontSize = `${String(Math.min(tall, (NUMBER_SIZE * WIDE) / wide))}px`;
      }
      parts.label.push(
        line(root, { top: `${String(LABEL_TOP)}px`, fontSize: '25px', color: lead }),
      );
      parts.second.push(
        line(root, {
          top: `${String(TOP + 152)}px`,
          fontSize: '20px',
          color: lateLeads ? CLOSED_COLOR : LATE_COLOR,
        }),
      );
      parts.address.push(
        line(root, { top: `${String(TOP + (low ? 175 : 154))}px`, fontSize: '19px' }),
      );
      write('address', ADDRESS);
      parts.rewind.push(
        line(root, { top: `${String(TOP + (under ? 176 : 155))}px`, fontSize: '19px' }),
      );
      for (const rewind of parts.rewind) {
        const mark =
          '<svg width="24" height="15" viewBox="0 0 24 15" style="margin-right:7px"><path fill="currentColor" d="M12 0v15L0 7.5zM24 0v15L12 7.5z"/></svg>';
        rewind.innerHTML = `${mark}${REWIND}`;
      }
      // The longest line the label ever says sets its size.
      for (const label of parts.label) {
        label.textContent = labelWords(story.lead, 2, job.why);
        const wide = label.getBoundingClientRect().width;
        label.style.fontSize = `${String(Math.min(25, (25 * WIDE) / wide))}px`;
      }
    },
    paint({ frame, minute, closed, late }) {
      const lead = lateLeads ? late : closed;
      const second = lateLeads ? closed : late;
      write('day', dayWords(job.day, minute));
      write('clock', `${clockText(minute)} ${job.zone}`);
      write('number', numberText(lead));
      write('label', labelWords(story.lead, lead, job.why));
      write('second', second === 0 ? '' : secondWords(lateLeads ? CLOSED : LATE, second));
      const hit = kick(frame);
      for (const number of parts.number) {
        number.style.transform = `scale(${(1 + SWELL * hit).toFixed(4)})`;
        number.style.color = `color-mix(in srgb, #fff ${String(Math.round(hit * 75))}%, ${lateLeads ? LATE_COLOR : CLOSED_COLOR})`;
      }
      // The address comes as the count is whole, stays over the loop and leaves as time runs back.
      // Under a voice, which never says it, it stands all through the build.
      const comes = clock === null ? Math.max(free, total - (HOLD + 0.3) * FPS) : from;
      const signs = Math.max(clamp((frame - comes) / 9), frame < turn ? 1 : 0);
      for (const address of parts.address) address.style.opacity = signs.toFixed(3);
      const rewinds = frame >= turn && frame < from ? '1' : '0';
      for (const rewind of parts.rewind) rewind.style.opacity = rewinds;
    },
  };
}
