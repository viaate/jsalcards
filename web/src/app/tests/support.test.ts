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
