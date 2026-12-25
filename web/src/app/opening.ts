/**
 * A link that opens one school or one district, told to the rest of the page
 * (app/opener.ts sets it up from the page's head, before the app's first
 * script runs): what was asked for early, and what waits for what, so that
 * the panel's answer comes first, then the map around it, then everything
 * else. Any other visit has none, and nothing waits. The page looks once, as
 * it starts (App.svelte), and hands on what it found.
 */

import type { MapView } from '../map/basemap/bounds';
import type { UrlState } from '../state/url';

/** Where the map opens, on the screen as it is now. */
export type Aim = () => MapView | null;

/** What the page shows, read afresh each time (state/url-store.ts). */
export interface Page {
  readonly state: Pick<UrlState, 'view'> & {
    readonly selection: { readonly id: string } | null;
  };
}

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
   * The view the map opens at, clear of the panel, once the place is known (app/boot.ts), worked
   * out as the map is made: the screen may have turned since. Null where the place is not known
   * from the link's own file, and the map goes there from the country.
   */
  readonly aim: Promise<Aim | null>;
  readonly aimAt: (aim: Aim | null) => void;
  /**
   * Where to make the map: at the place, once known, while `page` has it open and names no view of
   * its own; else null.
   */
  place(page: Page): Promise<MapView | null>;
  /** Whether `page` has left the place, as the map is made: nothing waits for the map there then. */
  left(page: Page): boolean;
  /** Settles once the map's code is in, but for its last file: the line is free for its tiles. */
  readonly coded: Promise<void>;
}

declare global {
  interface Window {
    /** Set by app/opener.ts for a link to one school or district; absent for any other visit. */
    snowlightOpen?: Opening;
    /** The opener on its way, for an address that may be such a link (tools/opener.ts). */
    snowlightOpener?: Promise<unknown>;
  }
}
