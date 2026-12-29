import { afterEach, describe, expect, it } from 'vitest';

import { startLegal } from '../legal';
import { panelPageShown, startPageLink } from '../page-link';

const SCHOOL = '/schools/ks/wrenwood-hill-school-201164001574/';
const DISTRICT = '/districts/ks/wrenwood-public-schools-2011640/';

describe('the page’s canonical address', () => {
  const stops: (() => void)[] = [];

  afterEach(() => {
    for (const stop of stops.splice(0).reverse()) stop();
    document.head.querySelector('link[rel="canonical"]')?.remove();
    history.replaceState(null, '', '/');
  });

  /** The one canonical address there is; throws on none or two. */
  function canonical(): string {
    const [link, more] = document.querySelectorAll<HTMLLinkElement>('link[rel="canonical"]');
    if (link === undefined || more !== undefined) throw new Error('not one canonical address');
    return link.href;
  }

  it('is the front page on the map, whatever its view', () => {
    history.replaceState(null, '', '/?at=39,-98,4&day=x');
    stops.push(startPageLink());
    expect(canonical()).toBe('https://snowlightmap.com/');
  });

  it('is the open school’s or district’s own page, and the front page again once it closes', () => {
    stops.push(startPageLink());
    const closeSchool = panelPageShown(SCHOOL);
    expect(canonical()).toBe(`https://snowlightmap.com${SCHOOL}`);
    // The next panel is in before the last one has gone: the next one's page stands.
    const closeDistrict = panelPageShown(DISTRICT);
    expect(canonical()).toBe(`https://snowlightmap.com${DISTRICT}`);
    closeSchool();
    expect(canonical()).toBe(`https://snowlightmap.com${DISTRICT}`);
    closeDistrict();
    expect(canonical()).toBe('https://snowlightmap.com/');
  });

  it('names a panel that opened before it started', () => {
    stops.push(panelPageShown(SCHOOL), startPageLink());
    expect(canonical()).toBe(`https://snowlightmap.com${SCHOOL}`);
  });

  it('is the full-screen page’s own address while one is shown, over a panel too', () => {
    stops.push(startPageLink(), panelPageShown(SCHOOL));
    for (const page of ['privacy', 'terms', 'how']) {
      history.replaceState(null, '', `/?school=201164001574&${page}`);
      const stop = startLegal(null);
      expect(canonical()).toBe(`https://snowlightmap.com/?${page}`);
      stop();
      expect(canonical()).toBe(`https://snowlightmap.com${SCHOOL}`);
    }
  });

  it('takes over the front page’s own, which index.html serves', () => {
    const served = document.createElement('link');
    served.rel = 'canonical';
    served.href = 'https://snowlightmap.com/';
    served.dataset.front = '';
    document.head.append(served);
    stops.push(startPageLink());
    expect(canonical()).toBe('https://snowlightmap.com/');
    stops.push(panelPageShown(SCHOOL));
    expect(canonical()).toBe(`https://snowlightmap.com${SCHOOL}`);
  });

  it('leaves a page served with one of its own as it is, and takes its own out when stopped', () => {
    const served = document.createElement('link');
    served.rel = 'canonical';
    served.href = 'https://snowlightmap.com/';
    document.head.append(served);
    stops.push(startPageLink(), panelPageShown(SCHOOL));
    expect(canonical()).toBe('https://snowlightmap.com/');
    served.remove();
    startPageLink()();
    expect(document.querySelector('link[rel="canonical"]')).toBeNull();
  });
});
