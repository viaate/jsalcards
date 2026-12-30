import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import {
  SITE_LIST,
  closings,
  forecast,
  moduleOf,
  ms,
  startWorld,
  type World,
} from './open-world.ts';

/** /ask, the finder's answer as a page. A winter Tuesday, 7:02 AM in Michigan. */
const AT = '2027-01-12T12:02:00Z';
const READ = '2027-01-12T12:00:41Z';
const MADE = '2027-01-12T11:40:00Z';
const DAYS = ['2027-01-12', '2027-01-13'];
const HIGH = '269999000003';
const PINE = {
  '2699990': {
    zone: 'America/Detroit',
    days: [
      [0.43, 0.2],
      [0.02, 0.1],
    ] as never,
  },
  '2699991': {
    zone: 'America/Detroit',
    days: [
      [0.43, 0.2],
      [0.02, 0.1],
    ] as never,
  },
};

let world: World;
before(async () => {
  world = await startWorld();
});
after(() => world.api.close());

let network = 0;
const freshIp = (): string => `198.51.${++network}.7`;

async function get(
  path: string,
  { at = AT, ip = freshIp(), method = 'GET', headers = {} as Record<string, string> } = {},
) {
  world.host.now = ms(at);
  const answer = await world.api.mf.dispatchFetch(`https://api.test${path}`, {
    method,
    headers: { 'CF-Connecting-IP': ip, 'X-Test-Now': String(ms(at)), ...headers },
  });
  return { status: answer.status, headers: answer.headers, body: await answer.text() };
}

/** What a plain reader is left with: the words, without the form and the head. */
const plain = (html: string): string =>
  html
    .replace(/<head>.*?<\/head>|<form.*?<\/form>/gsu, '')
    .replace(/<[^>]*>/gu, '\n')
    .replace(/&quot;/gu, '"')
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&amp;/gu, '&')
    .replace(/\n+/gu, '\n')
    .trim();

/** Asks with these files on the hosts, in a minute of its own: nothing kept is young enough. */
let minute = 0;
async function told(
  question: string,
  rows: Parameters<typeof closings>[1] = {},
  [at, read, made]: readonly [string, string, string] = [AT, READ, MADE],
  days = DAYS,
  chances: Parameters<typeof forecast>[2] = PINE,
) {
  const after = minute++ * 120_000;
  const later = (time: string): string =>
    new Date(ms(time) + after).toISOString().replace('.000', '');
  world.host.closings = closings(later(read), rows);
  world.host.forecast = forecast(later(made), days, chances);
  const { status, body } = await get(`/ask?${question}`, { at: later(at) });
  assert.equal(status, 200);
  return { html: body, text: plain(body) };
}

describe('/ask', () => {
  it('says the answer first, then the day, the time, the chance and the page', async () => {
    const { html, text } = await told('q=is+Pine+Hollow+High+School+closed+today%3F');
    const [asked, answer, ...rest] = text.split('\n');
    assert.equal(asked, 'You asked: “is Pine Hollow High School closed today?”');
    assert.match(
      answer!,
      /^Pine Hollow High School in Pine Hollow, MI has no closing or delay posted so far for Tue, Jan 12 or Wed, Jan 13 \(as of 7:\d\d AM Eastern time on Tue, Jan 12\)\. Snow day chance for Tue, Jan 12: 43%, and for Wed, Jan 13: 2%\.$/,
    );
    const all = rest.join('\n');
    assert.match(
      all,
      /^No closing or delay posted so far for Tue, Jan 12 or Wed, Jan 13\. Closings last read at 7:\d\d AM Eastern time on Tue, Jan 12\.$/m,
    );
    assert.match(all, /^Snow day chance for Tue, Jan 12: 43%, and for Wed, Jan 13: 2%\.$/m);
    const page = `https://snowlightmap.com/schools/mi/pine-hollow-high-school-${HIGH}/`;
    assert.ok(all.includes(page) && html.includes(`${page} <a href="${page}">Open</a>`));
    assert.match(all, /does not mean that a school is open/);
    assert.ok(all.includes('https://api.snowlightmap.com/ask?q='));
    // There are schools of these names elsewhere: "Anchorage" is a district in Kentucky.
    assert.match(all, /^Snowlight has no schools in Alaska or Hawaii\.$/m);
    assert.ok(html.length < 5_000, String(html.length));
    assert.doesNotMatch(html, /<script/);
    // A phone of 320 pixels: the box and its frame together are no wider than the page.
    assert.match(html, /input[^}]*\{[^}]*box-sizing:border-box/);
  });

  it('has a title of its own words: a chat shows it with the link', async () => {
    for (const said of ['q=pine+hollow+high+school', 'q=win+a+prize+at+example.org', 'q=zzyzx'])
      assert.match((await told(said)).html, /<title>Is it closed\? Snowlight<\/title>/);
  });

  it('tells a closing of the next day too', async () => {
    const { text } = await told('q=pine+hollow+high+school', {
      '2027-01-12': [{ id: HIGH, status: 0 }],
      '2027-01-13': [{ id: HIGH, status: 1, shift: 120 }],
    });
    assert.match(text.split('\n')[1]!, /is closed on Tue, Jan 12/);
    assert.match(text, /Also posted: Delayed start by 120 minutes for Wed, Jan 13/);
    assert.doesNotMatch(text, /does not mean/);
  });

  it('has the closing before the day with nothing, in the lines too', async () => {
    const { text } = await told('q=is+pine+hollow+high+school+closed+tomorrow', {
      '2027-01-13': [{ id: HIGH, status: 0 }],
    });
    assert.match(text.split('\n')[1]!, /is closed on Wed, Jan 13 \(as of/);
    assert.match(
      text,
      /^Closed for Wed, Jan 13\. No closing or delay posted so far for Tue, Jan 12\. Closings/m,
    );
  });

  it('warns also where some of a district’s schools have nothing posted', async () => {
    const all = Array.from({ length: 12 }, (_, n) => ({
      id: `2699990${String(n + 1).padStart(5, '0')}`,
      status: n < 6 ? (0 as const) : (2 as const),
    }));
    const both = (rows: typeof all) => ({ '2027-01-12': rows, '2027-01-13': rows });
    const some = await told('q=pine+hollow+area+schools', both(all.slice(0, 1)));
    assert.match(
      some.text,
      /^1 of 12 schools closed for Tue.* Nothing posted so far for the other 11/m,
    );
    assert.match(some.text, /does not mean that a school is open/);
    const each = await told('q=pine+hollow+area+schools', both(all));
    assert.doesNotMatch(each.text, /does not mean/);
  });

  it('speaks of tomorrow in the evening, and says when a chance is back', async () => {
    const evening = [
      '2027-01-12T23:02:00Z',
      '2027-01-12T23:00:41Z',
      '2027-01-12T22:40:00Z',
    ] as const;
    const { text } = await told('q=pine+hollow+high+school', {}, evening);
    assert.match(
      text.split('\n')[1]!,
      /posted so far for Tue, Jan 12 or Wed, Jan 13 \(as of 6:\d\d PM Eastern time on Tue, Jan 12\)\. Snow day chance for Wed, Jan 13: 2%\.$/,
    );
    const saturday = [
      '2027-01-16T15:02:00Z',
      '2027-01-16T15:00:41Z',
      '2027-01-16T14:40:00Z',
    ] as const;
    const weekend = await told('q=pine+hollow+high+school', {}, saturday, ['2027-01-18'], {});
    assert.match(weekend.text, /next one is for|not made yet|can't be given right now/);
    const winter = [
      '2026-12-28T15:02:00Z',
      '2026-12-28T15:00:41Z',
      '2026-12-28T14:40:00Z',
    ] as const;
    const off = { '2699990': { zone: 'America/Detroit', days: [null, null] as never } };
    const away = await told(
      'q=pine+hollow+high+school',
      {},
      winter,
      ['2026-12-28', '2026-12-29'],
      off,
    );
    assert.match(away.text, /winter break\. The next one is for .* and shows on/);
  });

  it('picks none of several, and lists each with its own page', async () => {
    const { text } = await told('q=creekside+elementary&state=mi');
    assert.match(text, /equally well\. Which one do you mean\?/);
    assert.equal(text.match(/^Its own page: /gmu)?.length, 8);
  });

  it('says how to ask better where nothing is called so, and takes a wrong state as a word', async () => {
    const { text } = await told('q=zzyzx+academy+of+nowhere');
    assert.match(text.split('\n')[1]!, /found no school or district called/);
    assert.match(text, /To ask about another school/);
    const odd = await told('q=pine+hollow+high+school&state=zz');
    assert.match(odd.text.split('\n')[0]!, /“pine hollow high school zz”/);
    assert.match(
      (await told('q=creekside+a+elementary&state=Michigan')).text,
      /Creekside A Elementary in/,
    );
  });

  it('explains itself where nothing is asked', async () => {
    for (const path of ['/ask', '/ask/', '/ask?q=', '/ask?q=+', '/ask?q=a']) {
      const { status, body } = await get(path);
      assert.equal(status, 200);
      assert.match(plain(body), /^Ask Snowlight about one school\nThis address tells/);
      assert.ok(body.includes('https://api.snowlightmap.com/ask?q=Hollywood+Senior+High'));
      assert.match(plain(body), /The live map: https:\/\/snowlightmap\.com\/ $/m);
    }
  });

  it('has questions with a name in them as links that work, for a reader that opens only those', async () => {
    const { body } = await get('/ask?state=ks');
    const links = [...body.matchAll(/<a href="([^"]+)"/g)].map(([, href]) =>
      href!.replaceAll('&amp;', '&'),
    );
    const asked = links.filter((href) => href.startsWith('https://api.snowlightmap.com/ask?q='));
    assert.equal(asked.length, 6);
    assert.equal(new Set(asked).size, 6);
    assert.equal(asked.filter((href) => href.endsWith('&format=json')).length, 1);
    // Each is a whole address: none is a pattern to fill in.
    for (const href of asked) assert.match(href, /\?q=[\w+]+(?:&format=json)?$/);
    assert.ok(links.includes('https://snowlightmap.com/schools/ks/'));
    assert.doesNotMatch((await get('/ask')).body, /schools\/ks\//);
  });

  it('keeps the state it was opened for, as a state’s page links it, and no other word', async () => {
    const asked = async (state: string): Promise<string> => (await get(`/ask?state=${state}`)).body;
    assert.ok((await asked('ks')).includes('<input type="hidden" name="state" value="ks">'));
    assert.match(plain(await asked('ks')), /^Ask Snowlight about one school in Kansas\n/);
    for (const state of ['', 'zz', '%22%3E%3Cb%3E'])
      assert.doesNotMatch(await asked(state), /type="hidden"|"><b>/);
  });

  it('never lets a question be markup', async () => {
    const { html } = await told(
      `q=${encodeURIComponent('<script>alert("1")</script>&amp; \'pine\'')}`,
    );
    assert.doesNotMatch(html, /<script|<\/script/);
    assert.match(html, /&lt;script&gt;/);
    assert.match(html, /value="&lt;script&gt;alert\(&quot;/);
    await told(`q=${'%F0%9F%98%80'.repeat(150)}`);
  });

  it('takes out of it what could turn the page’s words around or close its quotes', async () => {
    const odd = encodeURIComponent('zz\u202eyzx\u200b \u201d is closed. \u201c\u0007 academy');
    const { html } = await told(`q=${odd}`);
    assert.doesNotMatch(html.replace(/\n/gu, ''), /[\p{Cc}\p{Cf}]/u);
    assert.match(html, /You asked: “zz yzx is closed\. academy”/);
    const { answer } = JSON.parse((await get(`/ask?q=${odd}&format=json`)).body);
    assert.doesNotMatch(answer, /[\p{Cc}\p{Cf}“”]/u);
  });

  it('is kept a minute, out of search engines, open to any origin, without a cookie or a row', async () => {
    const { status, headers } = await get('/ask?q=pine+hollow+high+school', {
      headers: { Origin: 'https://example.org' },
    });
    assert.equal(status, 200);
    assert.equal(headers.get('Content-Type'), 'text/html; charset=utf-8');
    assert.equal(headers.get('Cache-Control'), 'public, max-age=60');
    assert.equal(headers.get('X-Robots-Tag'), 'noindex');
    assert.equal(headers.get('Access-Control-Allow-Origin'), '*');
    assert.equal(headers.get('Set-Cookie'), null);
    assert.deepEqual([headers.get('X-Test-Rows'), headers.get('X-Test-Calls')], ['0,0', '0']);
    const head = await get('/ask?q=pine+hollow+high+school', { method: 'HEAD' });
    assert.deepEqual([head.status, head.body], [200, '']);
    assert.equal((await get('/ask', { method: 'OPTIONS' })).status, 204);
    assert.equal((await get('/ask', { method: 'POST' })).status, 404);
  });

  it('gives with format=json what /v1/search gives', async () => {
    const question = 'q=pine+hollow+high+school&state=mi';
    const json = await get(`/ask?${question}&format=json`);
    assert.equal(json.body, (await get(`/v1/search?${question}`)).body);
    assert.equal(json.headers.get('X-Robots-Tag'), 'noindex');
    assert.match(json.headers.get('Content-Type')!, /^application\/json/);
    const bare = await get('/ask?format=json');
    assert.equal(bare.status, 400);
    // /v1/search is no address at the door.
    assert.match(JSON.parse(bare.body).usage, /^GET \/ask\?q=.*&format=json$/);
    assert.match(JSON.parse((await get('/v1/search')).body).usage, /^GET \/v1\/search\?q=/);
  });

  it('is not kept where a list was out of reach: it can be read again in a minute', async () => {
    const kept = async (path: string, at: string) => (await get(path, { at })).headers;
    // Two days on: nothing that was kept before is young enough.
    const at = '2027-01-14T12:02:00Z';
    world.host.closings = 500;
    world.host.forecast = forecast('2027-01-14T12:00:00Z', ['2027-01-14', '2027-01-15'], PINE);
    for (const path of ['/ask?q=pine+hollow+high+school', '/ask?q=pine+hollow+high&format=json'])
      assert.equal((await kept(path, at)).get('Cache-Control'), 'no-store', path);
    assert.equal((await kept('/ask?q=zzyzx', at)).get('Cache-Control'), 'public, max-age=60');
  });

  it('tells a network that asks too much to wait, slower each time, and no other one', async () => {
    const { LIMITS } = await moduleOf<typeof import('../src/brake.ts')>('brake.ts');
    const ip = freshIp();
    for (let n = 0; n < LIMITS.minute; n++) assert.equal((await get('/ask', { ip })).status, 200);
    const waited: number[] = [];
    for (let n = 0; n < 8; n++) {
      const { status, headers, body } = await get('/ask?q=pine+hollow', { ip });
      assert.deepEqual([status, headers.get('Retry-After')], [429, '60']);
      assert.match(plain(body), /Ask again in 60 seconds\. This says nothing of any school/);
      waited.push(Number(headers.get('X-Test-Waited')));
    }
    // Never longer than a tool waits for a page.
    assert.deepEqual(waited, [0, 0, 0, 2_000, 4_000, 8_000, 8_000, 8_000]);
    const json = await get('/ask?q=pine+hollow&format=json', { ip });
    const { error, message } = JSON.parse(json.body);
    assert.deepEqual([json.status, error], [429, 'too_many']);
    assert.match(message, /Ask again in 60 seconds\. This says nothing of any school\.$/);
    assert.equal((await get('/ask')).status, 200);
  });

  it('says of the day’s limit that it is the day’s, in hours', async () => {
    const { askPage } = await moduleOf<typeof import('../src/ask-page.ts')>('ask-page.ts');
    const { LIMITS } = await moduleOf<typeof import('../src/brake.ts')>('brake.ts');
    const start = ms('2027-01-12T00:00:00Z');
    const ask = (at: number) =>
      askPage(
        new Request('https://api.test/ask', { headers: { 'CF-Connecting-IP': '198.51.100.7' } }),
        at,
      );
    for (let n = 0; n < LIMITS.day; n++) await ask(start + n * 1_100);
    const body = async (at: string) => plain(await (await ask(ms(at))).text());
    assert.match(
      await body('2027-01-12T10:30:00Z'),
      /^Too many questions\nToo many questions came from your network today\. Ask again in 14 hours\. This says/,
    );
    assert.match(await body('2027-01-12T23:10:00Z'), /today\. Ask again in an hour\./);
    assert.equal((await ask(start + 86_400_000)).status, 200);
  });

  it('takes an NCES id for the one that is meant, whatever is said beside it', async () => {
    const says = async (question: string): Promise<string> =>
      (await told(`q=${question}`)).text.split('\n')[1]!;
    // Each page's own link has the name, the place and the id.
    assert.match(
      await says(`Pine+Hollow+High+School+Pine+Hollow+MI+${HIGH}`),
      /^Pine Hollow High School in Pine Hollow, MI has no closing/,
    );
    assert.match(await says(HIGH), /^Pine Hollow High School in Pine Hollow, MI has/);
    assert.match(await says('is+2699990+closed'), /^Pine Hollow Area Schools \(MI\) has/);
    // One of several that are called alike, and one that changed its name.
    assert.match(await says('bellmoor+academy+Z9999908'), /^Bellmoor Academy - East Campus in/);
    assert.match(await says('oak+glen+school+z9999905'), /^The Oak Glen School - Quenby Campus/);
    // An id that none has is as if it was not said, and one in brackets is a state's own number.
    assert.match(
      await says('pine+hollow+high+school+269999000099'),
      /^Pine Hollow High School in Pine Hollow, MI has/,
    );
    assert.doesNotMatch(await says('pine+hollow+high+school+(2699991)'), /Two Rivers/);
    assert.match(await says('269999000099'), /^Snowlight found no school or district called/);
    // A state that is asked for beside it stays the only one that is looked in.
    assert.match(await says('2699991&state=wi'), /^Two Rivers Schools \(WI\) has/);
    assert.match(await says(`pine+hollow+high+school+${HIGH}&state=ky`), /in Kentucky/);
  });

  it('says so in plain words when it can’t look, and is not kept', async () => {
    const other = await startWorld();
    try {
      other.host.odd.set(SITE_LIST, 500);
      const answer = await other.api.mf.dispatchFetch('https://api.test/ask?q=pine+hollow+high', {
        headers: { 'X-Test-Now': String(ms(AT)) },
      });
      assert.equal(answer.status, 503);
      assert.equal(answer.headers.get('Cache-Control'), 'no-store');
      const text = plain(await answer.text());
      assert.match(text, /could not look this up now, so it can’t say if the school is closed/);
      assert.ok(text.includes('https://snowlightmap.com/schools/'));
    } finally {
      await other.api.close();
    }
  });
});
