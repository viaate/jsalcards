import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { describe, expect, it } from 'vitest';

import { copy } from '../src/copy';
import { joinCopy } from '../src/copy-join';
import { keepAppStore } from '../tools/get-page';
import { pageCopy, renderHtmlCopy } from '../tools/html-copy';
import { JOIN_FILE, joinPage } from '../tools/join-page';
import { dropComments } from '../tools/page-comments';

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file: string): string => readFileSync(path.join(WEB, file), 'utf8');
const STORE = 'https://apps.apple.com/us/app/example/id1234567890';

/** The page as a build with that App Store address, or none, writes it. */
const built = (store: string | null): string =>
  dropComments(
    keepAppStore(
      renderHtmlCopy(read('join.html'), pageCopy(copy, undefined, undefined, undefined, joinCopy)),
      store,
    ),
  );

describe('the invite page (join.html, vite.join.config.ts)', () => {
  it('has its words, and no placeholder left', () => {
    for (const words of [joinCopy.heading, joinCopy.open, joinCopy.noApp, joinCopy.age]) {
      expect(built(null)).toContain(words);
    }
    expect(built(null)).not.toMatch(/%copy\.|%appstore|appstore:/u);
    expect(built(STORE)).not.toMatch(/%copy\.|%appstore|appstore:/u);
  });

  it('links to the App Store only in a build that knows the page there', () => {
    expect(built(null)).not.toContain('apps.apple.com');
    expect(built(null)).not.toContain(joinCopy.store);
    expect(built(STORE)).toContain(`href="${STORE}"`);
    expect(built(STORE)).toContain(joinCopy.store);
  });

  it('may ask no server for anything but its font and icon', () => {
    const page = built(STORE);
    const policy =
      /http-equiv="Content-Security-Policy"\s+content="([^"]+)"/u.exec(page)?.[1] ?? '';
    expect(policy.split('; ').sort()).toEqual([
      "base-uri 'none'",
      "default-src 'none'",
      "font-src 'self'",
      "form-action 'none'",
      "img-src 'self'",
      "script-src 'unsafe-inline'",
      "style-src 'unsafe-inline'",
    ]);
    expect(page).toContain('<meta name="referrer" content="no-referrer" />');
    expect(page).toContain('content="noindex, nofollow"');
    expect(page).not.toMatch(/<script[^>]*\bsrc=|fetch\(|sendBeacon|XMLHttpRequest|clipboard/u);
  });

  it("takes a code and a school of exactly the server's forms", () => {
    const form = /var FORM = (\/\^#\((.+?)\)\\\.\((.+?)\)\$\/i);/u.exec(read('join.html'));
    const code = /const CODE = \/\^(.+?)\$\/;/u.exec(read('../api/src/friends.ts'))?.[1];
    const school = /const SCHOOL_ID = \/\^\(\?:(.+?)\)\$\/;/u.exec(
      read('../api/src/validate.ts'),
    )?.[1];
    expect(form?.[2]).toBe(code);
    expect(form?.[3]).toBe(school);
    // The built page's script has shorter names, and the same forms.
    expect(built(null)).toContain(form?.[1]);
  });

  it('is written to /join/index.html', () => {
    const page = { fileName: 'join.html' };
    const hook = joinPage({ appStoreUrl: null }).generateBundle as unknown as {
      handler: (options: unknown, bundle: Record<string, unknown>) => void;
    };
    hook.handler({}, { 'join.html': page });
    expect(page.fileName).toBe(JOIN_FILE);
    expect(JOIN_FILE).toBe('join/index.html');
    expect(() => {
      hook.handler({}, {});
    }).toThrow(/no join\.html/u);
  });

  it("is built by the deploy after the site, with the site's base and the store's address", () => {
    const workflow = read('../.github/workflows/preview.yml');
    const site = workflow.indexOf('npx vite build --base="${BASE_PATH}/"');
    const join = workflow.indexOf(
      'npx vite build --config vite.join.config.ts --base="${BASE_PATH}/"',
    );
    expect(site).toBeGreaterThan(0);
    expect(join).toBeGreaterThan(site);
    expect(workflow.indexOf('actions/upload-pages-artifact')).toBeGreaterThan(join);
    expect(workflow.slice(join)).toMatch(
      /test -f dist\/join\/index\.html[\s\S]*?VITE_APP_STORE_URL: \$\{\{ vars\.APP_STORE_URL \}\}/u,
    );
  });
});
