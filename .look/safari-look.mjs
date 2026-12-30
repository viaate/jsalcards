// Where a school's page ends in the Safari and Firefox engines: its address, its canonical, its words.
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const require = createRequire(`${process.cwd()}/web/package.json`);
const { webkit, firefox, devices } = require('@playwright/test');
const site = 'http://localhost:4555'; const out = 'look'; mkdirSync(out, { recursive: true });
const pages = ['/schools/al/lynn-high-school-010358001359/', '/districts/ar/armorel-school-district-0502550/'];
const { defaultBrowserType: _a, ...iphone } = devices['iPhone 15'];
const { defaultBrowserType: _b, ...small } = devices['iPhone SE'];
const kinds = [['iphone', webkit, iphone], ['small', webkit, small], ['mac', webkit, { viewport: { width: 1280, height: 800 } }], ['firefox', firefox, { viewport: { width: 1280, height: 800 } }]];
for (const [name, engine, opts] of kinds) {
  let b; try { b = await engine.launch(); } catch (e) { console.log(name, 'NO BROWSER', String(e).slice(0, 200)); continue; }
  const c = await b.newContext(opts); const p = await c.newPage(); const errs = [];
  p.on('pageerror', (e) => errs.push(e.message.slice(0, 140)));
  p.on('console', (m) => { if (m.type() === 'error') errs.push(`console: ${m.text().slice(0, 140)}`); });
  const say = async (label, want) => {
    const s = await p.evaluate(() => ({ url: location.pathname + location.search, can: [...document.querySelectorAll('link[rel=canonical]')].map((l) => l.href), map: document.querySelectorAll('canvas').length, gl: !!document.createElement('canvas').getContext('webgl2'), text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 260), title: document.title }));
    console.log(s.url === want ? 'ok ' : 'NOT', name.padEnd(8), label.padEnd(16), s.url, '| canonical', s.can.join(' '), '| canvases', s.map, '| webgl2', s.gl, '| errors', errs.splice(0).join(' ; ') || 'none', '\n      ', s.title, '|', s.text);
  };
  try {
    for (const [i, path] of pages.entries()) {
      await p.goto(site + path, { timeout: 60000 });
      for (const t of [150, 700, 2000]) { await p.waitForTimeout(t); await p.screenshot({ path: `${out}/${name}-${i}-first-${t}.png` }); }
      await p.waitForTimeout(12000); await p.screenshot({ path: `${out}/${name}-${i}-done.png` }); await say(`page ${i}`, path);
    }
    await p.goBack(); await p.waitForTimeout(8000); await say('back', pages[0]);
    await p.goForward(); await p.waitForTimeout(8000); await say('forward', pages[1]);
    await p.reload(); await p.waitForTimeout(9000); await p.screenshot({ path: `${out}/${name}-reload.png` }); await say('second visit', pages[1]);
    await p.goto(`${site}/?school=010358001359`); await p.waitForTimeout(12000); await say('old link', pages[0]); await p.screenshot({ path: `${out}/${name}-oldlink.png` });
  } catch (e) { console.log('NOT', name, String(e).slice(0, 300)); }
  await b.close();
}
