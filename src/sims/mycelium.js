/* Mycelium: two-species Physarum (Jeff Jones 2010) with a trophic matrix. CPU, Canvas2D. */
(function () {
  'use strict';
  const U = LifeLab.util;
  const clamp = U.clamp, TAU = Math.PI * 2;

  // ---- genome ----------------------------------------------------------
  // { s:[{SA,RA,SO,SS,dep}, {..}], decay, diff, m01, m10, split, pal, jit, gap, k }
  // m01 = weight species 0 gives to species 1's trail, m10 the reverse. Own-trail weight is 1.
  const RANGE = {
    SA: [0.3, 1.3], RA: [0.3, 1.3], SO: [4, 12], SS: [0.7, 1.6], dep: [2, 6],
  };
  const SKEYS = ['SA', 'RA', 'SO', 'SS', 'dep'];
  const SHARED = {
    decay: [0.90, 0.975], diff: [0.25, 0.9], m01: [-1, 1], m10: [-1, 1],
    split: [0.3, 0.7], jit: [0, 1], gap: [0.15, 0.6], k: [0.14, 0.4],
  };
  const NPAL = U.palettes.length;
  const rr = (rng, a, b) => a + (b - a) * rng();

  function speciesDraw(rng) {
    const SA = rr(rng, 0.35, 1.2);
    let RA;
    const r = rng();
    if (r < 0.35) RA = SA + rr(rng, -0.08, 0.08);          // clean veins
    else if (r < 0.75) RA = SA + rr(rng, 0.2, 0.5);        // coral branching
    else RA = SA - rr(rng, 0.1, 0.3);                      // thick, few veins
    RA = clamp(RA, 0.3, 1.3);
    return {
      SA, RA, SO: rr(rng, 4.5, 8), SS: rr(rng, 0.8, 1.5), dep: rr(rng, 2.5, 5.5),
    };
  }

  function drawGenome(rng) {
    const kind = rng();
    let m01, m10;
    if (kind < 0.4) { m01 = rr(rng, 0.2, 1); m10 = -rr(rng, 0.3, 1); }        // one chases, one flees
    else if (kind < 0.6) { m01 = -rr(rng, 0.2, 0.9); m10 = -rr(rng, 0.2, 0.9); } // mutual avoidance
    else if (kind < 0.8) { m01 = rr(rng, 0.0, 0.6); m10 = rr(rng, 0.0, 0.6); }   // loose cooperation
    else { m01 = rr(rng, -1, 1); m10 = rr(rng, -1, 1); }
    return {
      s: [speciesDraw(rng), speciesDraw(rng)],
      decay: rr(rng, 0.92, 0.972), diff: rr(rng, 0.25, 0.6),
      m01, m10, split: rr(rng, 0.35, 0.65),
      pal: (rng() * NPAL) | 0, jit: rng(), gap: rr(rng, 0.2, 0.5), k: rr(rng, 0.18, 0.32),
    };
  }

  // ---- simulation core (shared by the instance and the viability probe) ---
  function makeCore(GW, GH, N, rng) {
    const n = GW * GH;
    const t0 = new Float32Array(n), t1 = new Float32Array(n), tmp = new Float32Array(n);
    const ax = new Float32Array(N), ay = new Float32Array(N), ah = new Float32Array(N);
    const sp = new Uint8Array(N);
    // live (smoothed) parameters, indexed by species
    const P = {
      SA: new Float32Array(2), RA: new Float32Array(2), SO: new Float32Array(2),
      SS: new Float32Array(2), dep: new Float32Array(2),
      cSA: new Float32Array(2), sSA: new Float32Array(2),
      w00: 1, w01: 0, w10: 0, w11: 1, decay: 0.95, diff: 0.5, split: 0.5,
    };
    const core = { GW, GH, N, t0, t1, ax, ay, ah, sp, P, rng };

    core.setTarget = function (g, hard) {
      core.target = g;
      if (hard) core.blend(1);
    };
    // move live params toward the target genome by fraction f
    core.blend = function (f) {
      const g = core.target; if (!g) return;
      for (let i = 0; i < 2; i++) {
        for (let q = 0; q < 5; q++) {
          const key = SKEYS[q];
          P[key][i] += (g.s[i][key] - P[key][i]) * f;
        }
        P.cSA[i] = Math.cos(P.SA[i]); P.sSA[i] = Math.sin(P.SA[i]);
      }
      P.w01 += (g.m01 - P.w01) * f; P.w10 += (g.m10 - P.w10) * f;
      P.decay += (g.decay - P.decay) * f; P.diff += (g.diff - P.diff) * f;
      P.split += (g.split - P.split) * f;
    };
    core.assignSpecies = function () {
      const cut = (P.split * N) | 0;
      for (let i = 0; i < N; i++) sp[i] = i < cut ? 0 : 1;
    };
    core.seed = function (ring) {
      const cx = GW / 2, cy = GH / 2, R = Math.min(GW, GH) * 0.4;
      for (let i = 0; i < N; i++) {
        if (ring) {
          const a = rng() * TAU, r = R * (0.85 + 0.3 * rng());
          ax[i] = cx + Math.cos(a) * r * (GW / GH > 1.3 ? 1.35 : 1); ay[i] = cy + Math.sin(a) * r;
          ah[i] = a + Math.PI + (rng() - 0.5) * 0.6;
        } else {
          ax[i] = rng() * GW; ay[i] = rng() * GH; ah[i] = rng() * TAU;
        }
        if (ax[i] < 0) ax[i] += GW; else if (ax[i] >= GW) ax[i] -= GW;
        if (ay[i] < 0) ay[i] += GH; else if (ay[i] >= GH) ay[i] -= GH;
      }
      t0.fill(0); t1.fill(0);
      core.assignSpecies();
    };

    core.step = function () {
      const SA0 = P.SA, RA = P.RA, SO = P.SO, SS = P.SS, dep = P.dep, cSA = P.cSA, sSA = P.sSA;
      const W0 = [1, P.w10], W1 = [P.w01, 1]; // weights per species on (t0,t1)
      const wa0 = P.w00, wa1 = P.w01, wb0 = P.w10, wb1 = P.w11;
      for (let i = 0; i < N; i++) {
        const s = sp[i];
        const w0 = s === 0 ? wa0 : wb0, w1 = s === 0 ? wa1 : wb1;
        const x = ax[i], y = ay[i];
        let h = ah[i];
        const ch = Math.cos(h), sh = Math.sin(h);
        const so = SO[s], c = cSA[s], sn = sSA[s];
        // forward, left (+SA), right (-SA)
        let px = x + ch * so, py = y + sh * so;
        let ix = px | 0, iy = py | 0;
        if (ix < 0) ix += GW; else if (ix >= GW) ix -= GW;
        if (iy < 0) iy += GH; else if (iy >= GH) iy -= GH;
        let o = iy * GW + ix;
        const F = w0 * t0[o] + w1 * t1[o];
        px = x + (ch * c - sh * sn) * so; py = y + (sh * c + ch * sn) * so;
        ix = px | 0; iy = py | 0;
        if (ix < 0) ix += GW; else if (ix >= GW) ix -= GW;
        if (iy < 0) iy += GH; else if (iy >= GH) iy -= GH;
        o = iy * GW + ix;
        const L = w0 * t0[o] + w1 * t1[o];
        px = x + (ch * c + sh * sn) * so; py = y + (sh * c - ch * sn) * so;
        ix = px | 0; iy = py | 0;
        if (ix < 0) ix += GW; else if (ix >= GW) ix -= GW;
        if (iy < 0) iy += GH; else if (iy >= GH) iy -= GH;
        o = iy * GW + ix;
        const R = w0 * t0[o] + w1 * t1[o];
        const ra = RA[s];
        if (F > L && F > R) { /* straight */ }
        else if (F < L && F < R) h += rng() < 0.5 ? ra : -ra;
        else if (L < R) h -= ra;
        else if (R < L) h += ra;
        else h += (rng() - 0.5) * ra;
        const ss = SS[s];
        let nx = x + Math.cos(h) * ss, ny = y + Math.sin(h) * ss;
        if (nx < 0) nx += GW; else if (nx >= GW) nx -= GW;
        if (ny < 0) ny += GH; else if (ny >= GH) ny -= GH;
        ax[i] = nx; ay[i] = ny; ah[i] = h;
        o = (ny | 0) * GW + (nx | 0);
        if (s === 0) t0[o] += dep[0]; else t1[o] += dep[1];
      }
      core.diffuse(t0); core.diffuse(t1);
    };

    // separable 3x3 mean (wrapped) blended by diff, times decay
    core.diffuse = function (a) {
      const d = P.diff, keep = 1 - d, dec = P.decay, third = 1 / 3;
      for (let y = 0; y < GH; y++) {
        const row = y * GW;
        let prev = a[row + GW - 1], cur = a[row], nxt;
        for (let x = 0; x < GW; x++) {
          nxt = x + 1 < GW ? a[row + x + 1] : a[row];
          tmp[row + x] = (prev + cur + nxt) * third;
          prev = cur; cur = nxt;
        }
      }
      const kd = d * third * dec, kk = keep * dec;
      for (let y = 0; y < GH; y++) {
        const row = y * GW, up = (y === 0 ? GH - 1 : y - 1) * GW, dn = (y === GH - 1 ? 0 : y + 1) * GW;
        for (let x = 0; x < GW; x++) {
          a[row + x] = a[row + x] * kk + (tmp[up + x] + tmp[row + x] + tmp[dn + x]) * kd;
        }
      }
    };

    core.burst = function (gx, gy, amt) {
      const r = 6, r2 = r * r;
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
        const d2 = dx * dx + dy * dy; if (d2 > r2) continue;
        let x = ((gx + dx) | 0), y = ((gy + dy) | 0);
        x = ((x % GW) + GW) % GW; y = ((y % GH) + GH) % GH;
        const v = amt * (1 - d2 / r2);
        t0[y * GW + x] += v; t1[y * GW + x] += v;
      }
    };
    return core;
  }

  // Viability probe: small grid, same agent density, few steps; demand real structure.
  function structureScore(g, seed) {
    const r = U.mulberry32(seed);
    const GW = 120, GH = 80, N = Math.round(12000 * (GW * GH) / (480 * 300));
    const c = makeCore(GW, GH, N, r);
    c.setTarget(g, true); c.seed(false);
    for (let i = 0; i < 90; i++) c.step();
    // coefficient of variation of the total trail + fraction of "empty" cells
    let sum = 0, sq = 0, n = GW * GH;
    for (let i = 0; i < n; i++) { const v = c.t0[i] + c.t1[i]; sum += v; sq += v * v; }
    const mean = sum / n, varr = sq / n - mean * mean;
    return mean > 0 ? Math.sqrt(Math.max(varr, 0)) / mean : 0;
  }
  const MIN_CV = 1.1;

  function randomGenome(rng) {
    let best = null, bestScore = -1;
    for (let tries = 0; tries < 6; tries++) {
      const g = drawGenome(rng);
      const sc = structureScore(g, (rng() * 4294967296) >>> 0);
      if (sc > bestScore) { best = g; bestScore = sc; }
      if (sc >= MIN_CV) return g;
    }
    return best;
  }

  // ---- genome operators ----------------------------------------------------
  const clone = (g) => JSON.parse(JSON.stringify(g));
  function nudge(g, path, rng, amt) {
    // path: ['s',i,key] | ['shared',key] | ['pal']
    if (path[0] === 's') {
      const [a, b] = RANGE[path[2]];
      const o = g.s[path[1]];
      o[path[2]] = clamp(o[path[2]] + U.gauss(rng) * 0.1 * (b - a) * amt, a, b);
    } else if (path[0] === 'pal') {
      if (rng() < 0.4 * amt + 0.1) g.pal = (rng() * NPAL) | 0;
      g.jit = clamp(g.jit + U.gauss(rng) * 0.12 * amt, 0, 1);
    } else {
      const k = path[1], [a, b] = SHARED[k];
      g[k] = clamp(g[k] + U.gauss(rng) * 0.1 * (b - a) * amt, a, b);
    }
  }
  const PATHS = [];
  for (let i = 0; i < 2; i++) for (const k of SKEYS) PATHS.push(['s', i, k]);
  for (const k of ['decay', 'diff', 'm01', 'm10', 'split', 'gap', 'k']) PATHS.push(['shared', k]);
  PATHS.push(['pal']);

  function mutate(g, rng, amount) {
    amount = amount === undefined ? 0.35 : amount;
    const c = clone(g);
    const cnt = 1 + ((rng() * 3) | 0);
    for (let i = 0; i < cnt; i++) nudge(c, U.pick(rng, PATHS), rng, Math.max(amount, 0.1) * 2);
    return c;
  }

  function crossover(a, b, rng) {
    const c = clone(a);
    for (let i = 0; i < 2; i++) for (const k of SKEYS) if (rng() < 0.5) c.s[i][k] = b.s[i][k];
    for (const k of ['decay', 'diff', 'm01', 'm10', 'split', 'gap', 'k', 'jit']) if (rng() < 0.5) c[k] = b[k];
    if (rng() < 0.5) c.pal = b.pal;
    return mutate(c, rng, 0.15);
  }

  const REGIME = (s) => {
    const d = s.RA - s.SA;
    return d > 0.15 ? 'coral' : d < -0.15 ? 'thick' : 'veins';
  };
  function summarize(g) {
    const rel = (g.m01 > 0.1 && g.m10 < -0.1) ? 'A chases B' : (g.m10 > 0.1 && g.m01 < -0.1) ? 'B chases A'
      : (g.m01 < -0.1 && g.m10 < -0.1) ? 'mutual avoidance' : (g.m01 > 0.1 && g.m10 > 0.1) ? 'mutual attraction' : 'loose coupling';
    return REGIME(g.s[0]) + '/' + REGIME(g.s[1]) + ' · ' + rel + ' · decay ' + g.decay.toFixed(3) +
      ' · SO ' + g.s[0].SO.toFixed(1) + '/' + g.s[1].SO.toFixed(1);
  }

  // ---- palettes / rendering ------------------------------------------------
  const LUTN = 1024, TMAX = 160; // trail values 0..TMAX map onto the LUT
  function buildLUTs(g, lut0, lut1) {
    const [A, B, C, D] = U.palettes[g.pal % NPAL];
    const D0 = D.map((d) => d + g.jit * 0.6), D1 = D.map((d) => d + g.jit * 0.6 + g.gap);
    for (let i = 0; i < LUTN; i++) {
      const tone = 1 - Math.exp(-g.k * 0.2 * (i / (LUTN - 1)) * TMAX);
      const c0 = U.cosPalette(0.1 + 0.55 * tone, A, B, C, D0);
      const c1 = U.cosPalette(0.1 + 0.55 * tone, A, B, C, D1);
      const gain = Math.pow(tone, 1.25);
      for (let q = 0; q < 3; q++) {
        lut0[i * 3 + q] = c0[q] * gain * 0.92;
        lut1[i * 3 + q] = c1[q] * gain * 0.92;
      }
    }
  }

  const NAGENTS = 13000;

  function create(env) {
    const canvas = env.canvas, ctx = env.ctx, rng = env.rng;
    let W = env.width, H = env.height;
    let GW, GH, core, off, offCtx, img, px32;
    const lut0 = new Float32Array(LUTN * 3), lut1 = new Float32Array(LUTN * 3);
    let genome = env.genome;
    let renderGenome = genome;       // palette transitions are LUT rebuilds, cheap
    let pend = null;                 // pointer deposits, in grid coordinates
    let steps = 2, frameCount = 0;
    const smooth = { v: 0 };

    function build(keepWorld) {
      const oldCore = core;
      const gw = 480;
      GW = gw; GH = clamp(Math.round(gw * H / W), 200, 340);
      core = makeCore(GW, GH, NAGENTS, rng);
      core.setTarget(genome, true);
      core.seed(rng() < 0.5);
      if (keepWorld && oldCore) {
        // carry the agents over by relative position; trails restart (they re-form in a second)
        for (let i = 0; i < NAGENTS; i++) {
          core.ax[i] = oldCore.ax[i] / oldCore.GW * GW;
          core.ay[i] = oldCore.ay[i] / oldCore.GH * GH;
          core.ah[i] = oldCore.ah[i];
        }
      }
      off = document.createElement('canvas');
      off.width = GW; off.height = GH;
      offCtx = off.getContext('2d');
      img = offCtx.createImageData(GW, GH);
      px32 = img.data;
      buildLUTs(genome, lut0, lut1);
      ctx.fillStyle = '#05070a'; ctx.fillRect(0, 0, W, H);
    }
    build(false);
    // prewarm so the first frame already shows structure
    for (let i = 0; i < 60; i++) core.step();

    function render() {
      const a = core.t0, b = core.t1, n = GW * GH, d = px32;
      const sc = (LUTN - 1) / TMAX, top = LUTN - 1;
      const l0 = lut0, l1 = lut1;
      let j = 0;
      // interleaved-gradient dither, +-0.5 level
      for (let i = 0; i < n; i++, j += 4) {
        let i0 = (a[i] * sc) | 0, i1 = (b[i] * sc) | 0;
        if (i0 > top) i0 = top; if (i1 > top) i1 = top;
        i0 *= 3; i1 *= 3;
        const x = i % GW, y = (i / GW) | 0;
        const dith = (((52.9829189 * ((0.06711056 * x + 0.00583715 * y) % 1)) % 1) - 0.5);
        let r = l0[i0] + l1[i1] + dith + 3, g = l0[i0 + 1] + l1[i1 + 1] + dith + 5, bl = l0[i0 + 2] + l1[i1 + 2] + dith + 9;
        d[j] = r > 255 ? 255 : r < 0 ? 0 : r;
        d[j + 1] = g > 255 ? 255 : g < 0 ? 0 : g;
        d[j + 2] = bl > 255 ? 255 : bl < 0 ? 0 : bl;
        d[j + 3] = 255;
      }
      offCtx.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(off, 0, 0, W, H);
    }

    const inst = {
      frame(dt, t) {
        core.blend(0.03);
        if (pend) { for (let i = 0; i < pend.length; i += 2) core.burst(pend[i], pend[i + 1], 24); pend = null; }
        // adaptive: one step if the machine is struggling
        const t0 = performance.now();
        for (let s = 0; s < steps; s++) core.step();
        const cost = performance.now() - t0;
        smooth.v += (cost - smooth.v) * 0.1;
        if ((++frameCount & 31) === 0) steps = smooth.v > 9 ? 1 : 2;
        render();
      },
      resize(w, h) {
        W = w; H = h;
        build(true);
        for (let i = 0; i < 40; i++) core.step();
      },
      setGenome(g) {
        genome = g;
        core.setTarget(g, false);       // physics blend over ~1 s; agents and trails stay
        core.assignSpecies();
        buildLUTs(g, lut0, lut1);
      },
      reset() {
        core.setTarget(genome, true);
        core.seed(rng() < 0.5);
        for (let i = 0; i < 40; i++) core.step();
      },
      pointer(x, y, type) {
        if (type === 'up') return;
        pend = pend || [];
        if (pend.length > 16) return;
        pend.push(x / W * GW, y / H * GH);
      },
      destroy() { core = null; off = null; img = null; px32 = null; },
    };
    return inst;
  }

  LifeLab.register({
    id: 'mycelium',
    title: 'Mycelium',
    tagline: 'two slime molds, one hungry, one wary',
    about:
      '<p>Twelve thousand agents wander a trail field, following Jeff Jones\'s 2010 model of the slime mold ' +
      '<em>Physarum polycephalum</em>. Each step an agent samples the field at three points ahead of it, turns toward the ' +
      'strongest, steps forward and lays down more trail; the field is then blurred and decays. Nothing is told to build ' +
      'a network: veins appear because agents reinforce the paths they walk. Sense angle against turn angle decides the ' +
      'regime: roughly equal gives clean minimising veins, a larger turn than sense gives coral branching.</p>' +
      '<p>The twist is a second species with its own trail and a trophic matrix. Each species senses a weighted sum of ' +
      'both trails: its own with weight 1, the other\'s with a signed weight from the genome. Positive means pursuit, ' +
      'negative means avoidance. An asymmetric pair, one chasing and one fleeing, produces braided, competing vein ' +
      'systems that keep rearranging as the chaser overruns territory the other abandons.</p>' +
      '<p>Watch for filaments of one colour threading through the other, and for the front where a chaser\'s ' +
      'network pushes a fleeing one into islands. Touch the world to drop a burst of food for both. Mutating a genome ' +
      'keeps the agents and trails alive and bends the physics over about a second.</p>',
    kind: '2d',
    randomGenome, mutate, crossover, summarize, create,
  });
})();
