/* Lagoon: Lenia (Bert Chan) on a half-resolution float field, with a slow spatial "climate"
   that shifts the growth function's mu and sigma across the screen. WebGL2. */
(function () {
  'use strict';
  const U = LifeLab.util, GK = LifeLab.glkit;
  const KS = 27, KH = 13;          // kernel texture is always 27x27, radius R <= 13 lives inside it
  const MAXBLOB = 8;

  // ---------------- genome ----------------
  const RANGE = { R: [8, 13], T: [6, 14], mu: [0.10, 0.35], amp: [0, 0.25], scale: [0.4, 2.2], speed: [0.002, 0.02] };
  const RATIO = [1 / 12, 1 / 6];

  function normalize(g) {
    g.R = U.clamp(Math.round(g.R), 8, 13);
    g.T = U.clamp(Math.round(g.T), 6, 14);
    g.mu = U.clamp(g.mu, RANGE.mu[0], RANGE.mu[1]);
    g.sigma = g.mu * U.clamp(g.sigma / g.mu, RATIO[0], RATIO[1]);
    g.beta = g.beta.slice(0, 3).map((b) => U.clamp(b, 0.12, 1));
    if (!g.beta.length) g.beta = [1];
    const c = g.climate;
    c.amp = U.clamp(c.amp, RANGE.amp[0], RANGE.amp[1]);
    c.scale = U.clamp(c.scale, RANGE.scale[0], RANGE.scale[1]);
    c.speed = U.clamp(c.speed, RANGE.speed[0], RANGE.speed[1]);
    g.palette.i = U.clamp(Math.round(g.palette.i), 0, U.palettes.length - 1);
    g.palette.jit = g.palette.jit.map((j) => U.clamp(j, -0.12, 0.12));
    return g;
  }
  const round = (v, n) => +v.toFixed(n);
  function tidy(g) {
    g.mu = round(g.mu, 4); g.sigma = round(g.sigma, 5);
    g.beta = g.beta.map((b) => round(b, 3));
    g.climate.amp = round(g.climate.amp, 3); g.climate.scale = round(g.climate.scale, 3);
    g.climate.speed = round(g.climate.speed, 4);
    g.palette.jit = g.palette.jit.map((j) => round(j, 3));
    return g;
  }
  const clone = (g) => JSON.parse(JSON.stringify(g));

  function randomGenome(rng) {
    const f = rng();
    let R, T, mu, ratio, beta;
    if (f < 0.5) {             // Orbium neighbourhood, widened a little: living cell-like colonies
      R = 10 + ((rng() * 4) | 0); T = 8 + ((rng() * 5) | 0);
      mu = U.clamp(0.15 + U.gauss(rng) * 0.015, 0.12, 0.19);
      ratio = U.lerp(0.14, 0.167, rng()); beta = [1];
    } else {                   // slightly higher mu needs a broader growth window to survive
      R = 10 + ((rng() * 4) | 0); T = 8 + ((rng() * 5) | 0);
      mu = U.lerp(0.165, 0.21, rng()); ratio = U.lerp(0.15, 1 / 6, rng());
      beta = rng() < 0.85 ? [1] : [1, U.lerp(0.5, 0.9, rng())];
    }
    return tidy(normalize({
      R, T, mu, sigma: mu * ratio, beta,
      climate: { amp: U.lerp(0.08, 0.18, rng()), scale: U.lerp(0.6, 1.5, rng()), speed: U.lerp(0.004, 0.014, rng()) },
      palette: { i: (rng() * U.palettes.length) | 0, jit: [0, 0, 0].map(() => (rng() - 0.5) * 0.12) },
    }));
  }

  // each gene: nudge(g, rng, k) where k = sd scale (fraction of range)
  const GENES = {
    R: (g, r, k) => { g.R += U.gauss(r) * Math.max(0.7, k * 5); },
    T: (g, r, k) => { g.T += U.gauss(r) * Math.max(0.7, k * 8); },
    mu: (g, r, k) => { const q = g.sigma / g.mu; g.mu += U.gauss(r) * k * 0.25; g.sigma = g.mu * q; },
    ratio: (g, r, k) => { g.sigma = g.mu * (g.sigma / g.mu + U.gauss(r) * k * (RATIO[1] - RATIO[0])); },
    beta: (g, r, k) => {
      if (r() < k * 0.6 && g.beta.length < 3) g.beta.push(U.lerp(0.4, 0.9, r()));
      else if (r() < k * 0.4 && g.beta.length > 1) g.beta.pop();
      else { const i = (r() * g.beta.length) | 0; g.beta[i] += U.gauss(r) * k * 1.2; }
    },
    amp: (g, r, k) => { g.climate.amp += U.gauss(r) * k * 0.25; },
    scale: (g, r, k) => { g.climate.scale += U.gauss(r) * k * 1.8; },
    speed: (g, r, k) => { g.climate.speed += U.gauss(r) * k * 0.018; },
    pal: (g, r, k) => {
      if (r() < k * 0.8) g.palette.i = (r() * U.palettes.length) | 0;
      else { const c = (r() * 3) | 0; g.palette.jit[c] += U.gauss(r) * k * 0.5; }
    },
  };
  const GENE_KEYS = Object.keys(GENES);

  function mutate(g, rng, amount) {
    if (amount == null) amount = 0.35;
    const c = clone(g);
    const k = 0.3 * U.clamp(amount, 0.02, 1);   // sd as a fraction of range: 0.1 at amount 0.35
    const n = 1 + ((rng() * 3) | 0);
    const keys = GENE_KEYS.slice();
    for (let i = 0; i < n; i++) GENES[keys.splice((rng() * keys.length) | 0, 1)[0]](c, rng, k);
    return tidy(normalize(c));
  }
  function crossover(a, b, rng) {
    const p = () => (rng() < 0.5 ? a : b);
    const c = clone(p());
    c.R = p().R; c.T = p().T;
    const m = p(); c.mu = m.mu; c.sigma = m.mu * (p().sigma / p().mu);
    c.beta = clone(p().beta);
    c.climate = { amp: p().climate.amp, scale: p().climate.scale, speed: p().climate.speed };
    const pl = p(); c.palette = clone(pl.palette);
    return mutate(normalize(c), rng, 0.15);
  }
  function summarize(g) {
    return 'R' + g.R + ' T' + g.T + ' μ' + g.mu.toFixed(3) + ' σ' + g.sigma.toFixed(4) +
      ' β[' + g.beta.map((b) => +b.toFixed(2)).join(',') + '] · climate ±' + Math.round(g.climate.amp * 100) + '%';
  }

  // kernel: multi-ring shell over exponential core, normalized to sum 1
  function buildKernel(R, beta, out) {
    out.fill(0);
    const B = beta.length;
    let sum = 0;
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      const r = Math.hypot(x, y) / R;
      if (r <= 0 || r >= 1) continue;
      const br = r * B, i = Math.min(B - 1, Math.floor(br)), f = br - i;
      if (f <= 0 || f >= 1) continue;
      const w = beta[i] * Math.exp(4 - 4 / (4 * f * (1 - f)));
      out[(y + KH) * KS + x + KH] = w; sum += w;
    }
    for (let i = 0; i < out.length; i++) { out[i] /= sum; if (out[i] < 2e-6) out[i] = 0; }
  }

  // ---------------- shaders ----------------
  const HEAD = '#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D;\n';

  const STEP_FS = HEAD + `
  in vec2 uv; out vec4 o;
  uniform sampler2D uA, uK, uC;
  uniform ivec2 uSize; uniform int uR;
  uniform float uMu, uSigma, uDt, uAmp, uScale, uAspect; uniform vec2 uDrift;
  void main(){
    ivec2 p = ivec2(gl_FragCoord.xy);
    float sum = 0.0;
    for (int dy = -13; dy <= 13; dy++) {
      if (dy < -uR || dy > uR) continue;
      for (int dx = -13; dx <= 13; dx++) {
        if (dx < -uR || dx > uR) continue;
        float w = texelFetch(uK, ivec2(dx + 13, dy + 13), 0).r;
        if (w <= 0.0) continue;
        ivec2 q = (p + ivec2(dx, dy) + uSize) % uSize;
        sum += w * texelFetch(uA, q, 0).r;
      }
    }
    vec2 cuv = (gl_FragCoord.xy / vec2(uSize)) * vec2(uAspect, 1.0) * uScale + uDrift;
    vec2 c = texture(uC, cuv).rg * 2.0 - 1.0;
    float mu = uMu * (1.0 + uAmp * c.r);
    float sg = uSigma * (1.0 + 0.7 * uAmp * c.g);
    float d = sum - mu;
    float G = 2.0 * exp(-(d * d) / (2.0 * sg * sg)) - 1.0;
    float a = texelFetch(uA, p, 0).r;
    o = vec4(clamp(a + uDt * G, 0.0, 1.0), G, 0.0, 1.0);
  }`;

  const SPLAT_FS = HEAD + `
  in vec2 uv; out vec4 o;
  uniform sampler2D uA; uniform ivec2 uSize; uniform int uN; uniform vec4 uB[${MAXBLOB}];
  uniform float uNoise, uSeed;
  float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21) + uSeed); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  void main(){
    ivec2 ip = ivec2(gl_FragCoord.xy);
    vec4 s = texelFetch(uA, ip, 0);
    vec2 p = gl_FragCoord.xy;
    float a = s.r;
    for (int i = 0; i < ${MAXBLOB}; i++) {
      if (i >= uN) break;
      vec2 d = p - uB[i].xy; d -= vec2(uSize) * floor(d / vec2(uSize) + 0.5);
      float r = length(d) / uB[i].z;
      if (r < 1.0) {
        float n = mix(1.0, 0.3 + 0.7 * hash(floor(p / 2.0) + float(i) * 17.0), uNoise);
        a = max(a, uB[i].w * exp(-4.5 * r * r) * n);
      }
    }
    o = vec4(a, s.g, 0.0, 1.0);
  }`;

  const REDUCE_FS = HEAD + `
  in vec2 uv; out vec4 o;
  uniform sampler2D uT; uniform ivec2 uSize; uniform float uGain;
  void main(){
    vec2 b0 = floor(gl_FragCoord.xy) * vec2(uSize) / 64.0;
    vec2 bs = vec2(uSize) / 256.0;
    float s = 0.0;
    for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
      ivec2 q = min(ivec2(b0 + (vec2(i, j) + 0.5) * bs), uSize - 1);
      s += texelFetch(uT, q, 0).r;
    }
    o = vec4(clamp(s / 16.0 * uGain, 0.0, 1.0), 0.0, 0.0, 1.0);
  }`;

  const RENDER_FS = HEAD + `
  in vec2 uv; out vec4 o;
  uniform sampler2D uA, uC;
  uniform vec2 uSimSize; uniform float uAspect, uScale, uAmp, uHue; uniform vec2 uDrift;
  uniform vec3 uPA, uPB, uPC, uPD;
  vec3 pal(float t){ return uPA + uPB * cos(6.28318 * (uPC * t + uPD)); }
  void main(){
    vec2 e = 1.0 / uSimSize;
    vec2 g = texture(uA, uv).rg;
    float a = g.r, G = g.g;
    // relief from the gradient of A
    float gx = texture(uA, uv + vec2(e.x, 0.0)).r - texture(uA, uv - vec2(e.x, 0.0)).r;
    float gy = texture(uA, uv + vec2(0.0, e.y)).r - texture(uA, uv - vec2(0.0, e.y)).r;
    vec3 n = normalize(vec3(-gx * 2.2, -gy * 2.2, 1.0));
    vec3 L = normalize(vec3(-0.45, 0.55, 0.7));
    float lam = clamp(dot(n, L), 0.0, 1.0);
    float rim = pow(1.0 - n.z, 1.5);
    // soft glow: two rings of taps
    float gl = 0.0;
    for (int i = 0; i < 8; i++) {
      float ang = float(i) * 0.785398;
      vec2 d = vec2(cos(ang), sin(ang)) * e;
      gl += texture(uA, uv + d * 3.0).r + texture(uA, uv + d * 8.0).r * 0.8;
    }
    gl /= 14.4;
    float t = uHue + 0.4 * a + 0.12 * G;
    vec3 col = pal(t) * (pow(a, 0.75) * 1.7) * (0.5 + 0.85 * lam);
    col += pal(t + 0.12) * rim * a * 0.9;
    col += pal(uHue + 0.3) * gl * 1.3;
    float nearA = clamp(a + gl * 3.0, 0.0, 1.0);
    col += vec3(0.85, 0.42, 0.14) * pow(max(G, 0.0), 1.5) * 0.22 * (0.25 + a);
    col += vec3(0.04, 0.17, 0.42) * max(-G, 0.0) * 0.12 * nearA;
    vec2 cuv = uv * vec2(uAspect, 1.0) * uScale + uDrift;
    vec2 c = texture(uC, cuv).rg;
    vec3 ground = vec3(0.007, 0.010, 0.020) + 0.03 * pal(uHue + 0.3 * c.r + 0.2) * (0.5 + 0.5 * c.g) * (0.4 + 3.0 * uAmp);
    col += ground;
    col = 1.0 - exp(-1.5 * col);
    float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    col += (ign - 0.5) / 255.0;
    o = vec4(col, 1.0);
  }`;

  // smooth periodic value noise, 4x4 lattice, 64x64 texels, two channels (mu, sigma modulation)
  function climateData(rng) {
    const N = 64, L = 4;
    const lat = [new Float32Array(L * L), new Float32Array(L * L)];
    for (const l of lat) for (let i = 0; i < l.length; i++) l[i] = rng();
    const out = new Uint8Array(N * N * 4);
    const sm = (x) => x * x * (3 - 2 * x);
    for (let ch = 0; ch < 2; ch++) {
      const l = lat[ch], vals = new Float32Array(N * N);
      let lo = 1e9, hi = -1e9;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const fx = x / N * L, fy = y / N * L;
        const ix = Math.floor(fx), iy = Math.floor(fy), tx = sm(fx - ix), ty = sm(fy - iy);
        const a = l[(iy % L) * L + (ix % L)], b = l[(iy % L) * L + ((ix + 1) % L)];
        const c = l[((iy + 1) % L) * L + (ix % L)], d = l[((iy + 1) % L) * L + ((ix + 1) % L)];
        const v = U.lerp(U.lerp(a, b, tx), U.lerp(c, d, tx), ty);
        vals[y * N + x] = v; if (v < lo) lo = v; if (v > hi) hi = v;
      }
      for (let i = 0; i < N * N; i++) out[i * 4 + ch] = Math.round(255 * (vals[i] - lo) / (hi - lo || 1));
    }
    for (let i = 0; i < N * N; i++) out[i * 4 + 3] = 255;
    return out;
  }

  // ---------------- instance ----------------
  function create(env) {
    const gl = env.ctx, rng = env.rng;
    let genome = clone(env.genome);
    let W = env.width, H = env.height;
    const draw = GK.fullQuad(gl);
    const prog = {
      step: GK.compile(gl, GK.QUAD_VS, STEP_FS), splat: GK.compile(gl, GK.QUAD_VS, SPLAT_FS),
      reduce: GK.compile(gl, GK.QUAD_VS, REDUCE_FS), render: GK.compile(gl, GK.QUAD_VS, RENDER_FS),
    };
    const locs = new Map();
    const L = (p, n) => {
      let m = locs.get(p); if (!m) { m = {}; locs.set(p, m); }
      return n in m ? m[n] : (m[n] = gl.getUniformLocation(p, n));
    };
    const fmt8 = { internal: gl.RGBA8, type: gl.UNSIGNED_BYTE };

    // kernel texture (R32F, texelFetch only)
    const kernData = new Float32Array(KS * KS);
    const kernTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, kernTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, KS, KS, 0, gl.RED, gl.FLOAT, kernData);
    function uploadKernel() {
      buildKernel(genome.R, genome.beta, kernData);
      gl.bindTexture(gl.TEXTURE_2D, kernTex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, KS, KS, gl.RED, gl.FLOAT, kernData);
    }
    // climate texture
    const climTex = GK.makeTex(gl, 64, 64, fmt8, true);
    gl.bindTexture(gl.TEXTURE_2D, climTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 64, 64, gl.RGBA, gl.UNSIGNED_BYTE, climateData(rng));
    // reduce target
    const rTex = GK.makeTex(gl, 64, 64, fmt8, false);
    const rFb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, rFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, rTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const rBuf = new Uint8Array(64 * 64 * 4);

    let pp = null, sw = 0, sh = 0;
    function simSize() {
      const asp = W / H;
      let w, h;
      if (asp >= 1.6) { w = 640; h = Math.round(640 / asp); } else { h = 400; w = Math.round(400 * asp); }
      return [Math.max(64, w), Math.max(64, h)];
    }
    function allocSim() {
      [sw, sh] = simSize();
      if (pp) pp.dispose();
      pp = GK.pingPong(gl, sw, sh, { linear: true });
    }
    allocSim();

    const blobs = new Float32Array(MAXBLOB * 4);
    let nb = 0, seedCtr = 0;
    const queue = []; // pending blobs [x,y,r,amp,noise]
    function qBlob(x, y, r, a, noise) { queue.push([x, y, r, a, noise]); }
    function flushBlobs() {
      while (queue.length) {
        let noise = queue[0][4]; nb = 0;
        while (queue.length && nb < MAXBLOB && queue[0][4] === noise) {
          const q = queue.shift(); blobs.set(q.slice(0, 4), nb * 4); nb++;
        }
        gl.bindFramebuffer(gl.FRAMEBUFFER, pp.write.fb);
        gl.viewport(0, 0, sw, sh);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pp.read.tex);
        gl.useProgram(prog.splat);
        gl.uniform1i(L(prog.splat, 'uA'), 0);
        gl.uniform2i(L(prog.splat, 'uSize'), sw, sh);
        gl.uniform1i(L(prog.splat, 'uN'), nb);
        gl.uniform4fv(L(prog.splat, 'uB'), blobs);
        gl.uniform1f(L(prog.splat, 'uNoise'), noise);
        gl.uniform1f(L(prog.splat, 'uSeed'), (seedCtr++ * 0.137) % 1);
        draw(prog.splat);
        pp.swap();
      }
    }
    function clearField() {
      gl.clearColor(0, 0, 0, 1);
      for (const o of [pp.read, pp.write]) { gl.bindFramebuffer(gl.FRAMEBUFFER, o.fb); gl.clear(gl.COLOR_BUFFER_BIT); }
    }
    function seedBlobs(n) {
      for (let i = 0; i < n; i++) {
        qBlob(rng() * sw, rng() * sh, genome.R * U.lerp(1.4, 2.4, rng()), U.lerp(0.3, 1, rng()), 1);
      }
    }
    const fullCount = () => U.clamp(Math.round(sw * sh / 9000), 8, 30);
    function reset() { clearField(); seedBlobs(fullCount()); flushBlobs(); }
    uploadKernel();
    reset();

    let monT = 0, stepBudget = 3, emaDt = 1 / 60;
    function monitor() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, rFb);
      gl.viewport(0, 0, 64, 64);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pp.read.tex);
      gl.useProgram(prog.reduce);
      gl.uniform1i(L(prog.reduce, 'uT'), 0);
      gl.uniform2i(L(prog.reduce, 'uSize'), sw, sh);
      gl.uniform1f(L(prog.reduce, 'uGain'), 8);
      draw(prog.reduce);
      gl.readPixels(0, 0, 64, 64, gl.RGBA, gl.UNSIGNED_BYTE, rBuf);
      let s = 0;
      for (let i = 0; i < rBuf.length; i += 4) s += rBuf[i];
      const mean = s / 4096 / 255 / 8;
      if (mean > 0.55) { clearField(); seedBlobs(fullCount()); }
      else if (mean < 0.03) seedBlobs(Math.max(4, fullCount() >> 1));
    }

    function frame(dt, t) {
      emaDt += (dt - emaDt) * 0.05;
      flushBlobs();
      monT += dt;
      if (monT > 2) { monT = 0; monitor(); flushBlobs(); }
      const g = genome, c = g.climate;
      const want = g.T <= 7 ? 1 : g.T <= 11 ? 2 : 3;
      const steps = emaDt > 0.026 ? 1 : Math.min(want, stepBudget);
      const asp = W / H;
      const dx = c.speed * t * 0.8, dy = c.speed * t * 0.37;
      gl.viewport(0, 0, sw, sh);
      gl.useProgram(prog.step);
      gl.uniform1i(L(prog.step, 'uA'), 0); gl.uniform1i(L(prog.step, 'uK'), 1); gl.uniform1i(L(prog.step, 'uC'), 2);
      gl.uniform2i(L(prog.step, 'uSize'), sw, sh);
      gl.uniform1i(L(prog.step, 'uR'), g.R);
      gl.uniform1f(L(prog.step, 'uMu'), g.mu); gl.uniform1f(L(prog.step, 'uSigma'), g.sigma);
      gl.uniform1f(L(prog.step, 'uDt'), 1 / g.T);
      gl.uniform1f(L(prog.step, 'uAmp'), c.amp); gl.uniform1f(L(prog.step, 'uScale'), c.scale);
      gl.uniform1f(L(prog.step, 'uAspect'), asp); gl.uniform2f(L(prog.step, 'uDrift'), dx, dy);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, kernTex);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, climTex);
      for (let i = 0; i < steps; i++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, pp.write.fb);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pp.read.tex);
        draw(prog.step);
        pp.swap();
      }
      // render
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      gl.useProgram(prog.render);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pp.read.tex);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, climTex);
      gl.uniform1i(L(prog.render, 'uA'), 0); gl.uniform1i(L(prog.render, 'uC'), 2);
      gl.uniform2f(L(prog.render, 'uSimSize'), sw, sh);
      gl.uniform1f(L(prog.render, 'uAspect'), asp); gl.uniform1f(L(prog.render, 'uScale'), c.scale);
      gl.uniform1f(L(prog.render, 'uAmp'), c.amp); gl.uniform2f(L(prog.render, 'uDrift'), dx, dy);
      const P = U.palettes[g.palette.i], jt = g.palette.jit;
      gl.uniform3f(L(prog.render, 'uPA'), P[0][0], P[0][1], P[0][2]);
      gl.uniform3f(L(prog.render, 'uPB'), P[1][0], P[1][1], P[1][2]);
      gl.uniform3f(L(prog.render, 'uPC'), P[2][0], P[2][1], P[2][2]);
      gl.uniform3f(L(prog.render, 'uPD'), P[3][0] + jt[0], P[3][1] + jt[1], P[3][2] + jt[2]);
      gl.uniform1f(L(prog.render, 'uHue'), 0.05 * Math.sin(t * 0.05));
      draw(prog.render);
    }

    return {
      frame,
      resize(w, h) { W = w; H = h; allocSim(); reset(); },
      setGenome(ng) {
        genome = clone(ng);
        uploadKernel();
        seedBlobs(2); flushBlobs();
      },
      reset,
      pointer(x, y, type) {
        if (type === 'up') return;
        qBlob(x / W * sw, (1 - y / H) * sh, genome.R * 1.3, 0.9, 0.4);
        if (queue.length > 64) queue.splice(0, queue.length - 64);
      },
      destroy() {
        pp.dispose();
        gl.deleteTexture(kernTex); gl.deleteTexture(climTex); gl.deleteTexture(rTex); gl.deleteFramebuffer(rFb);
        for (const k in prog) gl.deleteProgram(prog[k]);
      },
    };
  }

  LifeLab.register({
    id: 'lagoon',
    title: 'Lagoon',
    tagline: 'continuous life with a climate',
    kind: 'webgl2',
    about:
      '<p>This is <b>Lenia</b>, Bert Chan’s continuous cellular automaton. Each cell holds a real number A between 0 and 1. ' +
      'Every step the field is convolved with a smooth ring-shaped kernel (an exponential-core shell of radius R, here up to three rings), ' +
      'and the result U is fed through a Gaussian growth function G(U) = 2·exp(−(U−μ)²/2σ²) − 1. ' +
      'A grows where the neighbourhood is “just right” and shrinks elsewhere: A ← clamp(A + G/T). ' +
      'Nothing is scripted; the gliders, rotating rings and dividing blobs are what that one rule produces.</p>' +
      '<p><b>The twist is a climate.</b> A slow, smooth noise field drifts across the world and nudges μ and σ by a few percent from place to place. ' +
      'Lenia species live in very narrow parameter windows, so a creature that thrives in one region starves, splits or turns into something else when the ' +
      'current carries it into another. The pool never settles on one species. The faint tint in the dark ground follows the climate.</p>' +
      '<p>Watch for creatures that hold their shape while travelling, then wobble and change as they cross a climate boundary. Brightness is A; ' +
      'orange halos are where growth G is positive, blue where it is negative. Drag to seed a new blob. If the world ever empties, it reseeds itself.</p>',
    randomGenome, mutate, crossover, summarize, create,
    _kernel: buildKernel,
  });
})();
