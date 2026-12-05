import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { onRequest, onRequestGet } from '../page/functions/api/status.ts';
import { tick } from '../prober/src/tick.ts';
import { publicSummary, withLaterParts } from '../shared/history.ts';
import { PARTS, SHOWN } from '../shared/types.ts';
import type { Summary } from '../shared/types.ts';
import { Net, WHERE, healthy, startStore } from './harness.ts';
import type { Store } from './harness.ts';

let store: Store;
before(async () => {
  store = await startStore();
});
after(async () => {
  await store.close();
});

type Context = Parameters<typeof onRequestGet>[0];
const call = (handler: typeof onRequestGet, db: unknown): Promise<Response> =>
  Promise.resolve(handler({ env: { DB: db } } as unknown as Context)) as Promise<Response>;

test('before the first tick the summary is null', async () => {
  const before = Math.floor(Date.now() / 1000);
  const response = await call(onRequestGet, store.db);
  assert.equal(response.status, 200);
  const body = (await response.json()) as { served: number; summary: unknown };
  assert.deepEqual(Object.keys(body), ['served', 'summary']);
  assert.equal(body.summary, null);
  assert.equal(body.served >= before && body.served <= before + 5, true);
});

test('the summary as the checker wrote it, of the parts the site shows, with the headers and no cookie', async () => {
  const t = 1_800_000_300;
  await tick({ ...WHERE, DB: store.db }, t, healthy(new Net(t * 1000 + 2000)));
  const response = await call(onRequestGet, store.db);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'application/json; charset=utf-8');
  // Never kept: a reload answered from the browser's cache would set the page's clock back.
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('set-cookie'), null);
  assert.deepEqual([...response.headers.keys()].sort(), [
    'cache-control',
    'content-type',
    'x-content-type-options',
  ]);
  const text = await response.text();
  const row = (await store.sql<{ v: string }>("SELECT v FROM meta WHERE k = 'summary'"))[0]!.v;
  assert.match(text, /^\{"served":\d+,"summary":\{"v":1,/);
  // The checker checks every part; the answer carries the parts the site shows (SHOWN), so with
  // every part shown it is the stored summary as it is.
  assert.equal(
    text,
    `{"served":${(JSON.parse(text) as { served: number }).served},"summary":${publicSummary(row)}}`,
  );
  assert.equal(publicSummary(row, PARTS), row);
  const served = (JSON.parse(text) as { summary: Summary }).summary;
  assert.equal(served.now, t);
  assert.deepEqual(Object.keys(served.parts), [...SHOWN]);
  assert.deepEqual(Object.keys(served.days), [...SHOWN]);
});

test('a summary written before Flights was checked is answered with Flights not checked yet', async () => {
  // The store as the checker left it before the deploy that added Flights: no Flights part.
  const t = 1_800_000_600;
  await tick({ ...WHERE, DB: store.db }, t, healthy(new Net(t * 1000 + 2000)));
  const row = (await store.sql<{ v: string }>("SELECT v FROM meta WHERE k = 'summary'"))[0]!.v;
  const older = JSON.parse(row) as Summary;
  delete (older.parts as Partial<Summary['parts']>).flights;
  delete (older.days as Partial<Summary['days']>).flights;
  delete older.starts;
  const text = JSON.stringify(older);
  const answer = (await (
    await call(onRequestGet, {
      prepare: () => ({ first: () => Promise.resolve({ v: text }) }),
    })
  ).json()) as { summary: Summary };
  // As the site's switch says (SHOWN): with Flights off, the four parts as they are.
  assert.deepEqual(answer.summary, JSON.parse(publicSummary(text)));
  assert.deepEqual(Object.keys(answer.summary.parts), [...SHOWN]);
  // With Flights on, every part the page draws; Flights with no reading, no day and its checks
  // from the next tick.
  const summary = JSON.parse(publicSummary(text, PARTS)) as Summary;
  assert.deepEqual(summary.parts.flights, { s: 'unknown' });
  assert.equal(summary.days.flights.length, older.days.site.length);
  assert.equal(
    summary.days.flights.every((day) => day.every((n) => n === 0)),
    true,
  );
  assert.deepEqual(summary.starts, { flights: t + 300 });
  assert.deepEqual(summary.parts.site, older.parts.site);
  assert.deepEqual(summary.days.site, older.days.site);
  // A summary with every part, and text that is not one, are answered as they are.
  assert.equal(withLaterParts(row), row);
  assert.equal(withLaterParts('null'), 'null');
  assert.equal(withLaterParts('{"v":1'), '{"v":1');
});

test('a store that fails is a 503 that is not cached', async () => {
  for (const broken of [
    {
      prepare() {
        throw new Error('D1 is down');
      },
    },
    { prepare: () => ({ first: () => Promise.reject(new Error('D1 is down')) }) },
  ]) {
    const response = await call(onRequestGet, broken);
    assert.equal(response.status, 503);
    assert.equal(await response.text(), '{"error":"store"}');
    assert.equal(response.headers.get('cache-control'), 'no-store');
    assert.equal(response.headers.get('set-cookie'), null);
  }
});

test('every other method is refused', async () => {
  // Pages calls onRequest for a method with no handler of its own: POST, HEAD and the rest.
  const response = await call(onRequest, store.db);
  assert.equal(response.status, 405);
  assert.equal(response.headers.get('allow'), 'GET');
  assert.equal(await response.text(), '');
  const exported = await import('../page/functions/api/status.ts');
  assert.deepEqual(Object.keys(exported).sort(), ['onRequest', 'onRequestGet']);
});
