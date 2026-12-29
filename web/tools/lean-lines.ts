/**
 * The state lines of the still map in index.html, written in fewer characters: the same strokes, in
 * an order in which each starts near where the last one ended, so a move is a few digits, and one
 * that starts just there needs none. scripts/build-geo.mjs writes every line with its own full
 * start ("M3143 2367l-132-1"); a page that draws them only as strokes, round at their ends and at
 * their corners (.still), looks the same whatever their order and direction. The page downloads
 * some 380 B less (e2e/shell.spec.ts PAGE_GZIP_BUDGET), which its words for plain readers take.
 */

/** One line: where it starts, its steps (dx, dy, dx, dy, …), and where it ends. */
interface Line {
  readonly x: number;
  readonly y: number;
  readonly steps: readonly number[];
  readonly endX: number;
  readonly endY: number;
}

/** The lines of a path that has only "M x y l dx dy …" in whole numbers, or null for any other. */
function linesOf(d: string): Line[] | null {
  if (!/^(?:M-?\d+ ?-?\d+l-?\d+(?: ?-?\d+)*)+$/u.test(d)) return null;
  const lines: Line[] = [];
  for (const part of d.split('M').slice(1)) {
    const [x = 0, y = 0, ...steps] = (part.match(/-?\d+/gu) ?? []).map(Number);
    if (steps.length === 0 || steps.length % 2 !== 0) return null;
    let endX = x;
    let endY = y;
    steps.forEach((step, i) => {
      if (i % 2 === 0) endX += step;
      else endY += step;
    });
    lines.push({ x, y, steps, endX, endY });
  }
  return lines;
}

/** The same line drawn from its other end. */
function turned({ x, y, steps, endX, endY }: Line): Line {
  const back: number[] = [];
  for (let i = steps.length - 2; i >= 0; i -= 2)
    back.push(0 - (steps[i] ?? 0), 0 - (steps[i + 1] ?? 0));
  return { x: endX, y: endY, steps: back, endX: x, endY: y };
}

/** Numbers as a path writes them: a space before each but the first, unless its sign is there. */
function written(numbers: readonly number[]): string {
  return numbers.map((n, i) => (i > 0 && n >= 0 ? ` ${String(n)}` : String(n))).join('');
}

/** The characters it takes to go from where `from` ends to where `to` starts. */
function moveCost(from: Line, to: Line): number {
  const dx = to.x - from.endX;
  const dy = to.y - from.endY;
  return dx === 0 && dy === 0 ? 0 : 1 + written([dx, dy]).length;
}

/** Every line once, from `first` on, each time the nearest one left. */
function chain(lines: readonly Line[], first: number): { order: Line[]; cost: number } {
  const left = lines.slice();
  let last = left.splice(first, 1)[0];
  const order = last === undefined ? [] : [last];
  let cost = 0;
  while (last !== undefined && left.length > 0) {
    let best = { at: 0, line: left[0] ?? last, cost: Infinity };
    for (const [at, line] of left.entries()) {
      for (const way of [line, turned(line)]) {
        const away = moveCost(last, way);
        if (away < best.cost) best = { at, line: way, cost: away };
      }
    }
    left.splice(best.at, 1);
    order.push(best.line);
    cost += best.cost;
    last = best.line;
  }
  return { order, cost };
}

/** `d` with the same lines in fewer characters; as it is where it holds anything else. */
export function leanLines(d: string): string {
  const lines = linesOf(d);
  if (lines === null) return d;
  let best = chain(lines, 0);
  for (let first = 1; first < lines.length; first++) {
    const next = chain(lines, first);
    if (next.cost < best.cost) best = next;
  }
  let out = '';
  let last: Line | null = null;
  for (const line of best.order) {
    if (last === null) out = `m${written([line.x, line.y, ...line.steps])}`;
    else if (moveCost(last, line) === 0) {
      out += `${(line.steps[0] ?? 0) < 0 ? '' : ' '}${written(line.steps)}`;
    } else out += `m${written([line.x - last.endX, line.y - last.endY, ...line.steps])}`;
    last = line;
  }
  return out.length < d.length ? out : d;
}
