/**
 * What an address of the map has open, however it says it: a school's or a district's own page
 * (/schools/<st>/<name>-<id>/), or a link by its id (?school=, ?district=), which becomes the page's
 * address once the panel has named it (src/state/url-store.ts).
 */
import type { Page } from '@playwright/test';

import { pagePlace } from '../src/state/page-path';

/** The address's query, with the school or district of a page's address in it as a link by id has it. */
export function addressOf(url: string): URLSearchParams {
  const { pathname, search } = new URL(url);
  const query = new URLSearchParams(search);
  const place = pagePlace(pathname);
  if (place !== null) query.set(place.kind, place.id);
  return query;
}

/** The map view the page's address holds: in ?at=, or kept with the entry of a page's address. */
export function viewAt(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const kept = history.state as { snowlightAt?: string } | null;
    return new URL(location.href).searchParams.get('at') ?? kept?.snowlightAt ?? null;
  });
}
