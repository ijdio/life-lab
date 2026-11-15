/* Primordium: particle life with an asymmetric attraction matrix. See docs/contract.md. */
(function () {
  'use strict';
  const U = LifeLab.util;
  const BETA = 0.3;
  const GENS = ['snakes', 'cells', 'chaos'];
  const R = { half: [0.02, 0.08], ff: [18, 45], rmax: [0.045, 0.07], palJit: [-0.1, 0.1] };
  const rround = (v, d) => { const k = Math.pow(10, d); return Math.round(v * k) / k; };
  const unif = (rng, a, b) => a + (b - a) * rng();
  const cl = (v) => U.clamp(v, -1, 1);

  // ---------- matrix generators ----------
  function genMatrix(kind, K, rng) {
    const m = [];
    for (let i = 0; i < K; i++) { m.push(new Array(K).fill(0)); }
    if (kind === 'snakes') {
      for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) m[i][j] = rng() < 0.4 ? (rng() - 0.5) * 0.4 : 0;
      for (let i = 0; i < K; i++) {
        const nx = (i + 1) % K;
        m[i][i] = unif(rng, 0.2, 0.7);
        m[i][nx] = unif(rng, 0.6, 1);       // i chases i+1
        m[nx][i] = unif(rng, -0.8, -0.3);   // i+1 flees i
      }
    } else if (kind === 'cells') {
      for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) m[i][j] = unif(rng, -0.35, 0.05);
      for (let i = 0; i < K; i++) {
        m[i][i] = unif(rng, 0.6, 1);
        m[i][(i + 1) % K] = unif(rng, 0.2, 0.6);
        m[(i + 1) % K][i] = unif(rng, -0.3, 0.15);
      }
    } else {
      for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) m[i][j] = rng() < 0.2 ? 0 : unif(rng, -1, 1);
    }
    for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) m[i][j] = rround(cl(m[i][j]), 3);
    return m;
  }

  // ---------- simulation core (shared by the live world and the viability warm-up) ----------
  function makeCore(N, W, H, rmaxRel, K, rng) {
    const c = {
      n: N, W, H, K, rmax: rmaxRel * Math.min(W, H),
      x: new Float32Array(N), y: new Float32Array(N), vx: new Float32Array(N), vy: new Float32Array(N),
      ty: new Uint8Array(N), cid: new Int32Array(N), order: new Int32Array(N),
      fx: new Float32Array(N), fy: new Float32Array(N),
      gx: 3, gy: 3, start: new Int32Array(10), mat: new Float32Array(K * K),
      half: 0.04, ff: 30, px: -1, py: -1, pdown: false,
    };
    for (let i = 0; i < N; i++) { c.x[i] = rng() * W; c.y[i] = rng() * H; c.ty[i] = (rng() * K) | 0; }
    setGrid(c);
    return c;
  }
  function setGrid(c) {
    c.gx = Math.max(3, Math.floor(c.W / c.rmax)); c.gy = Math.max(3, Math.floor(c.H / c.rmax));
    c.start = new Int32Array(c.gx * c.gy + 1);
  }
  function setMatrix(c, m) {
    const K = c.K;
    for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) c.mat[i * K + j] = m[i % m.length][j % m.length];
  }
  function stepCore(c, dt) {
    const { n, x, y, vx, vy, ty, cid, order, fx, fy, W, H, K, mat, rmax, gx, gy, start } = c;
    const cw = W / gx, ch = H / gy, hw = W * 0.5, hh = H * 0.5, inv = 1 / rmax;
    start.fill(0);
    for (let i = 0; i < n; i++) {
      let cx = (x[i] / cw) | 0, cy = (y[i] / ch) | 0;
      if (cx >= gx) cx = gx - 1; if (cy >= gy) cy = gy - 1;
      const id = cy * gx + cx; cid[i] = id; start[id + 1]++;
    }
    for (let i = 0; i < gx * gy; i++) start[i + 1] += start[i];
    // counting-sort fill (use fx as scratch of positions would clash; use a small cursor via vy trick avoided)
    const cur = c.cur || (c.cur = new Int32Array(gx * gy));
    if (cur.length !== gx * gy) c.cur = new Int32Array(gx * gy);
    const cc = c.cur;
    for (let i = 0; i < gx * gy; i++) cc[i] = start[i];
    for (let i = 0; i < n; i++) order[cc[cid[i]]++] = i;
    const r2max = rmax * rmax;
    for (let i = 0; i < n; i++) {
      const xi = x[i], yi = y[i], row = ty[i] * K;
      const cx = cid[i] % gx, cy = (cid[i] / gx) | 0;
      let ax = 0, ay = 0;
      for (let oy = -1; oy <= 1; oy++) {
        const yy = (cy + oy + gy) % gy;
        for (let ox = -1; ox <= 1; ox++) {
          const id = yy * gx + (cx + ox + gx) % gx;
          for (let p = start[id], e = start[id + 1]; p < e; p++) {
            const j = order[p];
            if (j === i) continue;
            let dx = x[j] - xi, dy = y[j] - yi;
            if (dx > hw) dx -= W; else if (dx < -hw) dx += W;
            if (dy > hh) dy -= H; else if (dy < -hh) dy += H;
            const d2 = dx * dx + dy * dy;
            if (d2 >= r2max || d2 < 1e-6) continue;
            const d = Math.sqrt(d2), r = d * inv;
            let f;
            if (r < BETA) f = r / BETA - 1;
            else { const t = Math.abs(2 * r - 1 - BETA) / (1 - BETA); f = mat[row + ty[j]] * (1 - t); }
            f /= d;
            ax += dx * f; ay += dy * f;
          }
        }
      }
      fx[i] = ax; fy[i] = ay;
    }
    const fr = Math.pow(0.5, dt / c.half), k = rmax * c.ff * dt;
    const pull = c.pdown ? rmax * 2.5 : 0;
    for (let i = 0; i < n; i++) {
      let nvx = vx[i] * fr + fx[i] * k, nvy = vy[i] * fr + fy[i] * k;
      if (pull) {
        const dx = c.px - x[i], dy = c.py - y[i], d2 = dx * dx + dy * dy;
        if (d2 < pull * pull && d2 > 1) {
          const d = Math.sqrt(d2), s = (1 - d / pull) * rmax * 14 * dt;
          nvx += dx / d * s; nvy += dy / d * s;
        }
      }
      vx[i] = nvx; vy[i] = nvy;
    }
    for (let i = 0; i < n; i++) {
      let nx = x[i] + vx[i] * dt, ny = y[i] + vy[i] * dt;
      if (nx < 0) nx += W; else if (nx >= W) nx -= W;
      if (ny < 0) ny += H; else if (ny >= H) ny -= H;
      x[i] = nx; y[i] = ny;
    }
  }

  // ---------- viability ----------
  // Run a scaled-down copy (same neighbour density, scale-free dynamics) and look at local density statistics.
  function assess(g, rng) {
    const N = 700, area = N * 1024000 / 3000, H = Math.sqrt(area / 1.6), W = H * 1.6;
    const c = makeCore(N, W, H, g.rmax, g.K, rng);
    c.half = g.half; c.ff = g.ff; setMatrix(c, g.m);
    for (let s = 0; s < 120; s++) stepCore(c, 1 / 60);
    let sp = 0, ok = true;
    for (let i = 0; i < N; i++) { sp += Math.hypot(c.vx[i], c.vy[i]); if (!(c.x[i] >= 0)) ok = false; }
    if (!ok) return { score: -9 };
    sp = sp / N / c.rmax;
    const gx = c.gx, gy = c.gy, cnt = new Int32Array(gx * gy);
    for (let i = 0; i < N; i++) cnt[Math.min(gy - 1, (c.y[i] / H * gy) | 0) * gx + Math.min(gx - 1, (c.x[i] / W * gx) | 0)]++;
    let occ = 0, s2 = 0; const mean = N / (gx * gy);
    for (let i = 0; i < cnt.length; i++) { if (cnt[i] > 0) occ++; s2 += (cnt[i] - mean) * (cnt[i] - mean); }
    occ /= cnt.length;
    const cv2 = (s2 / cnt.length) / (mean * mean);
    // uniform mush: cv2 ~ 1/mean, occupied everywhere; blob: tiny occupancy, huge cv2
    const clumpy = cv2 * mean;           // ~1 for Poisson
    let score = 0;
    score += clumpy > 2.5 ? 1 : clumpy / 2.5;           // structured, not uniform
    score += occ < 0.12 ? -1 : (occ > 0.85 ? -0.5 : 0.5);   // not one blob
    score += clumpy > 60 ? -1 : 0;
    score += sp > 0.1 ? 0.5 : -0.5;                        // moving, not frozen crystals
    score += sp > 3 ? -1 : 0;
    return { score, clumpy, occ, sp };
  }

  function sample(rng) {
    const K = 3 + ((rng() * 4) | 0) - (rng() < 0.3 ? 0 : 0);
    const r = rng();
    const kind = r < 0.4 ? 'snakes' : r < 0.75 ? 'cells' : 'chaos';
    return {
      K, kind, m: genMatrix(kind, K, rng),
      half: rround(unif(rng, R.half[0], R.half[1]), 4),
      ff: rround(unif(rng, R.ff[0], R.ff[1]), 1),
      rmax: rround(unif(rng, R.rmax[0], R.rmax[1]), 4),
      pal: (rng() * U.palettes.length) | 0,
      palJit: rround(unif(rng, R.palJit[0], R.palJit[1]), 3),
    };
  }
  function viable(g, rng) { return assess(g, U.mulberry32((rng() * 4294967296) >>> 0)); }

  function randomGenome(rng) {
    let best = null, bs = -1e9;
    for (let t = 0; t < 8; t++) {
      const g = sample(rng), a = viable(g, rng);
      if (a.score > bs) { bs = a.score; best = g; }
      if (a.score >= 2) break;
    }
    return best;
  }

  const clampG = (g) => {
    g.half = U.clamp(g.half, R.half[0], R.half[1]);
    g.ff = U.clamp(g.ff, R.ff[0], R.ff[1]);
    g.rmax = U.clamp(g.rmax, R.rmax[0], R.rmax[1]);
    g.palJit = U.clamp(g.palJit, R.palJit[0], R.palJit[1]);
    return g;
  };

  function mutate(g, rng, amount) {
    if (amount == null) amount = 0.35;
    for (let attempt = 0; attempt < 4; attempt++) {
      const c = JSON.parse(JSON.stringify(g));
      const K = c.K, n = 1 + ((rng() * 3) | 0);
      for (let k = 0; k < n; k++) {
        const w = rng();
        if (w < 0.6) { // nudge a few matrix entries
          const cnt = 2 + ((rng() * 2) | 0);
          for (let e = 0; e < cnt; e++) {
            const i = (rng() * K) | 0, j = (rng() * K) | 0;
            c.m[i][j] = rround(cl(c.m[i][j] + U.gauss(rng) * 0.25 * amount), 3);
          }
        } else if (w < 0.72) c.half = c.half * Math.exp(U.gauss(rng) * 0.1 * amount * Math.log(R.half[1] / R.half[0]));
        else if (w < 0.84) c.ff += U.gauss(rng) * 0.1 * amount * (R.ff[1] - R.ff[0]);
        else if (w < 0.94) c.rmax += U.gauss(rng) * 0.1 * amount * (R.rmax[1] - R.rmax[0]);
        else c.palJit += U.gauss(rng) * 0.1 * amount * (R.palJit[1] - R.palJit[0]);
      }
      clampG(c);
      c.half = rround(c.half, 4); c.ff = rround(c.ff, 1); c.rmax = rround(c.rmax, 4); c.palJit = rround(c.palJit, 3);
      if (attempt === 3 || viable(c, rng).score >= 1) return c;
    }
    return g;
  }

  // ---------- crossover with species alignment ----------
  function feats(m, i) {
    const K = m.length; let rs = 0, cs = 0, rmx = -2, rmn = 2, cmx = -2, cmn = 2;
    for (let j = 0; j < K; j++) {
      if (j === i) continue;
      rs += m[i][j]; cs += m[j][i];
      rmx = Math.max(rmx, m[i][j]); rmn = Math.min(rmn, m[i][j]);
      cmx = Math.max(cmx, m[j][i]); cmn = Math.min(cmn, m[j][i]);
    }
    const d = Math.max(1, K - 1);
    return [m[i][i] * 2, rs / d, cs / d, rmx, rmn, cmx, cmn];
  }
  // returns perm[i] = index of species of B matched to species i of A, or -1
  function align(A, B) {
    const Ka = A.length, Kb = B.length, fa = [], fb = [];
    for (let i = 0; i < Ka; i++) fa.push(feats(A, i));
    for (let j = 0; j < Kb; j++) fb.push(feats(B, j));
    const pairs = [];
    for (let i = 0; i < Ka; i++) for (let j = 0; j < Kb; j++) {
      let d = 0; for (let k = 0; k < 7; k++) d += Math.abs(fa[i][k] - fb[j][k]);
      pairs.push([d, i, j]);
    }
    pairs.sort((p, q) => p[0] - q[0]);
    const perm = new Array(Ka).fill(-1), used = new Array(Kb).fill(false);
    for (const [, i, j] of pairs) if (perm[i] < 0 && !used[j]) { perm[i] = j; used[j] = true; }
    if (Ka === Kb) { // refine with true matrix distance by pairwise swaps
      const dist = () => {
        let s = 0;
        for (let i = 0; i < Ka; i++) for (let j = 0; j < Ka; j++) s += Math.abs(A[i][j] - B[perm[i]][perm[j]]);
        return s;
      };
      let best = dist(), improved = true;
      while (improved) {
        improved = false;
        for (let i = 0; i < Ka; i++) for (let j = i + 1; j < Ka; j++) {
          let t = perm[i]; perm[i] = perm[j]; perm[j] = t;
          const d = dist();
          if (d < best - 1e-9) { best = d; improved = true; } else { t = perm[i]; perm[i] = perm[j]; perm[j] = t; }
        }
      }
    }
    return perm;
  }

  function crossover(a, b, rng) {
    const [base, other] = rng() < 0.5 ? [a, b] : [b, a];
    const K = base.K, perm = align(base.m, other.m);
    const m = [];
    for (let i = 0; i < K; i++) {
      const row = new Array(K), pi = perm[i];
      const roll = rng(), w = 0.3 + 0.4 * rng();
      for (let j = 0; j < K; j++) {
        const pj = perm[j], bv = base.m[i][j];
        const ov = pi >= 0 && pj >= 0 ? other.m[pi][pj] : bv;
        row[j] = rround(roll < 0.4 ? bv : roll < 0.7 ? ov : bv + (ov - bv) * w, 3);
      }
      m.push(row);
    }
    const mix = (k, lg) => {
      const w = 0.3 + 0.4 * rng();
      return lg ? Math.exp(Math.log(a[k]) * (1 - w) + Math.log(b[k]) * w) : a[k] + (b[k] - a[k]) * w;
    };
    const c = {
      K, kind: base.kind, m,
      half: mix('half', true), ff: mix('ff'), rmax: mix('rmax'),
      pal: rng() < 0.5 ? a.pal : b.pal, palJit: mix('palJit'),
    };
    clampG(c);
    return mutate(c, rng, 0.15);
  }

  function summarize(g) {
    return g.K + ' species · ' + g.kind + ' · friction ' + Math.round(g.half * 1000) + ' ms';
  }

  const ABOUT =
    '<p>Particle life descends from Jeffrey Ventrella’s <i>Clusters</i> and Tom Mohr’s modern rewrite. A few ' +
    'thousand particles of K colours repel at very short range and, beyond that, attract or repel according to a K×K ' +
    'matrix: how much species <i>i</i> is drawn to species <i>j</i>. Nothing else is programmed.</p>' +
    '<p>The matrix is not symmetric. If red chases green but green flees red, the forces are not equal and opposite, ' +
    'Newton’s third law is broken locally, and the pair self-propels. Chains of such pairs give crawling snakes; ' +
    'strong self-attraction with a gentle ring partner gives cells with a core and a membrane.</p>' +
    '<p>The matrix <i>is</i> the genome, together with friction, force and range. Breeding first aligns the parents’ ' +
    'species (colour labels are arbitrary), then trades whole rows. Watch for clusters that crawl, chasers that herd ' +
    'others into rings, and trails that make each organism a comet. Hold a finger down to pull particles in.</p>';

  function create(env) {
    const rng = env.rng, ctx = env.ctx;
    let g = env.genome, W = env.width, H = env.height;
    const N = 3000;
    let core = makeCore(N, W, H, g.rmax, g.K, rng);
    let sprites = [], spR = 3;
    const bg = 'rgba(4,5,9,';

    function buildSprites() {
      const P = U.palettes[g.pal % U.palettes.length];
      const D = [P[3][0] + g.palJit, P[3][1] + g.palJit * 0.7, P[3][2] - g.palJit * 0.5];
      spR = U.clamp(Math.min(W, H) / 800 * 2.6, 1.8, 4);
      const size = Math.ceil(spR * 6), mid = size / 2;
      sprites = [];
      for (let t = 0; t < g.K; t++) {
        const col = U.cosPalette(t / g.K, P[0], P[1], P[2], D);
        const cv = document.createElement('canvas'); cv.width = cv.height = size;
        const cx = cv.getContext('2d'), gr = cx.createRadialGradient(mid, mid, 0, mid, mid, mid);
        const mixc = col.map(v => Math.round(v + (255 - v) * 0.08));
        gr.addColorStop(0, 'rgba(' + mixc + ',0.42)');
        gr.addColorStop(0.25, 'rgba(' + col + ',0.26)');
        gr.addColorStop(0.6, 'rgba(' + col + ',0.1)');
        gr.addColorStop(1, 'rgba(' + col + ',0)');
        cx.fillStyle = gr; cx.fillRect(0, 0, size, size);
        sprites.push(cv);
      }
    }
    function apply() {
      core.rmax = g.rmax * Math.min(W, H); setGrid(core);
      core.half = g.half; core.ff = g.ff;
      if (core.K !== g.K) { // remap types mod K
        core.K = g.K; core.mat = new Float32Array(g.K * g.K);
        for (let i = 0; i < N; i++) core.ty[i] = core.ty[i] % g.K;
      }
      setMatrix(core, g.m);
      buildSprites();
    }
    apply();
    ctx.fillStyle = 'rgb(4,5,9)'; ctx.fillRect(0, 0, W, H);

    function reset() {
      for (let i = 0; i < N; i++) {
        core.x[i] = rng() * W; core.y[i] = rng() * H; core.vx[i] = 0; core.vy[i] = 0; core.ty[i] = (rng() * g.K) | 0;
      }
    }

    return {
      frame(dt) {
        dt = Math.min(dt, 1 / 30);
        stepCore(core, dt);
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = bg + '0.2)'; ctx.fillRect(0, 0, W, H);
        ctx.globalCompositeOperation = 'lighter';
        const sz = sprites[0].width, h = sz / 2, x = core.x, y = core.y, ty = core.ty;
        for (let i = 0; i < N; i++) ctx.drawImage(sprites[ty[i]], x[i] - h, y[i] - h);
        ctx.globalCompositeOperation = 'source-over';
      },
      resize(w, h) {
        const sx = w / W, sy = h / H; W = w; H = h;
        for (let i = 0; i < N; i++) { core.x[i] *= sx; core.y[i] *= sy; }
        core.W = W; core.H = H; apply();
        ctx.fillStyle = 'rgb(4,5,9)'; ctx.fillRect(0, 0, W, H);
      },
      setGenome(ng) { g = ng; apply(); },
      reset,
      pointer(x, y, type) {
        core.px = x; core.py = y;
        core.pdown = type !== 'up';
      },
      destroy() { core = null; sprites = []; },
    };
  }

  LifeLab.register({
    id: 'primordium', title: 'Primordium', tagline: 'particle life: the matrix is the genome',
    about: ABOUT, kind: '2d',
    randomGenome, mutate, crossover, summarize, create,
  });
})();
