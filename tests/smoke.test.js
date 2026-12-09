const { chromium } = require('playwright-core');
const fs = require('fs');
const D = require('path').resolve(__dirname, '..');
const URL = 'file://' + D + '/index.html';
const O = D + '/test_shots/';
const exe = process.env.CHROME_PATH || require('os').homedir() + '/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
fs.mkdirSync(O, { recursive: true });
const log = (...a) => console.log(new Date().toISOString(), ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ executablePath: fs.existsSync(exe) ? exe : undefined, headless: true, args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errors = [], ext = [];
  async function mk(w, h, mobile) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: mobile ? 2 : 1, hasTouch: !!mobile, isMobile: !!mobile });
    const p = await ctx.newPage();
    p.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    p.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
    p.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url())) ext.push(r.url()); });
    await p.goto(URL); await p.waitForFunction(() => window.__tree && window.__nowShow() > 0.5);
    await p.evaluate(() => window.__tree.controls.autoRotate = false);
    return p;
  }
  const only = process.argv[2] || 'all';
  if (only === 'all' || only === 'desk') {
    const p = await mk(1280, 800);
    await p.evaluate(() => window.__tree.spellText('我爱你')); await sleep(3200);
    await p.screenshot({ path: O + 'spell_desktop.png' }); log('spell desk', await p.evaluate(() => window.__tree.mode()));
    await p.evaluate(() => { const cx = innerWidth / 2, cy = innerHeight * 0.45, r = 220, a = []; for (let i = 0; i <= 80; i++) a.push([cx + Math.cos(i / 80 * 6.283) * r, cy + Math.sin(i / 80 * 6.283) * r]); window.__tree.drawPath(a); }); await sleep(3200);
    await p.screenshot({ path: O + 'draw_circle.png' });
    await p.evaluate(() => { const a = []; for (let i = 0; i <= 6; i++) a.push([300 + i * 110, i % 2 ? 250 : 480]); window.__tree.drawPath(a); }); await sleep(3200);
    await p.screenshot({ path: O + 'draw_zigzag.png' });
    // hop: pick a frog on the path, real click on it
    const [fx, fy] = await p.evaluate(() => window.__tree.frogScreen(70));
    await p.mouse.click(fx, fy); await sleep(260);
    await p.screenshot({ path: O + 'hop.png' }); log('hop at', fx, fy);
    // hover push: real mouse move onto the path center region
    await p.evaluate(() => window.__tree.setMode('tree')); await sleep(3000);
    await p.screenshot({ path: O + 'push_before.png' });
    await p.mouse.move(640, 420); await sleep(120); await p.mouse.move(645, 425); await sleep(700);
    await p.screenshot({ path: O + 'push_hover.png' });
    // UI: open spell panel and draw mode
    await p.click('#spellBtn'); await sleep(400); await p.fill('#spellInput', '复合吗'); await p.screenshot({ path: O + 'ui_spell_panel.png' });
    await p.click('#spellGo'); await sleep(3200); await p.screenshot({ path: O + 'ui_spell_done.png' });
    await p.click('#drawBtn'); await sleep(300);
    await p.mouse.move(400, 300); await p.mouse.down(); for (let i = 0; i <= 30; i++) await p.mouse.move(400 + i * 16, 300 + Math.sin(i / 5) * 120); await p.screenshot({ path: O + 'ui_drawing.png' }); await p.mouse.up();
    await sleep(3000); await p.screenshot({ path: O + 'ui_draw_done.png' });
    log('draw ui mode', await p.evaluate(() => window.__tree.mode()), 'controls', await p.evaluate(() => window.__tree.controls.enabled));
    // star fireworks still works
    await p.evaluate(() => window.__tree.setMode('tree')); await sleep(2500);
    const st = await p.evaluate(() => { const v = window.__tree.starRoot.getWorldPosition(new window.__tree.camera.position.constructor()).project(window.__tree.camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; });
    await p.mouse.click(st[0], st[1]); await sleep(400); await p.screenshot({ path: O + 'star_click.png' });
  }
  if (only === 'all' || only === 'mob') {
    const p = await mk(390, 844, true);
    await p.evaluate(() => window.__tree.spellText('我爱你')); await sleep(3200);
    await p.screenshot({ path: O + 'spell_mobile.png' });
    await p.click('#spellBtn'); await sleep(400); await p.screenshot({ path: O + 'mobile_panel.png' });
  }
  log('errors', JSON.stringify(errors), 'ext', ext.length);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
