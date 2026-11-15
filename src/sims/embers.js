/* Embers: Conway's Game of Life with heritable color. See docs/contract.md. */
(function () {
  'use strict';
  const U = LifeLab.util;
  const TAU = Math.PI * 2;

  // Life-like B/S variants that behave like Life (gliders, oscillators, long-lived chaos).
  const RULES = [
    { name: 'B3/S23', b: [3], s: [2, 3] },          // Conway's Life
    { name: 'B36/S23', b: [3, 6], s: [2, 3] },      // HighLife (has a replicator)
    { name: 'B3/S238', b: [3], s: [2, 3, 8] },
    { name: 'B38/S23', b: [3, 8], s: [2, 3] },
  ];
  RULES.forEach(r => {
    r.bm = 0; r.sm = 0;
    r.b.forEach(n => r.bm |= 1 << n);
    r.s.forEach(n => r.sm |= 1 << n);
  });
  const PALS = [1, 4, 3, 5, 2, 0]; // palette indices into LifeLab.util.palettes, warm/ember ones first

  const R = { // gene ranges
    hueMut: [0.004, 0.03], ashDecay: [0.90, 0.98], rain: [0.3, 3.0],
    density: [0.08, 0.2], palJit: [-0.12, 0.12],
  };
  const logu = (rng, a, b) => Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * rng());
  const unif = (rng, a, b) => a + (b - a) * rng();
  const rround = (v, d) => { const k = Math.pow(10, d); return Math.round(v * k) / k; };

  function randomGenome(rng) {
    const r = rng();
    return {
      rule: r < 0.5 ? 0 : r < 0.75 ? 1 : r < 0.88 ? 2 : 3,
      hueMut: rround(logu(rng, R.hueMut[0], R.hueMut[1]), 4),
      ashDecay: rround(unif(rng, R.ashDecay[0], R.ashDecay[1]), 3),
      rain: rround(logu(rng, R.rain[0], R.rain[1]), 2),
      density: rround(unif(rng, R.density[0], R.density[1]), 3),
      pal: U.pick(rng, [0, 0, 1, 2, 3, 4]),   // index into PALS
      palJit: rround(unif(rng, R.palJit[0], R.palJit[1]), 3),
    };
  }

  const NUM = ['hueMut', 'ashDecay', 'rain', 'density', 'palJit'];
  const LOGGED = { hueMut: 1, rain: 1 };
  function mutate(g, rng, amount) {
    if (amount == null) amount = 0.35;
    const c = JSON.parse(JSON.stringify(g));
    const genes = NUM.concat(['pal', 'rule']);
    const n = 1 + ((rng() * 3) | 0);
    for (let k = 0; k < n; k++) {
      const gene = genes[(rng() * genes.length) | 0];
      if (gene === 'rule') {
        if (rng() < 0.25 * amount + 0.05) c.rule = (c.rule + 1 + ((rng() * 3) | 0)) % RULES.length;
      } else if (gene === 'pal') {
        if (rng() < 0.3 + 0.4 * amount) c.pal = (c.pal + (rng() < 0.5 ? 1 : PALS.length - 1)) % PALS.length;
      } else {
        const [lo, hi] = R[gene];
        if (LOGGED[gene]) {
          c[gene] = U.clamp(c[gene] * Math.exp(U.gauss(rng) * 0.1 * amount * Math.log(hi / lo)), lo, hi);
        } else {
          c[gene] = U.clamp(c[gene] + U.gauss(rng) * 0.1 * amount * (hi - lo), lo, hi);
        }
        c[gene] = rround(c[gene], 4);
      }
    }
    return c;
  }

  function crossover(a, b, rng) {
    const c = {};
    for (const k of Object.keys(a)) {
      const av = a[k], bv = b[k];
      if (k === 'rule' || k === 'pal' || typeof av !== 'number') c[k] = rng() < 0.5 ? av : bv;
      else { const w = 0.3 + 0.4 * rng(); c[k] = rround(av + (bv - av) * w, 4); }
    }
    return mutate(c, rng, 0.15);
  }

  function summarize(g) {
    return RULES[g.rule | 0].name + ' · drift ' + g.hueMut.toFixed(3) + ' · ash ' + g.ashDecay.toFixed(2);
  }

  const ABOUT =
    '<p>This is <b>John Conway’s Game of Life</b> (1970), played honestly: a live cell with two or three live ' +
    'neighbours survives, a dead cell with exactly three is born (rule B3/S23, with a few Life-like cousins in the genome), ' +
    'on a wrapped grid. The dynamics are untouched classic Life. The colour is a passenger.</p>' +
    '<p>Every live cell carries a hue. A newborn takes the <i>circular mean</i> of its parents’ hues plus a small ' +
    'Gaussian mutation, so colour is inheritance, not decoration: this is genetic drift you can watch. Cells that die ' +
    'leave glowing ash that cools over a fraction of a second, so the board reads as embers over charcoal.</p>' +
    '<p>Watch gliders carry their lineage’s tint across the board, regions converge to a single family colour, ' +
    'and mutation keep the whole thing from going monochrome. A trickle of random births (with fresh hues) keeps new ' +
    'lineages arriving. Touch the board to start a lineage of your own.</p>';

  function create(env) {
    const rng = env.rng;
    let g = env.genome;
    let W = env.width, H = env.height, ctx = env.ctx;
    const COLS = 320;
    let cols = COLS, rows = 200, n = 0;
    let cur, nxt, hue, ash, xl, xr, rgb, img, buf32, cell, cctx, bl1, b1ctx, bl2, b2ctx;
    let rule = RULES[g.rule | 0];
    const lutR = new Float32Array(256), lutG = new Float32Array(256), lutB = new Float32Array(256);
    let acc = 0, time = 0, rainAcc = 0, population = 0, paintHue = 0.3, lastPx = -1, lastPy = -1;
    const TICK = 1 / 15;

    function buildLut() {
      const P = U.palettes[PALS[g.pal | 0] % U.palettes.length];
      const D = [P[3][0] + g.palJit, P[3][1] + g.palJit * 0.7, P[3][2] - g.palJit * 0.5];
      for (let i = 0; i < 256; i++) {
        const h = i / 256, t = h < 0.5 ? h * 2 : 2 - h * 2; // seamless triangle over the hue circle
        const c = U.cosPalette(t, P[0], P[1], P[2], D);
        // lift toward emissive: keep saturation, push brightness
        lutR[i] = c[0]; lutG[i] = c[1]; lutB[i] = c[2];
      }
    }

    function alloc(keep) {
      const oc = cols, orow = rows, ocur = cur, ohue = hue, oash = ash;
      cols = COLS; rows = U.clamp(Math.round(COLS * H / W), 96, 320);
      n = cols * rows;
      cur = new Uint8Array(n); nxt = new Uint8Array(n);
      hue = new Float32Array(n); ash = new Float32Array(n);
      xl = new Int32Array(cols); xr = new Int32Array(cols);
      for (let x = 0; x < cols; x++) { xl[x] = (x + cols - 1) % cols; xr[x] = (x + 1) % cols; }
      cell = document.createElement('canvas'); cell.width = cols; cell.height = rows;
      cctx = cell.getContext('2d');
      img = cctx.createImageData(cols, rows);
      buf32 = new Uint32Array(img.data.buffer);
      bl1 = document.createElement('canvas'); bl1.width = cols >> 1; bl1.height = rows >> 1;
      b1ctx = bl1.getContext('2d');
      bl2 = document.createElement('canvas'); bl2.width = cols >> 2; bl2.height = rows >> 2;
      b2ctx = bl2.getContext('2d');
      if (keep && ocur) {
        const mw = Math.min(oc, cols), mh = Math.min(orow, rows);
        for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {
          cur[y * cols + x] = ocur[y * oc + x]; hue[y * cols + x] = ohue[y * oc + x]; ash[y * cols + x] = oash[y * oc + x];
        }
      }
    }

    // low-frequency lineage field so the first soup is already regional (not a rainbow salt shaker)
    function seedSoup(density, cx0, cy0, rad) {
      const bx = [], by = [], bh = [];
      const nb = 5 + ((rng() * 4) | 0);
      for (let i = 0; i < nb; i++) { bx.push(rng() * cols); by.push(rng() * rows); bh.push(rng()); }
      const x0 = cx0 == null ? 0 : Math.max(0, cx0 - rad), x1 = cx0 == null ? cols : Math.min(cols, cx0 + rad + 1);
      const y0 = cy0 == null ? 0 : Math.max(0, cy0 - rad), y1 = cy0 == null ? rows : Math.min(rows, cy0 + rad + 1);
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        if (cx0 != null) { const dx = x - cx0, dy = y - cy0; if (dx * dx + dy * dy > rad * rad) continue; }
        // hue from nearest blob
        let best = 1e9, h = 0;
        for (let i = 0; i < nb; i++) {
          let dx = Math.abs(x - bx[i]); if (dx > cols / 2) dx = cols - dx;
          let dy = Math.abs(y - by[i]); if (dy > rows / 2) dy = rows - dy;
          const d = dx * dx + dy * dy; if (d < best) { best = d; h = bh[i]; }
        }
        const k = y * cols + x;
        if (rng() < density) { cur[k] = 1; hue[k] = (h + (rng() - 0.5) * 0.05 + 1) % 1; ash[k] = 1; }
      }
    }

    function reset() {
      cur.fill(0); nxt.fill(0); ash.fill(0);
      seedSoup(g.density);
      acc = 0;
    }

    function step() {
      const bm = rule.bm, sm = rule.sm;
      let pop = 0;
      for (let y = 0; y < rows; y++) {
        const r0 = ((y + rows - 1) % rows) * cols, r1 = y * cols, r2 = ((y + 1) % rows) * cols;
        for (let x = 0; x < cols; x++) {
          const l = xl[x], r = xr[x];
          const cnt = cur[r0 + l] + cur[r0 + x] + cur[r0 + r] + cur[r1 + l] + cur[r1 + r] + cur[r2 + l] + cur[r2 + x] + cur[r2 + r];
          const k = r1 + x;
          if (cur[k]) {
            if ((sm >> cnt) & 1) { nxt[k] = 1; pop++; }
            else { nxt[k] = 0; ash[k] = 1; }
          } else if ((bm >> cnt) & 1) {
            // circular mean of the live parents' hues
            let sx = 0, sy = 0, m = 0, j;
            j = r0 + l; if (cur[j]) { sx += Math.cos(hue[j] * TAU); sy += Math.sin(hue[j] * TAU); m++; }
            j = r0 + x; if (cur[j]) { sx += Math.cos(hue[j] * TAU); sy += Math.sin(hue[j] * TAU); m++; }
            j = r0 + r; if (cur[j]) { sx += Math.cos(hue[j] * TAU); sy += Math.sin(hue[j] * TAU); m++; }
            j = r1 + l; if (cur[j]) { sx += Math.cos(hue[j] * TAU); sy += Math.sin(hue[j] * TAU); m++; }
            j = r1 + r; if (cur[j]) { sx += Math.cos(hue[j] * TAU); sy += Math.sin(hue[j] * TAU); m++; }
            j = r2 + l; if (cur[j]) { sx += Math.cos(hue[j] * TAU); sy += Math.sin(hue[j] * TAU); m++; }
            j = r2 + x; if (cur[j]) { sx += Math.cos(hue[j] * TAU); sy += Math.sin(hue[j] * TAU); m++; }
            j = r2 + r; if (cur[j]) { sx += Math.cos(hue[j] * TAU); sy += Math.sin(hue[j] * TAU); m++; }
            let h = Math.atan2(sy, sx) / TAU + U.gauss(rng) * g.hueMut;
            h -= Math.floor(h);
            hue[k] = h; nxt[k] = 1; pop++;
          } else nxt[k] = 0;
        }
      }
      const t = cur; cur = nxt; nxt = t;
      population = pop;
    }

    // a small random 3x3 patch: lone cells die at once, a patch becomes gliders/debris
    function rainDrop() {
      const x = (rng() * cols) | 0, y = (rng() * rows) | 0, h = rng();
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (rng() < 0.6) {
          const k = ((y + dy + rows) % rows) * cols + ((x + dx + cols) % cols);
          cur[k] = 1; hue[k] = (h + (rng() - 0.5) * 0.04 + 1) % 1; ash[k] = 1;
        }
      }
    }

    function tick() {
      step();
      rainAcc += g.rain * TICK;
      while (rainAcc >= 1) { rainAcc -= 1; rainDrop(); }
      if (population < n * 0.004) seedSoup(0.35, (rng() * cols) | 0, (rng() * rows) | 0, 22);
    }

    function render(dt) {
      const decay = Math.pow(g.ashDecay, dt * 60);
      const d = img.data;
      void d;
      for (let k = 0; k < n; k++) {
        let a = ash[k];
        let r, gg, b;
        const hi = (hue[k] * 256) & 255;
        if (cur[k]) {
          r = lutR[hi]; gg = lutG[hi]; b = lutB[hi];
          // bright core, slight lift so live cells glow
          r = r * 0.8 + 6; gg = gg * 0.75 + 4; b = b * 0.75 + 3;
          ash[k] = 1;
        } else {
          a *= decay; ash[k] = a < 0.01 ? 0 : a;
          const e = a * a * 0.9; // ash glows then cools quickly
          const heat = a * a * a * 70;
          r = lutR[hi] * e * 0.9 + heat; gg = lutG[hi] * e * 0.8 + heat * 0.35; b = lutB[hi] * e * 0.75 + heat * 0.1;
        }
        // charcoal ground
        r += 7; gg += 6; b += 9;
        buf32[k] = 0xff000000 | ((b > 255 ? 255 : b) << 16) | ((gg > 255 ? 255 : gg) << 8) | (r > 255 ? 255 : r);
      }
      cctx.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      ctx.drawImage(cell, 0, 0, W, H);
      // cheap bloom: two successive downscales, drawn back additively
      b1ctx.imageSmoothingEnabled = true; b2ctx.imageSmoothingEnabled = true;
      b1ctx.drawImage(cell, 0, 0, bl1.width, bl1.height);
      b2ctx.drawImage(bl1, 0, 0, bl2.width, bl2.height);
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.3; ctx.drawImage(bl2, 0, 0, W, H);
      ctx.globalAlpha = 0.2; ctx.drawImage(bl1, 0, 0, W, H);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    }

    function splat(px, py, h) {
      const cx = Math.floor(px / W * cols), cy = Math.floor(py / H * rows), rad = 4;
      for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
        if (dx * dx + dy * dy > rad * rad || rng() > 0.6) continue;
        const k = (((cy + dy) % rows + rows) % rows) * cols + (((cx + dx) % cols) + cols) % cols;
        cur[k] = 1; hue[k] = (h + (rng() - 0.5) * 0.03 + 1) % 1; ash[k] = 1;
      }
    }

    alloc(false); buildLut(); reset();

    return {
      frame(dt, t) {
        time = t;
        acc += dt;
        let guard = 0;
        while (acc >= TICK && guard++ < 3) { acc -= TICK; tick(); }
        if (acc > TICK) acc = 0;
        render(dt);
      },
      resize(w, h) {
        W = w; H = h;
        alloc(true); buildLut();
      },
      setGenome(ng) {
        g = ng; rule = RULES[g.rule | 0]; buildLut();
      },
      reset() { reset(); },
      pointer(x, y, type) {
        if (type === 'down') { paintHue = rng(); splat(x, y, paintHue); lastPx = x; lastPy = y; }
        else if (type === 'move') {
          const dx = x - lastPx, dy = y - lastPy, steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (W / cols * 3)));
          for (let i = 1; i <= steps; i++) splat(lastPx + dx * i / steps, lastPy + dy * i / steps, paintHue);
          lastPx = x; lastPy = y;
        }
      },
      destroy() { cur = nxt = hue = ash = null; },
    };
  }

  LifeLab.register({
    id: 'embers', title: 'Embers', tagline: 'lineage in the Game of Life',
    about: ABOUT, kind: '2d',
    randomGenome, mutate, crossover, summarize, create,
  });
})();
