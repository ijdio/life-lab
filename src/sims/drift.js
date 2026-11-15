/* Drift: boids ecology with natural selection. Reynolds flocking + energy, food, predators, mutation. */
(function () {
  'use strict';
  const U = LifeLab.util;
  const clamp = U.clamp;
  const NPAL = U.palettes.length;
  const rr = (rng, a, b) => a + (b - a) * rng();

  const WW = 1280;               // world width in world units; height follows canvas aspect
  const MAXP = 800, MAXQ = 14;   // fixed pools
  const FW = 96, FH = 60;        // food grid
  const CS = 48;                 // spatial hash cell (>= max perception)
  const DT = 1 / 60;

  // prey gene ranges: cohesion, alignment, separation, perception, speed, fear
  const GN = ['C', 'A', 'S', 'R', 'V', 'F'];
  const GR = { C: [0, 1.5], A: [0, 1.5], S: [0, 2], R: [22, 48], V: [50, 110], F: [0, 3] };
  const GI = { C: 0, A: 1, S: 2, R: 3, V: 4, F: 5 };

  // sim-level (world physics) genome ranges
  const WR = {
    regrow: [0.05, 0.22], patch: [0.15, 1], drift: [0, 1], mc: [0.55, 1.3],
    sexp: [1.5, 2.6], mu: [0.03, 0.18], pmin: [1, 4], pmax: [5, 11], jit: [0, 1], fade: [0.07, 0.2],
  };
  const WKEYS = Object.keys(WR);

  function drawGenome(rng) {
    return {
      regrow: rr(rng, 0.09, 0.2), patch: rr(rng, 0.3, 0.95), drift: rr(rng, 0.1, 0.8),
      mc: rr(rng, 0.7, 1.1), sexp: rr(rng, 1.7, 2.3), mu: rr(rng, 0.05, 0.14),
      pmin: 1 + ((rng() * 3) | 0), pmax: 6 + ((rng() * 4) | 0),
      pal: (rng() * NPAL) | 0, jit: rng(), fade: rr(rng, 0.09, 0.15),
    };
  }

  // ---- world core ----------------------------------------------------------
  function makeWorld(rng, WH) {
    const w = {
      WH, rng, g: null,
      // prey
      px: new Float32Array(MAXP), py: new Float32Array(MAXP), vx: new Float32Array(MAXP), vy: new Float32Array(MAXP),
      en: new Float32Array(MAXP), alive: new Uint8Array(MAXP), nb: new Uint16Array(MAXP),
      gene: new Float32Array(MAXP * 6), parent: new Int32Array(MAXP),
      nPrey: 0, cursor: 0,
      // predators
      qx: new Float32Array(MAXQ), qy: new Float32Array(MAXQ), qvx: new Float32Array(MAXQ), qvy: new Float32Array(MAXQ),
      qe: new Float32Array(MAXQ), qalive: new Uint8Array(MAXQ), nPred: 0,
      // food
      food: new Float32Array(FW * FH), cap: new Float32Array(FW * FH),
      bx: new Float32Array(9), by: new Float32Array(9), bvx: new Float32Array(9), bvy: new Float32Array(9), br: new Float32Array(9),
      nBlob: 6, immigrate: 0, steps: 0, births: 0, deaths: 0, abio: 0,
      // spatial hash
      gx: 0, gy: 0, cellStart: null, cellCount: null, items: new Int32Array(MAXP),
    };
    w.setDims = function (WH2) {
      const old = w.WH; w.WH = WH2;
      if (old !== WH2) for (let i = 0; i < MAXP; i++) w.py[i] *= WH2 / old;
      if (old !== WH2) for (let i = 0; i < MAXQ; i++) w.qy[i] *= WH2 / old;
      for (let i = 0; i < 9; i++) w.by[i] *= WH2 / old;
      w.gx = Math.ceil(WW / CS); w.gy = Math.ceil(WH2 / CS);
      w.cellStart = new Int32Array(w.gx * w.gy + 1); w.cellCount = new Int32Array(w.gx * w.gy);
    };
    w.setDims(WH);

    function spawnPrey(x, y, vx, vy, e, genes, from) {
      let k = w.cursor;
      for (let n = 0; n < MAXP; n++, k = (k + 1) % MAXP) if (!w.alive[k]) break;
      if (w.alive[k]) return -1;
      w.cursor = (k + 1) % MAXP;
      w.alive[k] = 1; w.px[k] = x; w.py[k] = y; w.vx[k] = vx; w.vy[k] = vy; w.en[k] = e; w.nb[k] = 0;
      for (let q = 0; q < 6; q++) w.gene[k * 6 + q] = genes ? genes[q] : 0;
      w.nPrey++; return k;
    }
    function founderGenes(out) {
      for (let q = 0; q < 6; q++) { const [a, b] = GR[GN[q]]; out[q] = rr(rng, a + (b - a) * 0.2, b - (b - a) * 0.2); }
      return out;
    }
    const tmpG = new Float32Array(6);
    w.spawnFounders = function (n) {
      for (let i = 0; i < n; i++) {
        founderGenes(tmpG);
        const a = rng() * 6.283;
        spawnPrey(rng() * WW, rng() * w.WH, Math.cos(a) * 40, Math.sin(a) * 40, 0.6 + rng() * 0.6, tmpG);
      }
    };
    function spawnPred(x, y, e) {
      for (let k = 0; k < MAXQ; k++) if (!w.qalive[k]) {
        w.qalive[k] = 1; w.qx[k] = x; w.qy[k] = y; w.qvx[k] = 0; w.qvy[k] = 0; w.qe[k] = e; w.nPred++; return k;
      }
      return -1;
    }
    w.reset = function (g) {
      w.g = g;
      w.alive.fill(0); w.qalive.fill(0); w.nPrey = 0; w.nPred = 0; w.cursor = 0; w.steps = 0; w.immigrate = 0;
      for (let i = 0; i < 9; i++) {
        w.bx[i] = rng() * WW; w.by[i] = rng() * w.WH; const a = rng() * 6.283;
        w.bvx[i] = Math.cos(a); w.bvy[i] = Math.sin(a); w.br[i] = rr(rng, 0.7, 1.3);
      }
      w.computeCap(true);
      for (let i = 0; i < FW * FH; i++) w.food[i] = w.cap[i] * (0.3 + 0.3 * rng());
      w.spawnFounders(300);
      for (let i = 0; i < 5; i++) spawnPred(rng() * WW, rng() * w.WH, 1.5);
    };
    w.computeCap = function (force) {
      const g = w.g, p = g.patch;
      const nb = 3 + Math.round(p * 5); w.nBlob = nb;
      const sig = (0.24 - 0.14 * p) * WW * 0.5; // patchier => tighter blobs
      const base = (1 - p) * 0.55;
      const sx = FW / WW, inv = 1 / (2 * sig * sig);
      for (let j = 0; j < FH; j++) for (let i = 0; i < FW; i++) {
        const x = (i + 0.5) / sx, y = (j + 0.5) / (FH / w.WH);
        let s = 0;
        for (let b = 0; b < nb; b++) {
          let dx = Math.abs(x - w.bx[b]), dy = Math.abs(y - w.by[b]);
          if (dx > WW / 2) dx = WW - dx; if (dy > w.WH / 2) dy = w.WH - dy;
          s += Math.exp(-(dx * dx + dy * dy) * inv / (w.br[b] * w.br[b]));
        }
        w.cap[j * FW + i] = clamp(base + p * s * 1.1, 0.02, 1);
      }
    };

    w.eat = function (x, y, amt) {
      const i = clamp((x / WW * FW) | 0, 0, FW - 1), j = clamp((y / w.WH * FH) | 0, 0, FH - 1);
      const o = j * FW + i, f = w.food[o];
      const take = f < amt ? f : amt;
      w.food[o] = f - take; return take;
    };
    w.bloom = function (x, y, amt) {
      const cx = x / WW * FW, cy = y / w.WH * FH, r = 5;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const d2 = dx * dx + dy * dy; if (d2 > r * r) continue;
        const i = (((cx + dx) | 0) + FW) % FW, j = (((cy + dy) | 0) + FH) % FH;
        w.food[j * FW + i] = Math.min(1.6, w.food[j * FW + i] + amt * (1 - d2 / (r * r)));
      }
    };

    w.step = function () {
      const g = w.g, H = w.WH, hw = WW / 2, hh = H / 2;
      w.steps++;
      // ---- food: wandering patches, logistic regrowth
      if ((w.steps & 7) === 0) {
        const sp = g.drift * 9 * 8 * DT;
        for (let b = 0; b < w.nBlob; b++) {
          w.bvx[b] += (rng() - 0.5) * 0.08; w.bvy[b] += (rng() - 0.5) * 0.08;
          const m = Math.hypot(w.bvx[b], w.bvy[b]) || 1; w.bvx[b] /= m; w.bvy[b] /= m;
          w.bx[b] = (w.bx[b] + w.bvx[b] * sp + WW) % WW; w.by[b] = (w.by[b] + w.bvy[b] * sp + H) % H;
        }
        w.computeCap();
      }
      const food = w.food, cap = w.cap, rg = g.regrow * DT;
      for (let i = 0; i < FW * FH; i++) {
        const K = cap[i], f = food[i];
        food[i] = f + rg * (f + 0.02) * (1 - f / K);
      }
      // ---- spatial hash
      const gx = w.gx, gy = w.gy, cc = w.cellCount, cs = w.cellStart, items = w.items;
      cc.fill(0);
      for (let i = 0; i < MAXP; i++) if (w.alive[i]) {
        const c = Math.min(gx - 1, (w.px[i] / CS) | 0) + gx * Math.min(gy - 1, (w.py[i] / CS) | 0);
        cc[c]++;
      }
      let acc = 0;
      for (let c = 0; c < gx * gy; c++) { cs[c] = acc; acc += cc[c]; cc[c] = 0; }
      for (let i = 0; i < MAXP; i++) if (w.alive[i]) {
        const c = Math.min(gx - 1, (w.px[i] / CS) | 0) + gx * Math.min(gy - 1, (w.py[i] / CS) | 0);
        items[cs[c] + cc[c]++] = i;
      }
      // ---- prey
      const px = w.px, py = w.py, vx = w.vx, vy = w.vy, en = w.en, gene = w.gene;
      const mc = g.mc, sexp = g.sexp, mu = g.mu;
      for (let i = 0; i < MAXP; i++) {
        if (!w.alive[i]) continue;
        const gC = gene[i * 6], gA = gene[i * 6 + 1], gS = gene[i * 6 + 2], gR = gene[i * 6 + 3], gV = gene[i * 6 + 4], gF = gene[i * 6 + 5];
        const x = px[i], y = py[i], R2 = gR * gR;
        const cx0 = Math.min(gx - 1, (x / CS) | 0), cy0 = Math.min(gy - 1, (y / CS) | 0);
        let n = 0, sx = 0, sy = 0, svx = 0, svy = 0, ax = 0, ay = 0, mate = -1;
        for (let oy = -1; oy <= 1; oy++) {
          const cy = (cy0 + oy + gy) % gy;
          for (let ox = -1; ox <= 1; ox++) {
            const c = ((cx0 + ox + gx) % gx) + gx * cy;
            for (let k = cs[c], e = cs[c] + cc[c]; k < e; k++) {
              const j = items[k]; if (j === i) continue;
              let dx = px[j] - x, dy = py[j] - y;
              if (dx > hw) dx -= WW; else if (dx < -hw) dx += WW;
              if (dy > hh) dy -= H; else if (dy < -hh) dy += H;
              const d2 = dx * dx + dy * dy;
              if (d2 > R2) continue;
              n++; sx += dx; sy += dy; svx += vx[j]; svy += vy[j];
              if (d2 < R2 * 0.22) { const inv = 1 / (d2 + 12); ax -= dx * inv * 18; ay -= dy * inv * 18; }
              mate = j;
            }
          }
        }
        w.nb[i] = n; w.parent[i] = mate;
        let fx = ax * gS, fy = ay * gS;
        if (n > 0) {
          const il = 1 / n;
          let cxn = sx * il, cyn = sy * il; const cl = Math.hypot(cxn, cyn) || 1;
          fx += cxn / cl * gC; fy += cyn / cl * gC;
          fx += (svx * il - vx[i]) / gV * gA * 1.5; fy += (svy * il - vy[i]) / gV * gA * 1.5;
        }
        // predator fear
        if (w.nPred) for (let q = 0; q < MAXQ; q++) if (w.qalive[q]) {
          let dx = x - w.qx[q], dy = y - w.qy[q];
          if (dx > hw) dx -= WW; else if (dx < -hw) dx += WW;
          if (dy > hh) dy -= H; else if (dy < -hh) dy += H;
          const d2 = dx * dx + dy * dy;
          if (d2 < 150 * 150) { const d = Math.sqrt(d2) + 1; const s = (1 - d / 150) * gF * 2.2 / d; fx += dx * s; fy += dy * s; }
        }
        // food gradient
        {
          const fi = clamp((x / WW * FW) | 0, 0, FW - 1), fj = clamp((y / H * FH) | 0, 0, FH - 1);
          const fl = food[fj * FW + (fi + FW - 1) % FW], fr = food[fj * FW + (fi + 1) % FW];
          const fu = food[((fj + FH - 1) % FH) * FW + fi], fd = food[((fj + 1) % FH) * FW + fi];
          fx += (fr - fl) * 3.2; fy += (fd - fu) * 3.2;
          // eat
          const got = w.eat(x, y, 0.45 * DT);
          en[i] += got * 1.1;
        }
        fx += (rng() - 0.5) * 0.35; fy += (rng() - 0.5) * 0.35;
        let nvx = vx[i] + fx * 200 * DT, nvy = vy[i] + fy * 200 * DT;
        const sp2 = nvx * nvx + nvy * nvy, vm = gV;
        if (sp2 > vm * vm) { const s = vm / Math.sqrt(sp2); nvx *= s; nvy *= s; }
        else if (sp2 < 100) { const s = 10 / (Math.sqrt(sp2) + 1e-3); nvx *= s; nvy *= s; }
        vx[i] = nvx; vy[i] = nvy;
        let nx = x + nvx * DT, ny = y + nvy * DT;
        if (nx < 0) nx += WW; else if (nx >= WW) nx -= WW;
        if (ny < 0) ny += H; else if (ny >= H) ny -= H;
        px[i] = nx; py[i] = ny;
        // metabolism: base + speed^exp cost + perception cost
        const spd = Math.sqrt(nvx * nvx + nvy * nvy) / 100;
        en[i] -= mc * (0.045 + 0.09 * Math.pow(spd, sexp) + 0.012 * gR / 40) * DT * 2.6;
        if (en[i] <= 0) { w.alive[i] = 0; w.nPrey--; w.deaths++; continue; }
        if (en[i] > 2.0 && w.nPrey < MAXP) {
          // reproduce
          const m = w.parent[i];
          const cross = m >= 0 && w.alive[m] && rng() < 0.08;
          for (let q = 0; q < 6; q++) {
            const [a, b] = GR[GN[q]];
            let v = gene[i * 6 + q];
            if (cross && rng() < 0.5) v = gene[m * 6 + q];
            tmpG[q] = clamp(v + U.gauss(rng) * mu * (b - a), a, b);
          }
          en[i] -= 1.05;
          if (spawnPrey(nx + (rng() - 0.5) * 6, ny + (rng() - 0.5) * 6, nvx, nvy, 0.9, tmpG) >= 0) w.births++;
        }
      }
      // ---- predators
      for (let q = 0; q < MAXQ; q++) {
        if (!w.qalive[q]) continue;
        let bi = -1, bd = 260 * 260;
        const x = w.qx[q], y = w.qy[q];
        for (let i = 0; i < MAXP; i++) if (w.alive[i]) {
          let dx = px[i] - x, dy = py[i] - y;
          if (dx > hw) dx -= WW; else if (dx < -hw) dx += WW;
          if (dy > hh) dy -= H; else if (dy < -hh) dy += H;
          const d2 = dx * dx + dy * dy;
          if (d2 < bd) { bd = d2; bi = i; }
        }
        let ax = (rng() - 0.5) * 0.6, ay = (rng() - 0.5) * 0.6;
        if (bi >= 0) {
          let dx = px[bi] - x, dy = py[bi] - y;
          if (dx > hw) dx -= WW; else if (dx < -hw) dx += WW;
          if (dy > hh) dy -= H; else if (dy < -hh) dy += H;
          const d = Math.sqrt(bd) + 1e-3;
          ax += dx / d * 1.6; ay += dy / d * 1.6;
          if (d < 10) {
            // confusion/dilution: crowded targets are harder to single out
            if (rng() < 1 / (1 + 0.12 * w.nb[bi])) {
              w.alive[bi] = 0; w.nPrey--; w.deaths++; w.qe[q] += 0.6;
            }
          }
        }
        let nvx = w.qvx[q] + ax * 170 * DT, nvy = w.qvy[q] + ay * 170 * DT;
        const s2 = nvx * nvx + nvy * nvy, vm = 104;
        if (s2 > vm * vm) { const s = vm / Math.sqrt(s2); nvx *= s; nvy *= s; }
        w.qvx[q] = nvx; w.qvy[q] = nvy;
        let nx = x + nvx * DT, ny = y + nvy * DT;
        if (nx < 0) nx += WW; else if (nx >= WW) nx -= WW;
        if (ny < 0) ny += H; else if (ny >= H) ny -= H;
        w.qx[q] = nx; w.qy[q] = ny;
        w.qe[q] -= 0.05 * DT * (0.6 + 0.4 * Math.sqrt(s2) / 104);
        if (w.qe[q] <= 0) { w.qalive[q] = 0; w.nPred--; continue; }
        if (w.qe[q] > 2.6 && w.nPred < Math.round(g.pmax)) {
          w.qe[q] -= 1.3; spawnPred(nx, ny, 1.5);
        }
      }
      // ---- immigration keeps a minimum hunter presence; abiogenesis on total extinction
      if (w.nPred < Math.round(g.pmin) && w.nPrey > 60) {
        if (++w.immigrate > 60 * 7) { w.immigrate = 0; spawnPred(rng() < 0.5 ? 0 : WW - 1, rng() * H, 1.4); }
      }
      if (w.nPrey < 3) { w.abio++; w.spawnFounders(40); }
    };
    return w;
  }

  // ---- viability -------------------------------------------------------------
  function viable(g, seed) {
    const r = U.mulberry32(seed);
    const w = makeWorld(r, 800);
    w.reset(g);
    let min = 1e9, max = 0;
    for (let i = 0; i < 300; i++) {
      w.step();
      if (i > 60) { min = Math.min(min, w.nPrey); max = Math.max(max, w.nPrey); }
    }
    return w.abio === 0 && min >= 70 && max < MAXP * 0.97 && w.nPrey >= 90;
  }
  function randomGenome(rng) {
    let g = null;
    for (let t = 0; t < 8; t++) {
      g = drawGenome(rng);
      if (viable(g, (rng() * 4294967296) >>> 0)) return g;
    }
    return g;
  }

  // ---- genome operators ----------------------------------------------------
  const clone = (g) => JSON.parse(JSON.stringify(g));
  function nudge(g, k, rng, amt) {
    if (k === 'pal') {
      if (rng() < 0.3) g.pal = (rng() * NPAL) | 0;
      g.jit = clamp(g.jit + U.gauss(rng) * 0.12 * amt, 0, 1); return;
    }
    const [a, b] = WR[k];
    g[k] = clamp(g[k] + U.gauss(rng) * 0.1 * (b - a) * amt, a, b);
    if (k === 'pmin' || k === 'pmax') g[k] = Math.round(g[k]);
  }
  const NKEYS = ['regrow', 'patch', 'drift', 'mc', 'sexp', 'mu', 'pmin', 'pmax', 'pal', 'fade'];
  function mutate(g, rng, amount) {
    amount = amount === undefined ? 0.35 : amount;
    const c = clone(g), cnt = 1 + ((rng() * 3) | 0);
    for (let i = 0; i < cnt; i++) nudge(c, U.pick(rng, NKEYS), rng, Math.max(amount, 0.1) * 2.2);
    // keep it viable-ish: never let food collapse below a floor
    c.regrow = Math.max(c.regrow, 0.07); c.mc = Math.min(c.mc, 1.2);
    if (c.pmin > c.pmax) c.pmin = c.pmax;
    return c;
  }
  function crossover(a, b, rng) {
    const c = clone(a);
    for (const k of WKEYS) if (rng() < 0.5) c[k] = b[k];
    if (rng() < 0.5) c.pal = b.pal;
    return mutate(c, rng, 0.15);
  }
  function summarize(g) {
    const lush = g.regrow > 0.16 ? 'lush' : g.regrow > 0.11 ? 'steady' : 'lean';
    const patch = g.patch > 0.7 ? 'patchy' : g.patch > 0.45 ? 'mottled' : 'even';
    return 'μ-rate ' + g.mu.toFixed(2) + ' · ' + lush + ' ' + patch + ' food · ' + Math.round(g.pmin) + '–' + Math.round(g.pmax) + ' hunters · cost×' + g.mc.toFixed(2);
  }

  // ---- instance --------------------------------------------------------------
  function create(env) {
    const canvas = env.canvas, rng = env.rng;
    let ctx = env.ctx;
    let W = env.width, H = env.height, S = W / WW;
    let genome = env.genome;
    const world = makeWorld(rng, WW * H / W);
    world.reset(genome);
    for (let i = 0; i < 120; i++) world.step();

    const foodCv = document.createElement('canvas'); foodCv.width = FW; foodCv.height = FH;
    const foodCtx = foodCv.getContext('2d'); const foodImg = foodCtx.createImageData(FW, FH);
    const glow = document.createElement('canvas'); glow.width = glow.height = 64;
    {
      const gc = glow.getContext('2d'); const gr = gc.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.28)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      gc.fillStyle = gr; gc.fillRect(0, 0, 64, 64);
    }
    // predator glow tinted warm
    const pglow = document.createElement('canvas'); pglow.width = pglow.height = 64;
    {
      const gc = pglow.getContext('2d'); const gr = gc.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, 'rgba(255,150,90,0.8)'); gr.addColorStop(0.3, 'rgba(230,100,60,0.25)'); gr.addColorStop(1, 'rgba(200,70,40,0)');
      gc.fillStyle = gr; gc.fillRect(0, 0, 64, 64);
    }
    const NS = 40, NSAT = 3;
    const cols = new Array(NS * NSAT);
    let foodRGB = [20, 80, 80], bg = [5, 7, 11];
    function buildColors() {
      const [A, B, C, D] = U.palettes[genome.pal % NPAL];
      const D2 = D.map((d) => d + genome.jit * 0.5);
      for (let i = 0; i < NS; i++) {
        const c = U.cosPalette(0.05 + 0.6 * i / (NS - 1), A, B, C, D2);
        for (let s = 0; s < NSAT; s++) {
          const mix = [0.55, 0.25, 0][s]; // pale -> saturated
          const r = Math.round(Math.min(235, c[0] * (1 - mix) + 235 * mix * 0.85));
          const g = Math.round(Math.min(235, c[1] * (1 - mix) + 235 * mix * 0.85));
          const b = Math.round(Math.min(235, c[2] * (1 - mix) + 235 * mix * 0.85));
          cols[i * NSAT + s] = 'rgb(' + r + ',' + g + ',' + b + ')';
        }
      }
      const f = U.cosPalette(0.45, A, B, C, D2.map((d) => d + 0.3));
      foodRGB = [f[0] * 0.55, f[1] * 0.6, f[2] * 0.6];
    }
    buildColors();
    let trailCv = document.createElement('canvas'); trailCv.width = W; trailCv.height = H;
    let tctx = trailCv.getContext('2d');
    tctx.fillStyle = '#000'; tctx.fillRect(0, 0, W, H);

    function drawFood() {
      const d = foodImg.data, f = world.food;
      for (let i = 0; i < FW * FH; i++) {
        const v = f[i] > 1 ? 1 : f[i];
        d[i * 4] = foodRGB[0]; d[i * 4 + 1] = foodRGB[1]; d[i * 4 + 2] = foodRGB[2]; d[i * 4 + 3] = v * 255;
      }
      foodCtx.putImageData(foodImg, 0, 0);
    }

    function draw() {
      const cx = ctx; ctx = tctx; // boid drawing below targets the persistent trail buffer
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = genome.fade;
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';
      // prey
      ctx.globalAlpha = 1;
      const g = world.gene, px = world.px, py = world.py, vx = world.vx, vy = world.vy, al = world.alive;
      let lastC = -1, lastA = -1;
      for (let i = 0; i < MAXP; i++) {
        if (!al[i]) continue;
        const sN = (g[i * 6 + 4] - 50) / 60;                  // speed gene -> hue
        const sat = clamp(((g[i * 6 + 1] / 1.5) * 2.99) | 0, 0, 2); // alignment -> saturation
        const ci = clamp((sN * (NS - 1) + 0.5) | 0, 0, NS - 1) * NSAT + sat;
        if (ci !== lastC) { ctx.fillStyle = cols[ci]; lastC = ci; }
        const size = (1.7 + 1.8 * (g[i * 6] / 1.5)) * S * 1.5; // cohesion -> body size
        const a = 0.55 + 0.45 * ((g[i * 6 + 3] - 22) / 26);   // perception -> opacity
        if (a !== lastA) { ctx.globalAlpha = a; lastA = a; }
        const X = px[i] * S, Y = py[i] * S;
        const m = Math.hypot(vx[i], vy[i]) || 1, ux = vx[i] / m, uy = vy[i] / m;
        ctx.beginPath();
        ctx.moveTo(X + ux * size * 1.4, Y + uy * size * 1.4);
        ctx.lineTo(X - ux * size - uy * size * 0.7, Y - uy * size + ux * size * 0.7);
        ctx.lineTo(X - ux * size + uy * size * 0.7, Y - uy * size - ux * size * 0.7);
        ctx.fill();
      }
      // predators: larger, warm, glowing
      ctx.globalAlpha = 1;
      for (let q = 0; q < MAXQ; q++) {
        if (!world.qalive[q]) continue;
        const X = world.qx[q] * S, Y = world.qy[q] * S, r = 26 * S;
        ctx.globalAlpha = 0.7; ctx.drawImage(pglow, X - r, Y - r, r * 2, r * 2);
        ctx.globalAlpha = 1; ctx.fillStyle = 'rgb(255,170,110)';
        const m = Math.hypot(world.qvx[q], world.qvy[q]) || 1, ux = world.qvx[q] / m, uy = world.qvy[q] / m, sz = 5.5 * S;
        ctx.beginPath();
        ctx.moveTo(X + ux * sz * 1.8, Y + uy * sz * 1.8);
        ctx.lineTo(X - ux * sz - uy * sz * 0.8, Y - uy * sz + ux * sz * 0.8);
        ctx.lineTo(X - ux * sz + uy * sz * 0.8, Y - uy * sz - ux * sz * 0.8);
        ctx.fill();
      }
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      ctx = cx;
      // composite: ground, faint food glow, then the trails
      drawFood();
      ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
      ctx.fillStyle = 'rgb(5,7,11)'; ctx.fillRect(0, 0, W, H);
      ctx.imageSmoothingEnabled = true;
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.3; ctx.drawImage(foodCv, 0, 0, W, H);
      ctx.globalAlpha = 1; ctx.drawImage(trailCv, 0, 0, W, H);
      ctx.globalCompositeOperation = 'source-over';
    }

    return {
      frame(dt, t) { world.step(); draw(); },
      resize(w, h) {
        W = w; H = h; S = W / WW;
        world.setDims(WW * H / W);
        trailCv.width = W; trailCv.height = H; tctx = trailCv.getContext('2d');
        tctx.fillStyle = '#000'; tctx.fillRect(0, 0, W, H);
      },
      setGenome(g) { genome = g; world.g = g; world.computeCap(); buildColors(); },
      reset() { world.reset(genome); for (let i = 0; i < 60; i++) world.step(); },
      pointer(x, y, type) { if (type !== 'up') world.bloom(x / S, y / S, 0.5); },
      destroy() {},
    };
  }

  LifeLab.register({
    id: 'drift',
    title: 'Drift',
    tagline: 'flocks, hunters and the colours of selection',
    about:
      '<p>Each prey animal is a Reynolds boid steering by cohesion, alignment and separation, but every animal carries its ' +
      'own weights, perception radius, top speed and fear of hunters. They graze a regrowing food field and pay metabolic ' +
      'energy that grows with speed. At an energy threshold a boid reproduces; the child inherits its genes with Gaussian ' +
      'mutation, and occasionally crosses over with a neighbour. Nothing about flocking is rewarded directly: it survives ' +
      'only if it helps.</p>' +
      '<p>Hunters chase the nearest prey, starve without kills, and breed when fed. A crowded target is harder to pick out, ' +
      'so grouping gives real protection, while fast individuals outrun predators but burn energy. Hue tracks the speed ' +
      'gene, paleness the alignment gene, body size the cohesion gene, so lineages show up as drifting colours. Food grows ' +
      'in wandering patches, which favours herds that follow them. This tab\'s genome is the world itself: regrowth, ' +
      'patchiness, metabolic cost, mutation rate and hunter numbers.</p>' +
      '<p>Watch for boom and bust cycles, for a colour sweeping the herd after a famine or a hunting wave, and for ' +
      'hunters trailing prey into the patches. Honest caveat: a few hunters immigrate from the edge if they die out, and if ' +
      'prey ever go fully extinct a small founder population springs up with random genes, abiogenesis. Touch to drop a food bloom.</p>',
    kind: '2d',
    randomGenome, mutate, crossover, summarize, create,
  });
})();
