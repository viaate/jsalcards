import { describe, expect, it } from 'vitest';

import { copy } from '../src/copy';
import { frontLinksCopy } from '../src/copy-front-links';
import { waitlistCopy } from '../src/copy-waitlist';
import { escapeHtml, pageCopy, renderHtmlCopy } from '../tools/html-copy';
import indexHtml from '../index.html?raw';
import privacyHtml from '../privacy.html?raw';

describe('renderHtmlCopy', () => {
  it('fills placeholders from the copy object', () => {
    const html = '<title>%copy.appName%</title><p>%copy.status.closed%</p>';
    expect(renderHtmlCopy(html, copy)).toBe('<title>Snowlight</title><p>Closed</p>');
  });

  it('escapes HTML-significant characters', () => {
    expect(escapeHtml(`<a href="x">Tom & Jerry's</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&#39;s&lt;/a&gt;',
    );
    expect(renderHtmlCopy('%copy.a%', { a: '"<b>"' })).toBe('&quot;&lt;b&gt;&quot;');
  });

  it('refuses a placeholder with no matching string', () => {
    expect(() => renderHtmlCopy('%copy.missing%', copy)).toThrow(/does not exist/);
    expect(() => renderHtmlCopy('%copy.status%', copy)).toThrow(/is not a string/);
    expect(() => renderHtmlCopy('%copy.appName.length%', copy)).toThrow(/does not exist/);
  });

  it('leaves index.html with no unfilled placeholders and no strings of its own', () => {
    const rendered = renderHtmlCopy(
      indexHtml,
      pageCopy(copy, waitlistCopy, undefined, frontLinksCopy),
    );
    expect(rendered).not.toMatch(/%copy\./);
    expect(rendered).toContain(`<title>${copy.meta.title}</title>`);
    expect(rendered).toContain(`content="${copy.meta.description}"`);
    expect(indexHtml).toMatch(/<title>%copy\.meta\.title%<\/title>/);
    // The front page's own links, in the page as served (the menu shows them, ui/MenuPanel.svelte).
    expect(
      [...rendered.matchAll(/<a href="(\/[^"]*)">([^<]*)<\/a>/gu)].map((link) => link.slice(1)),
    ).toEqual([
      // The map in words (#words): the first two for everyone, the rest for a reader that runs no
      // script (tests/plain-readers.test.ts).
      ['/snow-day-chance/', 'Snow day chances'],
      ['/schools/', 'Schools by state'],
      ['/schools/ca/hollywood-senior-high-062271003088/', frontLinksCopy.pageOne],
      ['/schools/ca/names/ho.txt', frontLinksCopy.byNameOne],
      ['/schools/ids/0622710.txt', frontLinksCopy.byIdOne],
      ['/about/', 'What is Snowlight Map?'],
      ['/llms.txt', frontLinksCopy.guide],
      ['/schools/', 'Schools by state'],
      ['/?how', 'How Snowlight guesses'],
      ['/about/', 'What is Snowlight Map?'],
    ]);
    // The site's name and its other one, for a search engine (schema.org WebSite), and nothing else.
    const ld =
      /<script type="application\/ld\+json">([\s\S]*?)<\/script>/u.exec(rendered)?.[1] ?? '';
    expect(JSON.parse(ld)).toEqual({
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: copy.appName,
      alternateName: 'Snowlight Map',
      url: 'https://snowlightmap.com/',
    });
  });

  it('fills the waitlist and its privacy page from the waitlist words', () => {
    const tree = pageCopy(copy, waitlistCopy, undefined, frontLinksCopy);
    expect(renderHtmlCopy(indexHtml, tree)).toContain(`>${waitlistCopy.headline}</h1>`);
    const privacy = renderHtmlCopy(privacyHtml, tree);
    expect(privacy).not.toMatch(/%copy\./);
    expect(privacy).toContain(`<title>${waitlistCopy.privacy.title}</title>`);
  });
});

describe('pageCopy', () => {
  it('puts the waitlist words beside copy.ts and leaves copy.ts alone without them', () => {
    expect(pageCopy(copy, undefined)).toBe(copy);
    expect(renderHtmlCopy('%copy.waitlist.when%', pageCopy(copy, waitlistCopy))).toBe(
      waitlistCopy.when,
    );
  });

  it('refuses a copy tree that already has its own waitlist', () => {
    expect(() => pageCopy({ waitlist: 'x' }, waitlistCopy)).toThrow(/own "waitlist"/);
    expect(() => pageCopy({ links: 'x' }, undefined, undefined, frontLinksCopy)).toThrow(
      /own "links"/,
    );
  });
});
