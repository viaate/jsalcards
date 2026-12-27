// Goes to a list, opens a row, scrolls, follows a link and comes back: is the place the same?
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

let page_ = readFileSync('page.html', 'utf8');
const over = readFileSync('over.html', 'utf8');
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
let late = false;
server.removeAllListeners('request');
server.on('request', (q, a) => {
  const isCss = q.url.endsWith('.css');
  let html = page_.replace('</head>', `<style>${extra}</style></head>`);
  if (late) html = html.replace('<script>{', '<script>setTimeout(()=>{').replace('}</script></body>', '},200)</script></body>');
  a.setHeader('Cache-Control', 'no-cache');
  a.setHeader('Content-Type', isCss ? 'text/css' : 'text/html');
  a.end(isCss ? css : q.url === '/schools/ks/' ? html : list);
});
async function day(style) {
  extra = style;
  const context = await browser.newContext({ viewport: { width: 393, height: 500 }, serviceWorkers: 'block' });
  const page = await context.newPage();
  await page.goto(`${site}/schools/ks/`);
  await page.waitForTimeout(late ? 300 : 0);
  await page.locator('details', { hasText: 'All districts' }).locator('summary').click();
  const rest = await page.locator('details', { hasText: 'All districts' }).evaluate((one) => document.body.getBoundingClientRect().bottom - one.getBoundingClientRect().top);
  await page.setViewportSize({ width: 393, height: Math.floor(rest) });
  await page.locator('details', { hasText: 'All districts' }).evaluate((one) => one.scrollIntoView());
  const at = () => page.evaluate(() => [scrollY, document.documentElement.getBoundingClientRect().height]);
  const left = await at();
  await page.getByRole('link', { name: 'Schools by state' }).evaluate((a) => a.click());
  await page.waitForURL('**/schools/');
  await page.goBack();
  await page.waitForURL('**/schools/ks/');
  await page.waitForTimeout(500);
  const back = await at();
  const open = await page.evaluate(() => document.querySelector('details').open);
  await context.close();
  return `${left} -> ${back} ${open ? 'open' : 'folded'}`;
}
console.log(`== day\n${await day('')}\n${await day('')}\n${await day('')}`);
const all = [];
for (let k = 0; k < 32; k++) { const [l, b] = (await day(`h1{margin-top:${k / 16}px!important}`)).split(' -> '); all.push(b.split(',')[0] - l.split(',')[0]); }
console.log(`sweep day: ${all.join(' ')}`);
late = true;
console.log(`== late script\n${await day('')}\n${await day('')}`);
page_ = over; late = false;
console.log('== after 3 PM');
console.log(`== day\n${await day('')}\n${await day('')}\n${await day('')}`);
const all2 = [];
for (let k = 0; k < 32; k++) { const [l, b] = (await day(`h1{margin-top:${k / 16}px!important}`)).split(' -> '); all2.push(b.split(',')[0] - l.split(',')[0]); }
console.log(`sweep day: ${all2.join(' ')}`);
late = true;
console.log(`== late script\n${await day('')}\n${await day('')}`);
await browser.close();
server.close();
