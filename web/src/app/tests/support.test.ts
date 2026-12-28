import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { flushSync, mount, unmount } from 'svelte';
import { describe, expect, it } from 'vitest';

import { appPrivacyCopy } from '../../copy-app-privacy';
import { legalCopy } from '../../copy-legal';
import { supportCopy } from '../../copy-support';
import LegalPage from '../../ui/LegalPage.svelte';

const words = (doc: unknown): string => JSON.stringify(doc);
const addresses = (text: string): string[] => [
  ...new Set(text.match(/[a-z]+@[a-z]+(?:\.[a-z]+)+/gu) ?? []),
];

describe.each([
  ['support', supportCopy],
  ['app-privacy', appPrivacyCopy],
] as const)("the iPhone app's page ?%s", (name, doc) => {
  it('gives the one address the privacy policy and the terms give', () => {
    expect(addresses(words(doc))).toEqual(addresses(words(legalCopy)));
    expect(addresses(words(doc))).toHaveLength(1);
  });

  it('shows its title, its sections and the address', () => {
    const target = document.createElement('div');
    document.body.append(target);
    const page = mount(LegalPage, {
      target,
      props: { page: name, onclose: () => undefined },
    });
    flushSync();
    expect(target.querySelector('h1')?.textContent).toBe(doc.title);
    expect([...target.querySelectorAll('h2')].map((heading) => heading.textContent)).toEqual(
      doc.sections.map((section) => section.heading),
    );
    expect(target.textContent).toContain(addresses(words(doc))[0]);
    void unmount(page);
    target.remove();
  });
});

/** What the pages say our server keeps, held to the code that keeps it. */
describe("the pages' numbers for the app's alerts and friends", () => {
  const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
  const code = (file: string): string => readFileSync(path.join(REPO, file), 'utf8');
  const constant = (file: string, name: string): string =>
    new RegExp(`const ${name} = (.+);`, 'u').exec(code(file))?.[1] ?? `no ${name} in ${file}`;
  const app = words(appPrivacyCopy);
  const support = words(supportCopy);
  const site = words(legalCopy.pages.privacy);

  it('a phone goes 90 days after it was last seen, and has at most 5 schools', () => {
    expect(constant('api/src/phones.ts', 'KEEP_DAYS')).toBe('90');
    expect(constant('api/src/validate.ts', 'MAX_SCHOOLS')).toBe('5');
    expect(app).toContain('90 days after the app last checked in');
    expect(site).toContain('90 days after the app last checked in');
    expect(support).toContain('If you have not opened it for 90 days, alerts stop until you do.');
    expect(app).toContain('Up to 5 saved schools');
    expect(site).toContain('up to 5 saved schools, your alert settings, the last day');
  });

  it('a place in a group goes after 60 days or on June 30, and 9 others see it', () => {
    expect(constant('api/src/friends.ts', 'KEEP_DAYS')).toBe('60');
    expect(constant('api/src/friends.ts', 'GROUP_SIZE')).toBe('10');
    expect(constant('api/src/friends.ts', 'CODE_DAYS')).toBe('7');
    expect(constant('api/src/friends.ts', 'PICKS_TO')).toBe('21 * 60');
    expect(code('api/src/friends.ts')).toContain('`${year}-06-30`');
    for (const text of [app, site]) {
      expect(text).toContain(
        '60 days after the app last checked in, and every group ends on June 30',
      );
    }
    expect(support).toContain('your place is deleted after 60 days');
    expect(app).toContain('9 at most');
    expect(app).toContain('or from 9 PM');
  });

  it('a scrambled address stays up to 2 days: a day, and up to a day more until the daily run', () => {
    const sweep = code('api/src/auth.ts');
    expect(sweep).toContain("bucket NOT LIKE 'admin-net:%'\",\n    ).bind(now - DAY_MS)");
    expect(code('api/wrangler.toml')).toContain('crons = ["23 8 * * *"]');
    for (const text of [app, site]) {
      expect(text).toContain('keep a scrambled form of it for up to 2 days');
    }
  });

  it("names each thing the server's tables hold of a person, and no column has come since", () => {
    const columns = (file: string, table: string): string[] => {
      const body = new RegExp(`CREATE TABLE ${table} \\(([\\s\\S]*?)\\n\\)`, 'u').exec(code(file));
      return [...(body?.[1] ?? '').matchAll(/^ {2}([a-z_]+) /gmu)].map((found) => found[1] ?? '');
    };
    // One more column here is one more thing to say on ?app-privacy and ?privacy first.
    expect(columns('api/migrations/0007_phones.sql', 'phones')).toEqual([
      ...['id', 'secret_hash', 'token', 'env', 'schools', 'status', 'chance', 'threshold'],
      ...['night_before', 'night_time', 'quiet_from', 'quiet_to', 'card', 'start_token', 'sent'],
      ...['created_on', 'seen_on', 'failures', 'failing_since'],
    ]);
    // name_key is the name once more, as two of them are compared.
    expect(columns('api/migrations/0008_friends.sql', 'friend_members')).toEqual([
      ...['key_hash', 'group_id', 'ref', 'name', 'name_key', 'color', 'day', 'side', 'looked'],
      ...['streak', 'right_picks', 'told_picks', 'flakes', 'seen_on', 'joined_at'],
    ]);
    expect(columns('api/migrations/0008_friends.sql', 'friend_groups')).toEqual([
      ...['id', 'code_hash', 'code_until', 'zone', 'keeper', 'made_on'],
    ]);
  });

  it("the storm card's times are the sender's", () => {
    const card = code('pipeline/snowlight/notify/card.py');
    expect(card).toContain('SHOWN: Final = timedelta(minutes=30)');
    expect(card).toContain('LAST: Final = time(11, 45)');
    expect(support).toContain('about half an hour after your school says it is closed');
    expect(support).toContain('always over by noon');
  });
});
