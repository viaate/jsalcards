import { afterEach, describe, expect, it } from 'vitest';

import { startLegal } from '../legal';
import {
  PANEL_PAGE,
  frontWords,
  nameTab,
  panelPageShown,
  placeShown,
  putWords,
  servedPage,
  startPageLink,
} from '../page-link';

const SCHOOL = '/schools/ks/wrenwood-hill-school-201164001574/';
const DISTRICT = '/districts/ks/wrenwood-public-schools-2011640/';

describe('the page’s canonical address', () => {
  const stops: (() => void)[] = [];

  afterEach(() => {
    for (const stop of stops.splice(0).reverse()) stop();
    document.head.querySelector('link[rel="canonical"]')?.remove();
    history.replaceState(null, '', '/');
    delete window.snowlightPage;
    placeShown(false);
    delete window.snowlightPanel;
  });

  const SERVED = {
    path: SCHOOL,
    title: 'Wrenwood Hill School, as served',
    description: 'What its page says it is.',
    front: { title: 'The map', description: 'The country.' },
    text: document.createElement('div'),
    asServed: document.createElement('div'),
    words: document.createElement('section'),
  };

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

  it('stays a school’s or a district’s own page while one is shown at that page’s address', () => {
    stops.push(startPageLink(), panelPageShown(DISTRICT));
    history.replaceState(null, '', `${DISTRICT}?privacy`);
    const stop = startLegal(null);
    expect(canonical()).toBe(`https://snowlightmap.com${DISTRICT}`);
    stop();
    // At a link by id, which is served as no page of its own, it is the full-screen page's.
    history.replaceState(null, '', '/?district=2011640&terms');
    stops.push(startLegal(null));
    expect(canonical()).toBe('https://snowlightmap.com/?terms');
  });

  it('is the page’s own once a link by id under a full-screen page has become that page’s address', () => {
    history.replaceState(null, '', '/?district=2011640&how');
    stops.push(startPageLink(), startLegal(null));
    placeShown(true);
    expect(canonical()).toBe('https://snowlightmap.com/?how');
    // The address store hears which page it is, and gives the address the page's (url-store.ts).
    const store = (): void => {
      history.replaceState(null, '', `${window.snowlightPanel ?? ''}?how`);
    };
    window.addEventListener(PANEL_PAGE, store, { once: true });
    stops.push(panelPageShown(DISTRICT));
    expect(location.pathname).toBe(DISTRICT);
    expect(canonical()).toBe(`https://snowlightmap.com${DISTRICT}`);
  });

  it('takes over the front page’s own, which index.html adds', () => {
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

  it('is none for a link by id until its panel has named its page: never the front page’s', () => {
    history.replaceState(null, '', '/?school=201164001574');
    stops.push(startPageLink());
    placeShown(true);
    expect(document.querySelector('link[rel="canonical"]')).toBeNull();
    const close = panelPageShown(SCHOOL);
    expect(canonical()).toBe(`https://snowlightmap.com${SCHOOL}`);
    close();
    placeShown(false);
    expect(canonical()).toBe('https://snowlightmap.com/');
  });

  it('keeps up the one a school’s page was served with, all the while its panel is on the way', () => {
    history.replaceState(null, '', SCHOOL);
    const served = document.createElement('link');
    served.rel = 'canonical';
    served.href = `https://snowlightmap.com${SCHOOL}`;
    document.head.append(served);
    window.snowlightPage = SERVED;
    placeShown(true);
    stops.push(startPageLink());
    expect(canonical()).toBe(`https://snowlightmap.com${SCHOOL}`);
    const close = panelPageShown(DISTRICT);
    expect(canonical()).toBe(`https://snowlightmap.com${DISTRICT}`);
    history.replaceState(null, '', '/');
    close();
    placeShown(false);
    expect(canonical()).toBe('https://snowlightmap.com/');
  });

  it('says on the window which page is open, and keeps it for who asks later', () => {
    const heard: (string | undefined)[] = [];
    const hear = (): void => {
      heard.push(window.snowlightPanel);
    };
    addEventListener(PANEL_PAGE, hear);
    stops.push(panelPageShown(SCHOOL), panelPageShown(DISTRICT));
    removeEventListener(PANEL_PAGE, hear);
    expect(heard).toEqual([SCHOOL, DISTRICT]);
  });

  it('keeps the map in words out of a school’s own page until its panel closes', () => {
    const words = document.createElement('section');
    words.id = 'words';
    window.snowlightPage = { ...SERVED, words };
    placeShown(true);
    expect(frontWords()).toBe(words);
    putWords(words);
    expect(words.isConnected).toBe(false);
    placeShown(false);
    expect(words.parentNode).toBe(document.body);
    // Opened again over the page, a menu that gives the words back leaves them out.
    placeShown(true);
    putWords(words);
    expect(words.isConnected).toBe(false);
    placeShown(false);
    words.remove();
  });

  it('gives the tab the page’s own words, as served where it is that page, and the map’s back', () => {
    const meta = document.createElement('meta');
    meta.name = 'description';
    document.head.append(meta);
    window.snowlightPage = SERVED;
    const back = nameTab(SCHOOL, 'made here', 'made here');
    expect([document.title, meta.content]).toEqual([SERVED.title, SERVED.description]);
    back();
    expect([document.title, meta.content]).toEqual(['The map', 'The country.']);
    nameTab(DISTRICT, 'A district', 'Its day')();
    expect(document.title).toBe('The map');
    expect(servedPage(SCHOOL)).toBe(SERVED);
    expect(servedPage(DISTRICT)).toBeNull();
    expect(servedPage(undefined)).toBeNull();
    meta.remove();
  });
});
