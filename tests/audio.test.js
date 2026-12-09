// Sound: silent until the first tap, then Jingle Bells loops; frog tap rings a bell; music button toggles.
const { chromium } = require('playwright-core');
const fs = require('fs');
const D = require('path').resolve(__dirname, '..');
const URL = process.env.TREE_URL || 'file://' + D + '/index.html';
const exe = process.env.CHROME_PATH || require('os').homedir() + '/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
const log = (...a) => console.log(new Date().toISOString(), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, info) => { log(ok ? 'PASS' : 'FAIL', name, info === undefined ? '' : JSON.stringify(info)); if (!ok) fails++; };
(async () => {
  const browser = await chromium.launch({ executablePath: fs.existsSync(exe) ? exe : undefined, headless: true, args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const errors = [];
  p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  await p.goto(URL); await p.waitForFunction(() => window.__tree && window.__nowShow() > 0.5);
  await p.evaluate(() => { window.__tree.controls.autoRotate = false; window.__tree.show().nextShape = 1e12; });
  const st = () => p.evaluate(() => window.__tree.audio());

  let s = await st();
  check('silent before any tap', s.ctx === 'none' && !s.playing, s);

  await p.mouse.click(60, 60);
  await sleep(2500);
  s = await st();
  check('first tap starts the song', s.ctx === 'running' && s.playing && s.notes >= 3, s);

  const n0 = s.notes;
  await sleep(1500);
  s = await st();
  check('song keeps scheduling notes', s.notes > n0, { before: n0, after: s.notes });

  await p.evaluate(() => window.__tree.setMode('tree'));
  await sleep(2500);
  const pos = await p.evaluate(() => {
    const t = window.__tree;
    for (let i = 0; i < t.frogs.length; i++) {
      const [x, y] = t.frogScreen(i);
      if (x < 100 || x > innerWidth - 100 || y < 100 || y > innerHeight - 180) continue;
      const pk = t.pickAt(x, y);
      if (pk && pk.frog === i) return [x, y];
    }
    return null;
  });
  check('found a tappable frog', !!pos, pos);
  if (pos) {
    await p.click('#musicBtn'); // stop music so the bell is the only new note
    await sleep(400);
    const a = (await st()).notes;
    await p.mouse.click(pos[0], pos[1]);
    await sleep(200);
    const b = (await st()).notes;
    check('frog tap rings a bell', b - a >= 1, { before: a, after: b });
  }

  s = await st();
  check('music button turns song off', !s.playing && !(await p.$eval('#musicBtn', (e) => e.classList.contains('on'))), s);
  await p.click('#musicBtn');
  await sleep(600);
  s = await st();
  check('music button turns song back on', s.playing && (await p.$eval('#musicBtn', (e) => e.classList.contains('on'))), s);

  check('no console errors', errors.length === 0, errors);
  await browser.close();
  log(fails ? `FAILED ${fails}` : 'ALL PASS');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
