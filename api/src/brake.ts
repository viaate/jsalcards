/**
 * The brakes of the two doors anybody can ask at without a key, /mcp (mcp.ts) and /ask (ask-page.ts):
 * so many questions a minute and a day for one network, and so many a day for all. The counts are in
 * this running copy of the Worker alone, as those of open/slow.ts: a question never writes to the
 * database, and so no count is shared by all copies.
 */
import { networkOf } from './http';

/**
 * A network's requests a minute and a day, and everybody's a day. An AI service asks for all its
 * users from a few networks, so theirs are wide; the last is a tenth of the site's free 100,000.
 */
export const LIMITS = { minute: 60, day: 2_000, all: 10_000 };
const MOST_NETWORKS = 2_000;
const DAY_MS = 86_400_000;

/** Whom a brake counts as one. IPv6 is given out by the /48, which has 65,536 of networkOf's /64. */
export const askerOf = (ip: string): string =>
  networkOf(ip).replace(/^([^:]+:[^:]+:[^:]+):[^:]+::\/64$/u, '$1::/48');

/** One door's counts. */
export class Brake {
  private day = -1;
  private all = 0;
  private readonly networks = new Map<string, { minute: number; now: number; today: number }>();

  /** Counts one request; the seconds until the next may come where this one is too many, or null. */
  tooMany(network: string, now: number): number | null {
    const today = Math.floor(now / DAY_MS);
    if (today !== this.day || this.networks.size > MOST_NETWORKS) this.networks.clear();
    if (today !== this.day) this.all = 0;
    this.day = today;
    const minute = Math.floor(now / 60_000);
    const had = this.networks.get(network) ?? { minute, now: 0, today: 0 };
    if (had.minute !== minute) {
      had.minute = minute;
      had.now = 0;
    }
    this.networks.set(network, had);
    const tomorrow = Math.ceil(((today + 1) * DAY_MS - now) / 1000);
    if (this.all >= LIMITS.all || had.today >= LIMITS.day) return tomorrow;
    if (had.now >= LIMITS.minute) return Math.ceil(((minute + 1) * 60_000 - now) / 1000);
    had.now++;
    had.today++;
    this.all++;
    return null;
  }
}
