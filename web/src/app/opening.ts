/**
 * A link that opens one school or one district, told to the rest of the page
 * (app/opener.ts sets it up from the page's head, before the app's first
 * script runs): what was asked for early, and what waits for what, so that
 * the panel's answer comes first, then the map around it, then everything
 * else. Any other visit has none (`window.snowlightOpen` is undefined), and nothing waits. The
 * page looks once, as it starts (App.svelte), and hands on what it found.
 */

import type { MapView } from '../map/basemap/bounds';

export interface Opening {
  readonly kind: 'school' | 'district';
  readonly id: string;
  /** Its own small file of the directory (data/open-format.ts); null when the build ships none. */
  readonly file: string | null;
  /** Its part of the chances (data/open.ts); null in a build that names no live root. */
  readonly part: string | null;
  /**
   * The answer to a request the head made for `url`, once: the reader that would ask for the
   * file takes it in place of a request of its own, and may give up on it as on that (`init`'s
   * signal). Undefined for any other, for one taken already, and for one asked for too long ago
   * to stand for a read made now.
   */
  take(url: string, init?: RequestInit): Promise<Response> | undefined;
  /** Settles once the panel shows its answer, or that has taken too long to wait for. */
  readonly answered: Promise<void>;
  /** The panel shows its answer, or there is none to wait for. */
  answer(): void;
  /** Settles once the map around the place is drawn, or nothing need wait for it any more. */
  readonly near: Promise<void>;
  /** The map around the place is drawn, or someone has gone on to something else. */
  arrive(): void;
  /**
   * The view the map opens at, clear of the panel, once the place is known (app/boot.ts); null
   * where it is not known from the link's own file, and the map goes there from the country.
   */
  readonly aim: Promise<MapView | null>;
  readonly aimAt: (view: MapView | null) => void;
  /** Settles once the map's code is in, but for its last file: the line is free for its tiles. */
  readonly coded: Promise<void>;
}

declare global {
  interface Window {
    /** Set by app/opener.ts for a link to one school or district; absent for any other visit. */
    snowlightOpen?: Opening;
  }
}
