import { flushSync, mount, unmount } from 'svelte';
import { describe, expect, it } from 'vitest';

import { legalCopy } from '../../copy-legal';
import { supportCopy } from '../../copy-support';
import LegalPage from '../../ui/LegalPage.svelte';

const words = (doc: unknown): string => JSON.stringify(doc);
const addresses = (text: string): string[] => [
  ...new Set(text.match(/[a-z]+@[a-z]+(?:\.[a-z]+)+/gu) ?? []),
];

describe('the Support page (?support)', () => {
  it('gives the one address the privacy policy and the terms give', () => {
    expect(addresses(words(supportCopy))).toEqual(addresses(words(legalCopy)));
    expect(addresses(words(supportCopy))).toHaveLength(1);
  });

  it('shows its title, its sections and the address', () => {
    const target = document.createElement('div');
    document.body.append(target);
    const page = mount(LegalPage, {
      target,
      props: { page: 'support', onclose: () => undefined },
    });
    flushSync();
    expect(target.querySelector('h1')?.textContent).toBe(supportCopy.title);
    expect([...target.querySelectorAll('h2')].map((heading) => heading.textContent)).toEqual(
      supportCopy.sections.map((section) => section.heading),
    );
    expect(target.textContent).toContain(addresses(words(supportCopy))[0]);
    void unmount(page);
    target.remove();
  });
});
