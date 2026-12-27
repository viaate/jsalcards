// Goes to a list, opens a row, scrolls, follows a link and comes back: is the place the same?
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const page_ = readFileSync('page.html', 'utf8');
const list = readFileSync('list.html', 'utf8');
const css = readFileSync('page.css', 'utf8');
let extra = '';
const server = createServer((q, a) => {
  const isCss = q.url.endsWith('.css');
  a.setHeader('Cache-Control', 'no-cache');
  a.setHeader('Content-Type', isCss ? 'text/css' : 'text/html');
  a.end(isCss ? css : q.url === '/schools/ks/' ? page_.replace('</head>', `<style>${extra}</style></head>`) : list);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const site = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();
console.log('browser', browser.version());

const NONE = 'html{overflow-anchor:none}';
const WHOLE = 'h1{line-height:34px!important}.rows small{line-height:18px!important}.answer small,.rows b:not(:only-child),summary b:not(:only-child){line-height:22px!important}';
async function once(style, to) {
  extra = style;
  const context = await browser.newContext({ viewport: { width: 393, height: 500 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.goto(`${site}/schools/ks/`);
  const fold = page.locator('details', { hasText: 'All districts' });
  await fold.locator('summary').click();
  const other = page.getByRole('link', { name: 'Schools by state' });
  if (to === null) await other.scrollIntoViewIfNeeded();
  else await page.evaluate((y) => scrollTo(0, y), to);
  await page.waitForTimeout(80);
  const at = () => page.evaluate(() => [scrollY, document.documentElement.getBoundingClientRect().height, visualViewport.pageTop]);
  const tops = await page.evaluate(() =>
    [...document.querySelectorAll('nav,h1,p,section,h2,ul,li,details,summary,footer,small,b,span')]
      .filter((e) => e.checkVisibility()).map((e) => `${e.tagName}${e.className ? '.' + e.className : ''}=${+(e.getBoundingClientRect().top + scrollY).toFixed(4)}`).join(' '));
  const left = await at();
  if (to === null) await other.click();
  else await page.evaluate(() => { location.href = '/schools/'; });
  await page.waitForURL('**/schools/');
  await page.goBack();
  await page.waitForURL('**/schools/ks/');
  await page.waitForTimeout(150);
  const back = await at();
  await context.close();
  return { left, back, tops };
}
for (const [name, style] of [['as it is', ''], ['no anchor', NONE], ['whole lines', WHOLE]]) {
  const r = [];
  let tops = '';
  for (let i = 0; i < 4; i++) { const o = await once(style, null); tops = o.tops; r.push(`${o.left} -> ${o.back}`); }
  console.log(`== ${name}\n${r.join('\n')}\n${tops}`);
}
for (const [name, style] of [['as it is', ''], ['no anchor', NONE], ['whole lines', WHOLE]])
  for (const to of [null, 60, 120, 171]) {
    const off = [];
    for (let k = 0; k < 16; k++) {
      const o = await once(`${style}h1{margin-top:${k / 16}px!important}`, to);
      off.push(o.back[0] - o.left[0]);
    }
    console.log(`sweep ${name}, to ${to ?? 'end'}: ${off.join(' ')}`);
  }
for (const to of [null, 20, 40, 60, 80, 100, 120, 140, 160, 180, 200]) {
  const o = [];
  for (const style of ['', NONE, WHOLE]) { const x = await once(style, to); o.push(`${x.left[0]}->${x.back[0]}`); }
  console.log(`places, to ${to ?? 'end'}: as it is ${o[0]}, no anchor ${o[1]}, whole lines ${o[2]}`);
}
await browser.close();
server.close();
