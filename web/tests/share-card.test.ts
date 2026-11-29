import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import indexHtml from '../index.html?raw';
import { copy } from '../src/copy';

const WEB = path.join(import.meta.dirname, '..');
const CARD = readFileSync(path.join(WEB, 'public', 'share-card.v1.png'));
const LIBRARY = readFileSync(
  path.join(WEB, '..', 'social', 'images', '2026-10-27-northeast-corridor-dev-log.png'),
);

describe("the open site's share preview (index.html og:image, public/share-card.v1.png)", () => {
  it('is the dev log library card, byte for byte: true after go-live, with no chance on it', () => {
    expect(CARD.equals(LIBRARY)).toBe(true);
    expect(CARD.subarray(1, 4).toString('latin1')).toBe('PNG');
    expect([CARD.readUInt32BE(16), CARD.readUInt32BE(20)]).toEqual([1600, 900]);
    // Under what X and the others take for a large preview.
    expect(CARD.length).toBeLessThan(5_000_000);
  });

  it('says no number of a chance beside it', () => {
    for (const text of [copy.share.description, copy.share.title]) {
      expect(text).not.toMatch(/\d\s*%|percent|chance|odds/iu);
    }
  });

  it('is in the page without the waitlist, beside the title and description', () => {
    const off = indexHtml
      .split('<!-- waitlist:off:start -->')[1]
      ?.split('<!-- waitlist:off:end -->')[0];
    expect(off).toContain('<meta property="og:title" content="%copy.share.title%" />');
    expect(off).toContain('<meta property="og:description" content="%copy.share.description%" />');
    expect(off).toContain('content="https://snowlightmap.com/share-card.v1.png"');
    // No og:image:alt: its words would ride in the first script, which has no room for them.
    expect(off).not.toContain('og:image:alt');
    expect(off).toContain('<meta name="twitter:card" content="summary_large_image" />');
  });
});
