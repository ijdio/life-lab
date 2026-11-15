/* Headless smoke test: open index.html, visit every tab, fail on console errors,
   page errors, or a canvas that stays black; write a screenshot per sim to shots/.
   Usage: node tools/smoke.cjs [simId ...]   (default: all tabs) */
const path = require('path');
const fs = require('fs');
const { execSync } = require('child_process');
function loadPlaywright() {
  try { return require('playwright'); } catch (e) {}
  // borrow an installed copy (Set has no global playwright)
  const candidates = [
    '/home/deck/Dev/flame-lab/app/node_modules/playwright',
    ...(() => {
      try {
        return execSync('ls -d /home/deck/Dev/fire-flock/apps/hollows/node_modules/.pnpm/playwright@*/node_modules/playwright 2>/dev/null')
          .toString().trim().split('\n');
      } catch (e) { return []; }
    })(),
  ];
  for (const c of candidates) { try { return require(c); } catch (e) {} }
  throw new Error('playwright not found; pnpm add -D playwright or adjust candidates in tools/smoke.cjs');
}
const { chromium } = loadPlaywright();

(async () => {
  const root = path.resolve(__dirname, '..');
  const only = process.argv.slice(2);
  const browser = await chromium.launch({
    args: ['--headless', '--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push('[console] ' + m.text()); });
  page.on('pageerror', (e) => errors.push('[pageerror] ' + e.message));

  await page.goto('file://' + path.join(root, 'index.html') + '?seed=7');
  await page.waitForTimeout(400);
  const tabs = await page.$$eval('#tabs button', (bs) => bs.map((b) => b.textContent));
  if (!tabs.length) { errors.push('no tabs registered'); }
  console.log('tabs:', tabs.join(', '));

  const simIds = await page.evaluate(() =>
    Array.from(document.querySelectorAll('#tabs button')).map((b, i) => i));
  fs.mkdirSync(path.join(root, 'shots'), { recursive: true });

  for (const i of simIds) {
    const title = tabs[i];
    if (only.length && !only.some((o) => title.toLowerCase().includes(o.toLowerCase()))) continue;
    await page.evaluate((idx) => document.querySelectorAll('#tabs button')[idx].click(), i);
    await page.waitForTimeout(1600); // fade + activate
    await page.waitForTimeout(4500); // let the world develop
    // luminance probe on the live canvas
    const stats = await page.evaluate(() => {
      const c = document.querySelector('#stage canvas');
      if (!c) return { err: 'no canvas' };
      const probe = document.createElement('canvas');
      const s = 64;
      probe.width = s; probe.height = s;
      const p = probe.getContext('2d');
      p.drawImage(c, 0, 0, s, s);
      const d = p.getImageData(0, 0, s, s).data;
      let sum = 0, nz = 0;
      for (let k = 0; k < d.length; k += 4) {
        const l = d[k] + d[k + 1] + d[k + 2];
        sum += l; if (l > 24) nz++;
      }
      return { mean: sum / (s * s * 3), litFrac: nz / (s * s), w: c.width, h: c.height };
    });
    const fps = await page.evaluate(() => document.querySelector('#hud .fps').textContent);
    console.log(`${title}: ${JSON.stringify(stats)} ${fps}`);
    if (stats.err) errors.push(`${title}: ${stats.err}`);
    else if (stats.litFrac < 0.004) errors.push(`${title}: canvas nearly black (litFrac=${stats.litFrac.toFixed(4)})`);
    const shot = path.join(root, 'shots', title.toLowerCase().replace(/\W+/g, '-') + '.png');
    await page.screenshot({ path: shot });
  }
  await browser.close();
  if (errors.length) {
    console.error('\nFAIL:\n' + errors.map((e) => '  ' + e).join('\n'));
    process.exit(1);
  }
  console.log('smoke OK');
})();
