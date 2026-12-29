// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';

import { takeStaticShell } from '../static-shell';

afterEach(() => {
  document.body.innerHTML = '';
});

it('keeps the second half of the page’s one main heading as the live shell takes over', () => {
  document.body.innerHTML = `
    <div data-static-shell>
      <h1 data-brand>Snowlight<span class="sr-only">: what it is</span></h1>
    </div>
    <div><h1 data-brand><button>Snowlight</button></h1></div>`;
  takeStaticShell(document)?.retire(document);
  expect(document.querySelectorAll('h1')).toHaveLength(1);
  expect(document.querySelector('h1')?.textContent).toBe('Snowlight: what it is');
});
