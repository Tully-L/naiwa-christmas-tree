// Independent QA v5: interactions with real input. Usage: node interact.test.js [part,...]
const { chromium } = require('playwright-core');
const fs = require('fs');
const D = require('path').resolve(__dirname, '..');
const URL = 'file://' + D + '/index.html';
const O = D + '/test_shots/';
const exe = process.env.CHROME_PATH || require('os').homedir() + '/Library/Caches/ms-playwright/chromium-1248/chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
fs.mkdirSync(O, { recursive: true });
const log = (...a) => console.log(new Date().toISOString(), ...a);
const PARTS = (process.argv[2] || 'spell,draw,hover,hop,auto,hold,mobile').split(',');
const results = [];
const check = (name, ok, detail) => { results.push({ name, ok, detail }); log(ok ? 'PASS' : 'FAIL', name, detail || ''); };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

(async () => {
  const browser = await chromium.launch({ executablePath: fs.existsSync(exe) ? exe : undefined, headless: true, args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const allErr = [], allExt = [];
  // analysis page: compare screenshots region brightness / diff
  const actx = await browser.newContext(); const ap = await actx.newPage();
  async function stats(bufA, bufB, clip) {
    return ap.evaluate(async ({ a, b, clip }) => {
      const load = (s) => new Promise(r => { const im = new Image(); im.onload = () => r(im); im.src = 'data:image/png;base64,' + s; });
      const get = async (s) => { const im = await load(s); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0); return g.getImageData(clip.x, clip.y, clip.w, clip.h).data; };
      const A = await get(a), B = b ? await get(b) : null; let sa = 0, sb = 0, d = 0, n = A.length / 4;
      for (let i = 0; i < A.length; i += 4) { const la = (A[i] + A[i + 1] + A[i + 2]) / 3; sa += la; if (B) { const lb = (B[i] + B[i + 1] + B[i + 2]) / 3; sb += lb; d += Math.abs(la - lb); } }
      return { meanA: +(sa / n).toFixed(2), meanB: B ? +(sb / n).toFixed(2) : null, meanAbsDiff: B ? +(d / n).toFixed(2) : null };
    }, { a: bufA.toString('base64'), b: bufB ? bufB.toString('base64') : null, clip });
  }
  async function mk(opts = {}) {
    const errors = [], ext = [];
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...opts });
    const p = await ctx.newPage();
    p.on('console', (m) => { if (m.type() === 'error') { errors.push(m.text()); allErr.push(m.text()); } });
    p.on('pageerror', (e) => { errors.push('pageerror: ' + e.message); allErr.push(e.message); });
    p.on('request', (r) => { const u = r.url(); if (!/^(file|data|blob):/.test(u)) { ext.push(u); allExt.push(u); } });
    await p.goto(URL); await p.waitForFunction(() => window.__nowShow && window.__nowShow() >= 0 && window.__tree, null, { timeout: 15000 });
    return { p, ctx, errors, ext };
  }
  const mode = (p) => p.evaluate(() => window.__tree.mode());
  const fs_ = (p, i) => p.evaluate((i) => window.__tree.frogScreen(i), i);
  const hold = (p) => p.locator('[data-mode="tree"]').click(); // real click, holds tree 12 s
  async function spell(p, txt, tag, touch) {
    if (touch) await p.locator('#spellBtn').tap(); else await p.locator('#spellBtn').click();
    await p.waitForSelector('#spellPanel.show', { timeout: 3000 });
    const inp = p.locator('#spellInput'); await sleep(100);
    const focused = await p.evaluate(() => document.activeElement && document.activeElement.id);
    await inp.fill(''); await p.keyboard.type(txt, { delay: 30 });
    const typed = await inp.inputValue();
    const m0 = await mode(p);
    if (tag.endsWith('_btn')) { if (touch) await p.locator('#spellGo').tap(); else await p.locator('#spellGo').click(); } else await p.keyboard.press('Enter');
    await sleep(150); const m1 = await mode(p);
    const panelHidden = await p.evaluate(() => !document.getElementById('spellPanel').classList.contains('show'));
    const label = await p.evaluate(() => document.getElementById('modeLabel').textContent);
    await sleep(3200); const f = O + `spell_${tag}.png`; await p.screenshot({ path: f });
    return { txt, typed, focused, m0, m1, panelHidden, label, shot: f };
  }

  try {
    // ===== 1 spell desktop =====
    if (PARTS.includes('spell')) {
      const A = await mk(); await hold(A.p); await sleep(500);
      for (const [t, tag] of [['我爱你', 'desk_我爱你_btn'], ['LOVE', 'desk_LOVE_enter'], ['圣诞快乐永远爱你', 'desk_8cjk_enter'], ['MERRYXMAS', 'desk_9latin_btn']]) {
        const r = await spell(A.p, t, tag); log('spell', JSON.stringify(r));
        check(`spell desktop "${t}" -> custom mode, panel closed`, /^cust/.test(r.m1) && r.panelHidden, JSON.stringify(r));
      }
      await A.ctx.close();
    }
    // ===== 2 draw desktop =====
    if (PARTS.includes('draw')) {
      const A = await mk(); await hold(A.p); await sleep(400); const p = A.p;
      await p.locator('#drawBtn').click(); await sleep(300);
      const uiOn = await p.evaluate(() => ({ ui: document.getElementById('drawUi').classList.contains('show'), cv: document.getElementById('drawCv').classList.contains('show'), btn: document.getElementById('drawBtn').classList.contains('on'), hint: document.getElementById('drawUi').innerText }));
      const pts = []; for (let k = 0; k <= 80; k++) { const t = k / 80 * Math.PI * 2; pts.push([640 + 13 * 16 * Math.sin(t) ** 3, 360 - 13 * (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t))]); }
      const mb = await mode(p);
      await p.mouse.move(...pts[0]); await p.mouse.down();
      for (let k = 1; k < pts.length; k++) { await p.mouse.move(...pts[k], { steps: 2 }); if (k === 50) await p.screenshot({ path: O + 'draw_desk_during.png' }); }
      const mid = await mode(p);
      await p.mouse.up(); await sleep(150);
      const after = await p.evaluate(() => ({ mode: window.__tree.mode(), ui: document.getElementById('drawUi').classList.contains('show'), btn: document.getElementById('drawBtn').classList.contains('on'), label: document.getElementById('modeLabel').textContent }));
      await p.screenshot({ path: O + 'draw_desk_release.png' }); await sleep(2800); await p.screenshot({ path: O + 'draw_desk_after3s.png' });
      const cvPE = await p.evaluate(() => { const c = document.getElementById('drawCv'); return { cls: c.className, disp: getComputedStyle(c).display, pe: getComputedStyle(c).pointerEvents }; });
      check('draw: 画画 opens draw UI', uiOn.ui && uiOn.cv && uiOn.btn, JSON.stringify(uiOn));
      check('draw: mode unchanged mid-drag, becomes custom after release; UI exits', mid === mb && /^cust/.test(after.mode) && !after.ui && !after.btn, JSON.stringify({ mb, mid, after, cvPE }));
      // Esc
      await p.locator('#drawBtn').click(); await sleep(200); await p.keyboard.press('Escape'); await sleep(200);
      const esc = await p.evaluate(() => ({ ui: document.getElementById('drawUi').classList.contains('show'), btn: document.getElementById('drawBtn').classList.contains('on') }));
      check('draw: Esc exits', !esc.ui && !esc.btn, JSON.stringify(esc));
      await sleep(1000);
      await p.locator('#drawBtn').click(); await sleep(300); await p.locator('#drawClose').click(); await sleep(200);
      const cl = await p.evaluate(() => ({ ui: document.getElementById('drawUi').classList.contains('show'), btn: document.getElementById('drawBtn').classList.contains('on') }));
      check('draw: close button exits', !cl.ui && !cl.btn, JSON.stringify(cl));
      // short tap in draw mode should not crash / should keep draw mode
      await p.locator('#drawBtn').click(); await sleep(300); await p.mouse.click(300, 300); await sleep(200);
      const tap = await p.evaluate(() => ({ ui: document.getElementById('drawUi').classList.contains('show'), mode: window.__tree.mode() }));
      log('draw: single click in draw mode ->', JSON.stringify(tap)); await p.keyboard.press('Escape');
      await A.ctx.close();
    }
    // ===== 3 hover push =====
    if (PARTS.includes('hover')) {
      const A = await mk(); const p = A.p; await hold(A.p); await p.locator('#rotBtn').click(); await p.mouse.move(2, 790); await sleep(1500);
      // pick a frog near the screen center that is actually pickable
      const pick = await p.evaluate(() => { const T = window.__tree; let best = -1, bd = 1e9; for (let i = 0; i < T.frogs.length; i++) { const [x, y] = T.frogScreen(i); const d = Math.hypot(x - 640, y - 430); if (d < bd) { const pk = T.pickAt(x, y); if (pk && pk.frog === i) { bd = d; best = i; } } } return { i: best, xy: T.frogScreen(best), n: T.frogs.length }; });
      const [cx, cy] = pick.xy;
      const near = (p0) => p.evaluate(([cx, cy]) => { const T = window.__tree; const o = []; for (let i = 0; i < T.frogs.length; i++) { const [x, y] = T.frogScreen(i); if (Math.hypot(x - cx, y - cy) < 90) o.push(i); } return o; }, [cx, cy]);
      const ids = await near(); const pos = () => p.evaluate((ids) => ids.map(i => window.__tree.frogScreen(i)), ids);
      const clip = { x: Math.max(0, Math.round(cx - 120)), y: Math.max(0, Math.round(cy - 120)), width: 240, height: 240 };
      const P0 = await pos(); await sleep(600); const P0b = await pos(); // control drift
      await p.screenshot({ path: O + 'hover_before.png', clip });
      await p.mouse.move(cx, cy, { steps: 8 }); await sleep(700);
      const P1 = await pos(); await p.screenshot({ path: O + 'hover_on.png', clip });
      await p.mouse.move(1270, 790, { steps: 8 }); await sleep(1200);
      const P2 = await pos(); await p.screenshot({ path: O + 'hover_after_leave.png', clip });
      const dist = (A_, B_) => A_.map((a, k) => Math.hypot(a[0] - B_[k][0], a[1] - B_[k][1]));
      const mean = (a) => +(a.reduce((s, v) => s + v, 0) / a.length).toFixed(1);
      const radOut = P1.map((q, k) => Math.hypot(q[0] - cx, q[1] - cy) - Math.hypot(P0b[k][0] - cx, P0b[k][1] - cy));
      const r = { frog: pick.i, xy: pick.xy.map(Math.round), nearCount: ids.length, driftNoMouse: mean(dist(P0, P0b)), moveOnHover: mean(dist(P0b, P1)), meanRadialOut: mean(radOut), fracMovedOut: +(radOut.filter(v => v > 2).length / radOut.length).toFixed(2), residualAfterLeave: mean(dist(P0b, P2)) };
      log('hover', JSON.stringify(r));
      check('hover: frogs near cursor pushed outward (>=8 px mean, most move outward)', r.meanRadialOut >= 8 && r.fracMovedOut >= 0.6 && r.driftNoMouse < 2, JSON.stringify(r));
      check('hover: spring back after mouse leaves (residual < 3 px)', r.residualAfterLeave < 3, JSON.stringify(r));
      await A.ctx.close();
    }
    // ===== 4 click frog hop + star fireworks =====
    if (PARTS.includes('hop')) {
      const A = await mk(); const p = A.p; await hold(A.p); await p.locator('#rotBtn').click(); await p.mouse.move(2, 790); await sleep(1500);
      const pick = await p.evaluate(() => { const T = window.__tree; let best = -1, bd = 1e9; for (let i = 0; i < T.frogs.length; i++) { const [x, y] = T.frogScreen(i); const d = Math.hypot(x - 560, y - 480); if (d < bd) { const pk = T.pickAt(x, y); if (pk && pk.frog === i) { bd = d; best = i; } } } return { i: best, xy: T.frogScreen(best) }; });
      const [cx, cy] = pick.xy; const clip = { x: Math.round(cx - 110), y: Math.round(cy - 150), width: 220, height: 220 };
      // control: hover only (no click), series of y
      const series = async (ms) => { const s = []; const t0 = Date.now(); while (Date.now() - t0 < ms) { s.push([Date.now() - t0, +(await fs_(p, pick.i))[1].toFixed(1)]); await sleep(40); } return s; };
      await p.mouse.move(cx, cy); const ctrl = await series(700); await p.mouse.move(2, 790); await sleep(1500);
      const before = await p.screenshot({ clip });  fs.writeFileSync(O + 'hop_before.png', before);
      const y0 = (await fs_(p, pick.i))[1];
      await p.mouse.click(cx, cy); const t0 = Date.now();
      const s = []; let shot = {};
      while (Date.now() - t0 < 800) { s.push([Date.now() - t0, +(await fs_(p, pick.i))[1].toFixed(1)]); for (const at of [120, 350]) if (!shot[at] && Date.now() - t0 >= at) { shot[at] = await p.screenshot({ clip }); fs.writeFileSync(O + `hop_${at}ms.png`, shot[at]); } await sleep(30); }
      const minY = Math.min(...s.map(v => v[1])); const ctrlMin = Math.min(...ctrl.map(v => v[1]));
      const sp = await stats(before, shot[120], { x: 0, y: 0, w: 220, h: 220 });
      const r = { frog: pick.i, y0: +y0.toFixed(1), minYafterClick: minY, riseClickPx: +(y0 - minY).toFixed(1), riseHoverOnlyPx: +(ctrl[0][1] - ctrlMin).toFixed(1), seriesClick: s.filter((_, k) => k % 3 === 0), sparkleDiff120ms: sp };
      log('hop', JSON.stringify(r));
      check('hop: click frog -> frog rises >=15 px in ~600 ms (beyond hover-only)', r.riseClickPx >= 15 && r.riseClickPx > r.riseHoverOnlyPx + 8, JSON.stringify({ rise: r.riseClickPx, hoverOnly: r.riseHoverOnlyPx }));
      check('hop: visible change in frog region at 120 ms (sparkle)', sp.meanAbsDiff > 3, JSON.stringify(sp));
      // star
      await p.mouse.move(2, 790); await sleep(1200);
      const star = await p.evaluate(() => { const T = window.__tree; const v = T.starRoot.getWorldPosition(T.starRoot.position.clone()); v.project(T.camera); const x = (v.x + 1) / 2 * innerWidth, y = (1 - v.y) / 2 * innerHeight; return { x, y, pick: T.pickAt(x, y) }; });
      const sclip = { x: 0, y: 0, width: 1280, height: 800 };
      const sb = await p.screenshot(); fs.writeFileSync(O + 'star_before.png', sb);
      await p.mouse.click(star.x, star.y); await sleep(700); const sa = await p.screenshot(); fs.writeFileSync(O + 'star_after700ms.png', sa);
      await sleep(600); fs.writeFileSync(O + 'star_after1300ms.png', await p.screenshot());
      const fw = await stats(sb, sa, { x: 140, y: 0, w: 1000, h: Math.max(10, Math.round(star.y + 250)) });
      log('star', JSON.stringify({ star, fw }));
      check('star: click star -> fireworks (screen region brightens/changes)', star.pick && star.pick.star && fw.meanAbsDiff > 2, JSON.stringify({ star, fw }));
      await A.ctx.close();
    }
    if (PARTS.includes('hop2')) {
      const A = await mk(); const p = A.p; await hold(A.p); await p.locator('#rotBtn').click(); await p.mouse.move(2, 790); await sleep(1500);
      const pick = await p.evaluate(() => { const T = window.__tree; let best = -1, bd = 1e9; for (let i = 0; i < T.frogs.length; i++) { const [x, y] = T.frogScreen(i); const d = Math.hypot(x - 560, y - 480); if (d < bd) { const pk = T.pickAt(x, y); if (pk && pk.frog === i) { bd = d; best = i; } } } return { i: best, xy: T.frogScreen(best) }; });
      const [cx, cy] = pick.xy;
      const ser = async (ms) => { const s = []; const t0 = Date.now(); while (Date.now() - t0 < ms) { const q = await fs_(p, pick.i); s.push([Date.now() - t0, +q[0].toFixed(1), +q[1].toFixed(1)]); await sleep(30); } return s; };
      const runs = {};
      // a) hover only (mouse rests on frog)
      await p.mouse.move(cx, cy); runs.hoverOnly = await ser(800); await p.mouse.move(2, 790); await sleep(1500);
      // b) click and leave mouse resting on frog (typical desktop click)
      await p.mouse.move(cx, cy); await p.mouse.down(); await p.mouse.up(); runs.clickRest = await ser(800); await p.mouse.move(2, 790); await sleep(1500);
      // c) click then mouse leaves the canvas area immediately
      await p.mouse.click(cx, cy); await p.mouse.move(2, 790); runs.clickLeave = await ser(800); await sleep(1200);
      // d) API-free baseline: no input at all
      runs.idle = await ser(400);
      const y0 = cy; const summ = {}; for (const k in runs) { const ys = runs[k].map(v => v[2]); summ[k] = { minY: Math.min(...ys), maxY: Math.max(...ys), maxRise: +(y0 - Math.min(...ys)).toFixed(1), maxDrop: +(Math.max(...ys) - y0).toFixed(1) }; }
      log('hop2', JSON.stringify({ frog: pick.i, y0: +y0.toFixed(1), summ }));
      fs.writeFileSync(O + 'hop2_series.json', JSON.stringify({ frog: pick.i, xy: pick.xy, runs }, null, 0));
      check('hop2: click (mouse leaves) -> frog rises >=15 px within 800 ms', summ.clickLeave.maxRise >= 15, JSON.stringify(summ.clickLeave));
      check('hop2: click with mouse resting on frog -> visible upward hop (rise >=15 px)', summ.clickRest.maxRise >= 15, JSON.stringify({ clickRest: summ.clickRest, hoverOnly: summ.hoverOnly }));
      await A.ctx.close();
    }
    // ===== 5 auto cycle =====
    if (PARTS.includes('auto')) {
      const A = await mk(); const p = A.p; const sw = []; let last = null, txtShot = null; const t0 = Date.now();
      while (Date.now() - t0 < 25000) {
        const [m, t] = await p.evaluate(() => [window.__tree.mode(), window.__nowShow()]);
        if (m !== last) { sw.push({ t: +t.toFixed(2), m }); log('auto', t.toFixed(2), m); last = m; }
        if (/^cust/.test(m) && !txtShot && t - sw[sw.length - 1].t > 2.8) { txtShot = O + 'auto_text_fuhema.png'; await p.screenshot({ path: txtShot }); }
        await sleep(100);
      }
      const seq = sw.map(s => s.m.replace(/cust[AB]/, 'text'));
      const okOrder = seq.slice(0, 5).join('>') === 'tree>explode>heart>text>tree';
      check('auto: order tree>explode>heart>text>tree in 25 s', okOrder, JSON.stringify(sw));
      check('auto: first switch ~3.3 s (2.8-3.8)', sw[1] && sw[1].t >= 2.8 && sw[1].t <= 3.8, `first=${sw[1] && sw[1].t}`);
      check('auto: 复合吗 screenshot taken', !!txtShot, txtShot);
      await A.ctx.close();
    }
    // ===== 6 manual hold =====
    if (PARTS.includes('hold')) {
      const A = await mk(); const p = A.p; await sleep(1500);
      const r = await spell(p, '我爱你', 'hold_我爱你_enter'); const ts = await p.evaluate(() => window.__nowShow()) - 3.35;
      const seen = []; let last = null; const t0 = Date.now();
      while (Date.now() - t0 < 12000) { const [m, t] = await p.evaluate(() => [window.__tree.mode(), window.__nowShow()]); if (m !== last) { seen.push({ t: +(t - ts).toFixed(2), m }); last = m; } await sleep(150); }
      const changed = seen.find((s, k) => k > 0);
      const holdFor = changed ? changed.t : '>' + (12 + 3.35).toFixed(1);
      check('hold: manual spell holds >= 10 s before auto cycle resumes', !changed || changed.t >= 10, JSON.stringify({ spellMode: r.m1, seen, holdFor }));
      await A.ctx.close();
    }
    // ===== 7 mobile =====
    if (PARTS.includes('mobile')) {
      const A = await mk({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }); const p = A.p; await hold(A.p).catch(() => {}); await sleep(600);
      await p.screenshot({ path: O + 'mobile_tree_toolbar.png' });
      const lay = await p.evaluate(() => { const sel = ['#spellBtn', '#drawBtn', '[data-mode]', '[data-theme]', '#rotBtn', '#modeLabel']; const els = []; for (const s of sel) document.querySelectorAll(s).forEach(e => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); if (r.width && cs.visibility !== 'hidden' && +cs.opacity > 0.05) els.push({ s: s + (e.dataset.mode || e.dataset.theme || ''), x0: +r.left.toFixed(1), x1: +r.right.toFixed(1), y0: +r.top.toFixed(1), y1: +r.bottom.toFixed(1), sw: e.scrollWidth, cw: e.clientWidth }); });
        const out = els.filter(e => e.x0 < 0 || e.x1 > innerWidth || e.y0 < 0 || e.y1 > innerHeight); const ov = [];
        for (let a = 0; a < els.length; a++) for (let b = a + 1; b < els.length; b++) { const A = els[a], B = els[b]; if (A.x0 < B.x1 - 0.5 && B.x0 < A.x1 - 0.5 && A.y0 < B.y1 - 0.5 && B.y0 < A.y1 - 0.5) ov.push([A.s, B.s]); }
        const clipped = els.filter(e => e.sw > e.cw + 1); return { els, out, ov, clipped, iw: innerWidth }; });
      log('mobile layout', JSON.stringify(lay));
      check('mobile: toolbar+pills within 390 px, no overlap, no text clipping', lay.out.length === 0 && lay.ov.length === 0 && lay.clipped.length === 0, JSON.stringify({ out: lay.out, ov: lay.ov, clipped: lay.clipped }));
      // spell panel layout when open
      await p.locator('#spellBtn').tap(); await sleep(300); await p.screenshot({ path: O + 'mobile_spell_panel.png' });
      const pan = await p.evaluate(() => { const r = document.getElementById('spellPanel').getBoundingClientRect(); return { x0: r.left, x1: r.right, y0: r.top, y1: r.bottom }; });
      check('mobile: spell panel within 390 px', pan.x0 >= 0 && pan.x1 <= 390, JSON.stringify(pan));
      await p.locator('#spellBtn').tap(); await sleep(200);
      for (const [t, tag] of [['我爱你', 'mob_我爱你_btn'], ['LOVE', 'mob_LOVE_enter'], ['圣诞快乐永远爱你', 'mob_8cjk_enter']]) { const r = await spell(p, t, tag, true); log('spell', JSON.stringify(r)); check(`spell mobile "${t}" -> custom mode`, /^cust/.test(r.m1) && r.panelHidden, JSON.stringify(r)); }
      // touch drag drawing via CDP touch events
      await p.locator('#drawBtn').tap(); await sleep(300);
      const cdp = await A.ctx.newCDPSession(p); const mb = await mode(p);
      const pts = []; for (let k = 0; k <= 50; k++) { const a = k / 50 * Math.PI * 2; pts.push({ x: 195 + 110 * Math.cos(a), y: 400 + 110 * Math.sin(a) }); }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [pts[0]] });
      for (let k = 1; k < pts.length; k++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [pts[k]] }); await sleep(12); if (k === 30) await p.screenshot({ path: O + 'mobile_draw_during.png' }); }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await sleep(200);
      const after = await p.evaluate(() => ({ mode: window.__tree.mode(), ui: document.getElementById('drawUi').classList.contains('show') }));
      await sleep(2800); await p.screenshot({ path: O + 'mobile_draw_after3s.png' });
      check('mobile: touch drag draws in 画画 mode -> custom shape, exits draw', /^cust/.test(after.mode) && after.mode !== mb && !after.ui, JSON.stringify({ mb, after }));
      // touch tap on frog
      await p.locator('[data-mode="tree"]').tap(); await sleep(2500);
      const fr = await p.evaluate(() => { const T = window.__tree; for (let i = 0; i < T.frogs.length; i++) { const [x, y] = T.frogScreen(i); if (Math.abs(x - 195) < 60 && y > 350 && y < 550) { const pk = T.pickAt(x, y); if (pk && pk.frog === i) return { i, x, y }; } } return null; });
      if (fr) { const y0 = fr.y; await p.touchscreen.tap(fr.x, fr.y); let mn = y0; const t0 = Date.now(); while (Date.now() - t0 < 700) { mn = Math.min(mn, (await fs_(p, fr.i))[1]); await sleep(30); } check('mobile: tap frog -> hop', y0 - mn >= 10, JSON.stringify({ fr, rise: +(y0 - mn).toFixed(1) })); }
      // emoji
      const emo = await p.evaluate(() => { const re = /\p{Extended_Pictographic}|\p{Regional_Indicator}|️/u; const txt = document.body.innerText + ' ' + document.title + ' ' + [...document.querySelectorAll('[title],[aria-label],[placeholder]')].map(e => (e.title || '') + (e.getAttribute('aria-label') || '') + (e.placeholder || '')).join(' '); const hits = [...txt].filter(c => re.test(c)); return { hits, len: txt.length }; });
      check('no emoji in DOM text/title/aria/placeholder', emo.hits.length === 0, JSON.stringify(emo));
      await A.ctx.close();
    }
  } catch (e) { check('test runner exception', false, e.stack); }
  check('0 console errors across runs', allErr.length === 0, JSON.stringify(allErr.slice(0, 5)));
  check('0 non-file/data/blob requests across runs', allExt.length === 0, JSON.stringify(allExt.slice(0, 5)));
  fs.writeFileSync(O + `results_${PARTS.join('-')}.json`, JSON.stringify(results, null, 1));
  await browser.close();
  const fail = results.filter(r => !r.ok).length; log(`DONE ${results.length - fail}/${results.length} pass`); process.exit(fail ? 1 : 0);
})();
