// Verify dist_minitool inside the redapp dev simulator.
// Usage: redapp dev --dir ./dist_minitool --no-open --agent  (get URL), then
//        node tests/minitool_sim.test.js http://127.0.0.1:<port>/
const { chromium } = require('playwright-core');
const fs = require('fs');
const D = require('path').resolve(__dirname, '..');
const O = D + '/test_shots/minitool/';
const exe = process.env.CHROME_PATH || require('os').homedir() + '/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
const URL = process.argv[2];
if (!URL) { console.error('need simulator URL'); process.exit(2); }
fs.mkdirSync(O, { recursive: true });
const log = (...a) => console.log(new Date().toISOString(), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ executablePath: fs.existsSync(exe) ? exe : undefined, headless: true, args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const p = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  let app = null; const appReqs = [], appErrors = [];
  p.on('request', (r) => { if (app && r.frame() === app) appReqs.push(r.url()); else if (/\/app\//.test(r.frame().url())) appReqs.push(r.url()); });
  p.on('console', (m) => { if (m.type() === 'error' && /\/app\//.test(m.location().url || '')) appErrors.push(m.text()); });
  p.on('pageerror', (e) => appErrors.push('pageerror: ' + e.message));
  await p.goto(URL);
  for (let i = 0; i < 60 && !app; i++) {
    for (const f of p.frames()) if (await f.evaluate(() => !!window.__tree).catch(() => false)) app = f;
    if (!app) await sleep(500);
  }
  if (!app) throw new Error('app frame with window.__tree not found');
  log('app frame', app.url());
  await app.evaluate(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI)); });
  await app.waitForFunction(() => window.__nowShow() > 0.5, null, { timeout: 30000 });
  await sleep(6000);
  const el = await app.frameElement();
  await p.screenshot({ path: O + 'sim_workbench.png' });
  await el.screenshot({ path: O + 'sim_tree.png' });
  const info = await app.evaluate(() => ({ canvas: !!document.querySelector('#stage canvas'), loading: !!document.getElementById('loading'), frogs: window.FROGS, mode: window.__tree.mode(), w: innerWidth, h: innerHeight }));
  log('state', JSON.stringify(info));
  await app.evaluate(() => window.__tree.spellText('圣诞快乐')); await sleep(3500);
  await el.screenshot({ path: O + 'sim_spell.png' });
  const mode = await app.evaluate(() => window.__tree.mode());
  log('after spell mode', mode);
  // real UI: open spell panel and type
  await app.click('#spellBtn'); await sleep(400); await app.fill('#spellInput', '复合吗'); await app.click('#spellGo'); await sleep(3500);
  await el.screenshot({ path: O + 'sim_spell_ui.png' });
  const csp = await app.evaluate(() => window.__csp);
  const appOrigin = new globalThis.URL(app.url()).origin;
  const ext = appReqs.filter((u) => !/^(data|blob):/.test(u) && !u.startsWith(appOrigin + '/'));
  log('app requests', appReqs.length, 'external', JSON.stringify(ext));
  log('app errors', JSON.stringify(appErrors), 'csp', JSON.stringify(csp));
  await browser.close();
  const ok = info.canvas && !info.loading && mode !== 'tree' && !appErrors.length && !csp.length && !ext.length;
  log(ok ? 'PASS' : 'FAIL'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
