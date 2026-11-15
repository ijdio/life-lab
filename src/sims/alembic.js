/* Alembic: Gray-Scott reaction-diffusion (Pearson 1993) where feed F and kill k vary across the
   screen through a slowly drifting climate map blending two regimes. WebGL2. */
(function () {
  'use strict';
  const U = LifeLab.util, GK = LifeLab.glkit;
  const MAXBLOB = 16;

  // Pearson classes / Karl Sims presets, (F, k)
  const REGIMES = [
    { n: 'spirals', F: 0.0100, k: 0.0470 },
    { n: 'waves', F: 0.0260, k: 0.0510 },
    { n: 'worms', F: 0.0220, k: 0.0510 },
    { n: 'negatons', F: 0.0420, k: 0.0590 },
    { n: 'chaos spots', F: 0.0180, k: 0.0550 },
    { n: 'mitosis', F: 0.0367, k: 0.0649 },
    { n: 'labyrinth', F: 0.0300, k: 0.0570 },
    { n: 'coral', F: 0.0545, k: 0.0620 },
    { n: 'solitons', F: 0.0300, k: 0.0630 },
    { n: 'stripes', F: 0.0520, k: 0.0650 },
    { n: 'pulses', F: 0.0250, k: 0.0600 },
  ];
  const RANGE = { scale: [0.4, 1.8], speed: [0.003, 0.025], shading: [0.3, 1], glow: [0.2, 1] };

  // keep (F,k) inside the band that actually holds patterns: k relative to the saddle-node line
  function projectFK(F, k) {
    F = U.clamp(F, 0.01, 0.07);
    const sn = Math.sqrt(F) / 2 - F;
    k = U.clamp(k, Math.max(0.045, sn - 0.0045), Math.min(0.07, sn + 0.0065));
    return [F, k];
  }
  const clone = (g) => JSON.parse(JSON.stringify(g));
  const r5 = (v, n) => +v.toFixed(n);
  function normalize(g) {
    [g.F0, g.k0] = projectFK(g.F0, g.k0);
    [g.F1, g.k1] = projectFK(g.F1, g.k1);
    g.climateScale = U.clamp(g.climateScale, RANGE.scale[0], RANGE.scale[1]);
    g.climateSpeed = U.clamp(g.climateSpeed, RANGE.speed[0], RANGE.speed[1]);
    g.shading = U.clamp(g.shading, RANGE.shading[0], RANGE.shading[1]);
    g.glow = U.clamp(g.glow, RANGE.glow[0], RANGE.glow[1]);
    g.palette.i = U.clamp(Math.round(g.palette.i), 0, U.palettes.length - 1);
    g.palette.jit = g.palette.jit.map((j) => U.clamp(j, -0.12, 0.12));
    for (const key of ['F0', 'k0', 'F1', 'k1']) g[key] = r5(g[key], 5);
    g.climateScale = r5(g.climateScale, 3); g.climateSpeed = r5(g.climateSpeed, 4);
    g.shading = r5(g.shading, 3); g.glow = r5(g.glow, 3);
    g.palette.jit = g.palette.jit.map((j) => r5(j, 3));
    return g;
  }

  function randomGenome(rng) {
    const i = (rng() * REGIMES.length) | 0;
    let j = (rng() * (REGIMES.length - 1)) | 0; if (j >= i) j++;
    const a = REGIMES[i], b = REGIMES[j];
    return normalize({
      F0: a.F + U.gauss(rng) * 0.0007, k0: a.k + U.gauss(rng) * 0.0003,
      F1: b.F + U.gauss(rng) * 0.0007, k1: b.k + U.gauss(rng) * 0.0003,
      climateScale: U.lerp(0.55, 1.2, rng()), climateSpeed: U.lerp(0.006, 0.016, rng()),
      palette: { i: (rng() * U.palettes.length) | 0, jit: [0, 0, 0].map(() => (rng() - 0.5) * 0.12) },
      shading: U.lerp(0.55, 0.95, rng()), glow: U.lerp(0.4, 0.85, rng()),
    });
  }

  const GENES = {
    F0: (g, r, k) => { g.F0 += U.gauss(r) * k * 0.03; },
    k0: (g, r, k) => { g.k0 += U.gauss(r) * k * 0.012; },
    F1: (g, r, k) => { g.F1 += U.gauss(r) * k * 0.03; },
    k1: (g, r, k) => { g.k1 += U.gauss(r) * k * 0.012; },
    scale: (g, r, k) => { g.climateScale += U.gauss(r) * k * 1.4; },
    speed: (g, r, k) => { g.climateSpeed += U.gauss(r) * k * 0.022; },
    shading: (g, r, k) => { g.shading += U.gauss(r) * k * 0.7; },
    glow: (g, r, k) => { g.glow += U.gauss(r) * k * 0.8; },
    pal: (g, r, k) => {
      if (r() < k * 0.8) g.palette.i = (r() * U.palettes.length) | 0;
      else g.palette.jit[(r() * 3) | 0] += U.gauss(r) * k * 0.5;
    },
  };
  const KEYS = Object.keys(GENES);
  function mutate(g, rng, amount) {
    if (amount == null) amount = 0.35;
    const c = clone(g), k = 0.3 * U.clamp(amount, 0.02, 1);
    const keys = KEYS.slice(), n = 1 + ((rng() * 3) | 0);
    for (let i = 0; i < n; i++) GENES[keys.splice((rng() * keys.length) | 0, 1)[0]](c, rng, k);
    return normalize(c);
  }
  function crossover(a, b, rng) {
    const p = () => (rng() < 0.5 ? a : b);
    const A = p(), B = A === a ? b : a;
    const c = clone(A);
    // regimes travel as (F,k) pairs; the second anchor may come from either parent
    const q = p(), q2 = p();
    c.F0 = A.F0; c.k0 = A.k0; c.F1 = (rng() < 0.5 ? B : q).F1; c.k1 = (rng() < 0.5 ? B : q).k1;
    c.climateScale = p().climateScale; c.climateSpeed = p().climateSpeed;
    c.shading = p().shading; c.glow = p().glow; c.palette = clone(q2.palette);
    return mutate(normalize(c), rng, 0.15);
  }
  function nearest(F, k) {
    let best = REGIMES[0], bd = 1e9;
    for (const r of REGIMES) {
      const d = ((F - r.F) / 0.03) ** 2 + ((k - r.k) / 0.012) ** 2;
      if (d < bd) { bd = d; best = r; }
    }
    return best.n;
  }
  function summarize(g) {
    return nearest(g.F0, g.k0) + ' ⇄ ' + nearest(g.F1, g.k1) + ' · F ' + g.F0.toFixed(3) + '/' + g.F1.toFixed(3) +
      ' k ' + g.k0.toFixed(3) + '/' + g.k1.toFixed(3);
  }

  // ---------------- shaders ----------------
  const HEAD = '#version 300 es\nprecision highp float; precision highp int; precision highp sampler2D;\n';

  const STEP_FS = HEAD + `
  in vec2 uv; out vec4 o;
  uniform sampler2D uS, uC;
  uniform ivec2 uSize;
  uniform float uF0, uK0, uF1, uK1, uScale, uAspect; uniform vec2 uDrift;
  vec2 f(ivec2 p){ return texelFetch(uS, (p + uSize) % uSize, 0).rg; }
  void main(){
    ivec2 p = ivec2(gl_FragCoord.xy);
    vec2 c = f(p);
    vec2 lap = 0.2 * (f(p + ivec2(1,0)) + f(p + ivec2(-1,0)) + f(p + ivec2(0,1)) + f(p + ivec2(0,-1)))
             + 0.05 * (f(p + ivec2(1,1)) + f(p + ivec2(-1,1)) + f(p + ivec2(1,-1)) + f(p + ivec2(-1,-1))) - c;
    vec2 cuv = (gl_FragCoord.xy / vec2(uSize)) * vec2(uAspect, 1.0) * uScale + uDrift;
    float m = smoothstep(0.3, 0.7, texture(uC, cuv).r);
    float F = mix(uF0, uF1, m), K = mix(uK0, uK1, m);
    float abb = c.x * c.y * c.y;
    float A2 = c.x + (1.0 * lap.x - abb + F * (1.0 - c.x));
    float B2 = c.y + (0.5 * lap.y + abb - (K + F) * c.y);
    o = vec4(clamp(A2, 0.0, 1.0), clamp(B2, 0.0, 1.0), B2 - c.y, 1.0);
  }`;

  const SPLAT_FS = HEAD + `
  in vec2 uv; out vec4 o;
  uniform sampler2D uS; uniform ivec2 uSize; uniform int uN; uniform vec4 uB[${MAXBLOB}];
  void main(){
    vec4 s = texelFetch(uS, ivec2(gl_FragCoord.xy), 0);
    for (int i = 0; i < ${MAXBLOB}; i++) {
      if (i >= uN) break;
      vec2 d = gl_FragCoord.xy - uB[i].xy; d -= vec2(uSize) * floor(d / vec2(uSize) + 0.5);
      float r = length(d) / uB[i].z;
      float m = smoothstep(1.0, 0.7, r) * uB[i].w;
      s.y = mix(s.y, 1.0, m); s.x = mix(s.x, 0.5, m);
    }
    o = s;
  }`;

  const REDUCE_FS = HEAD + `
  in vec2 uv; out vec4 o;
  uniform sampler2D uT; uniform ivec2 uSize;
  void main(){
    vec2 b0 = floor(gl_FragCoord.xy) * vec2(uSize) / 64.0;
    vec2 bs = vec2(uSize) / 256.0;
    vec2 s = vec2(0.0);
    for (int j = 0; j < 4; j++) for (int i = 0; i < 4; i++) {
      ivec2 q = min(ivec2(b0 + (vec2(i, j) + 0.5) * bs), uSize - 1);
      s += texelFetch(uT, q, 0).rg;
    }
    s /= 16.0;
    o = vec4(clamp(s.x, 0.0, 1.0), clamp(s.y * 4.0, 0.0, 1.0), 0.0, 1.0);
  }`;

  const RENDER_FS = HEAD + `
  in vec2 uv; out vec4 o;
  uniform sampler2D uS, uC;
  uniform ivec2 uSize; uniform float uAspect, uScale, uShade, uGlow, uHue; uniform vec2 uDrift;
  uniform vec3 uPA, uPB, uPC, uPD;
  vec3 pal(float t){ return uPA + uPB * cos(6.28318 * (uPC * t + uPD)); }
  vec4 fx(ivec2 p){ return texelFetch(uS, (p + uSize) % uSize, 0); }
  vec4 S(vec2 q){            // bilinear, q in texel units
    vec2 f = q - 0.5; vec2 fl = floor(f); vec2 w = f - fl; ivec2 i = ivec2(fl);
    return mix(mix(fx(i), fx(i + ivec2(1,0)), w.x), mix(fx(i + ivec2(0,1)), fx(i + ivec2(1,1)), w.x), w.y);
  }
  void main(){
    vec2 q = uv * vec2(uSize);
    vec4 s = S(q);
    float B = s.y, A = s.x;
    float hx = S(q + vec2(0.8, 0.0)).y - S(q - vec2(0.8, 0.0)).y;
    float hy = S(q + vec2(0.0, 0.8)).y - S(q - vec2(0.0, 0.8)).y;
    vec3 n = normalize(vec3(-hx * 5.0 * uShade, -hy * 5.0 * uShade, 1.0));
    vec3 L = normalize(vec3(-0.5, 0.6, 0.62));
    vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
    float lam = dot(n, L) / L.z;
    float spec = pow(max(dot(n, H), 0.0), 28.0);
    float v = smoothstep(0.02, 0.36, B);
    // glow: blurred B
    float gl = 0.0;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.785398;
      vec2 d = vec2(cos(a), sin(a));
      gl += S(q + d * 3.5).y + S(q + d * 8.0).y * 0.8;
    }
    gl /= 14.4;
    float t = uHue + 0.45 * v + 0.2 * (1.0 - A);
    vec3 col = pal(t) * pow(v, 0.9) * 1.35 * mix(1.0, clamp(lam, 0.2, 1.7), 0.8 * uShade);
    col += vec3(1.0, 0.92, 0.82) * spec * 0.55 * uShade * smoothstep(0.03, 0.15, B);
    float sh = clamp(s.z * 70.0, -1.0, 1.0);
    col += pal(t + 0.3) * max(sh, 0.0) * 1.1 * smoothstep(0.006, 0.08, B);
    col *= 1.0 - 0.25 * max(-sh, 0.0);
    col += pal(uHue + 0.4) * gl * gl * 1.8 * uGlow;
    vec2 cuv = uv * vec2(uAspect, 1.0) * uScale + uDrift;
    float m = smoothstep(0.3, 0.7, texture(uC, cuv).r);
    col += vec3(0.007, 0.010, 0.020) + 0.022 * pal(uHue + 0.15 + 0.35 * m);
    col = 1.0 - exp(-1.5 * col);
    float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    col += (ign - 0.5) / 255.0;
    o = vec4(col, 1.0);
  }`;

  function climateData(rng) {
    const N = 64, L = 4;
    const lat = new Float32Array(L * L);
    for (let i = 0; i < lat.length; i++) lat[i] = rng();
    const vals = new Float32Array(N * N), out = new Uint8Array(N * N * 4);
    const sm = (x) => x * x * (3 - 2 * x);
    let lo = 1e9, hi = -1e9;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const fx = x / N * L, fy = y / N * L, ix = Math.floor(fx), iy = Math.floor(fy);
      const tx = sm(fx - ix), ty = sm(fy - iy);
      const a = lat[(iy % L) * L + (ix % L)], b = lat[(iy % L) * L + ((ix + 1) % L)];
      const c = lat[((iy + 1) % L) * L + (ix % L)], d = lat[((iy + 1) % L) * L + ((ix + 1) % L)];
      const v = U.lerp(U.lerp(a, b, tx), U.lerp(c, d, tx), ty);
      vals[y * N + x] = v; if (v < lo) lo = v; if (v > hi) hi = v;
    }
    for (let i = 0; i < N * N; i++) { out[i * 4] = Math.round(255 * (vals[i] - lo) / (hi - lo || 1)); out[i * 4 + 3] = 255; }
    return out;
  }

  // 32-bit float ping-pong (Gray-Scott drifts in half float); falls back to glkit's pair.
  function makePP(gl, w, h) {
    if (!gl.getExtension('EXT_color_buffer_float')) return GK.pingPong(gl, w, h, {});
    function target() {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, w, h, 0, gl.RGBA, gl.FLOAT, null);
      for (const [p, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
        [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.REPEAT]]) gl.texParameteri(gl.TEXTURE_2D, p, v);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { tex, fb, ok };
    }
    let a = target(), b = target();
    if (!a.ok || !b.ok) {
      for (const o of [a, b]) { gl.deleteTexture(o.tex); gl.deleteFramebuffer(o.fb); }
      return GK.pingPong(gl, w, h, {});
    }
    const pp = {
      w, h, fmt: { type: gl.FLOAT },
      get read() { return a; }, get write() { return b; },
      swap() { const t = a; a = b; b = t; },
      dispose() { for (const o of [a, b]) { gl.deleteTexture(o.tex); gl.deleteFramebuffer(o.fb); } },
    };
    return pp;
  }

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
    const climTex = GK.makeTex(gl, 64, 64, fmt8, true);
    gl.bindTexture(gl.TEXTURE_2D, climTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 64, 64, gl.RGBA, gl.UNSIGNED_BYTE, climateData(rng));
    const rTex = GK.makeTex(gl, 64, 64, fmt8, false);
    const rFb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, rFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, rTex, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const rBuf = new Uint8Array(64 * 64 * 4);

    let pp = null, sw = 0, sh = 0, steps = 11;
    function allocSim() {
      sw = Math.max(64, Math.min(640, Math.round(W / 2)));
      sh = Math.max(64, Math.min(400, Math.round(H / 2)));
      if (pp) pp.dispose();
      pp = makePP(gl, sw, sh);
      steps = pp.fmt.type === gl.UNSIGNED_BYTE ? 5 : 11; // 8-bit fallback: low precision, fewer steps
    }
    allocSim();

    const blobs = new Float32Array(MAXBLOB * 4);
    const queue = [];
    function flush() {
      while (queue.length) {
        let nb = 0;
        while (queue.length && nb < MAXBLOB) blobs.set(queue.shift(), nb++ * 4);
        gl.bindFramebuffer(gl.FRAMEBUFFER, pp.write.fb);
        gl.viewport(0, 0, sw, sh);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pp.read.tex);
        gl.useProgram(prog.splat);
        gl.uniform1i(L(prog.splat, 'uS'), 0);
        gl.uniform2i(L(prog.splat, 'uSize'), sw, sh);
        gl.uniform1i(L(prog.splat, 'uN'), nb);
        gl.uniform4fv(L(prog.splat, 'uB'), blobs);
        draw(prog.splat);
        pp.swap();
      }
    }
    function patches(n) {
      for (let i = 0; i < n; i++) queue.push([rng() * sw, rng() * sh, U.lerp(3, 7, rng()), 1]);
    }
    const fullCount = () => U.clamp(Math.round(sw * sh / 9000), 8, 40);
    function clearField() {
      gl.clearColor(1, 0, 0, 1);
      for (const o of [pp.read, pp.write]) { gl.bindFramebuffer(gl.FRAMEBUFFER, o.fb); gl.clear(gl.COLOR_BUFFER_BIT); }
    }
    function reset() { queue.length = 0; clearField(); patches(fullCount()); flush(); }
    reset();

    let monT = 0;
    function monitor() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, rFb);
      gl.viewport(0, 0, 64, 64);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pp.read.tex);
      gl.useProgram(prog.reduce);
      gl.uniform1i(L(prog.reduce, 'uT'), 0);
      gl.uniform2i(L(prog.reduce, 'uSize'), sw, sh);
      draw(prog.reduce);
      gl.readPixels(0, 0, 64, 64, gl.RGBA, gl.UNSIGNED_BYTE, rBuf);
      let sa = 0, sb = 0;
      for (let i = 0; i < rBuf.length; i += 4) { sa += rBuf[i]; sb += rBuf[i + 1]; }
      const meanA = sa / 4096 / 255, meanB = sb / 4096 / 255 / 4;
      if (meanA < 0.3) { clearField(); patches(fullCount()); }       // B has taken over everything
      else if (meanB < 0.004) patches(Math.max(5, fullCount() >> 1)); // B nearly gone
    }

    function frame(dt, t) {
      flush();
      monT += dt;
      if (monT > 1.5) { monT = 0; monitor(); flush(); }
      const g = genome, asp = W / H;
      const dx = g.climateSpeed * t * 0.8, dy = g.climateSpeed * t * 0.37;
      gl.viewport(0, 0, sw, sh);
      gl.useProgram(prog.step);
      gl.uniform1i(L(prog.step, 'uS'), 0); gl.uniform1i(L(prog.step, 'uC'), 1);
      gl.uniform2i(L(prog.step, 'uSize'), sw, sh);
      gl.uniform1f(L(prog.step, 'uF0'), g.F0); gl.uniform1f(L(prog.step, 'uK0'), g.k0);
      gl.uniform1f(L(prog.step, 'uF1'), g.F1); gl.uniform1f(L(prog.step, 'uK1'), g.k1);
      gl.uniform1f(L(prog.step, 'uScale'), g.climateScale); gl.uniform1f(L(prog.step, 'uAspect'), asp);
      gl.uniform2f(L(prog.step, 'uDrift'), dx, dy);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, climTex);
      for (let i = 0; i < steps; i++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, pp.write.fb);
        gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pp.read.tex);
        draw(prog.step);
        pp.swap();
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, W, H);
      gl.useProgram(prog.render);
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, pp.read.tex);
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, climTex);
      gl.uniform1i(L(prog.render, 'uS'), 0); gl.uniform1i(L(prog.render, 'uC'), 1);
      gl.uniform2i(L(prog.render, 'uSize'), sw, sh);
      gl.uniform1f(L(prog.render, 'uAspect'), asp); gl.uniform1f(L(prog.render, 'uScale'), g.climateScale);
      gl.uniform1f(L(prog.render, 'uShade'), g.shading); gl.uniform1f(L(prog.render, 'uGlow'), g.glow);
      gl.uniform2f(L(prog.render, 'uDrift'), dx, dy);
      const P = U.palettes[g.palette.i], jt = g.palette.jit;
      gl.uniform3f(L(prog.render, 'uPA'), P[0][0], P[0][1], P[0][2]);
      gl.uniform3f(L(prog.render, 'uPB'), P[1][0], P[1][1], P[1][2]);
      gl.uniform3f(L(prog.render, 'uPC'), P[2][0], P[2][1], P[2][2]);
      gl.uniform3f(L(prog.render, 'uPD'), P[3][0] + jt[0], P[3][1] + jt[1], P[3][2] + jt[2]);
      gl.uniform1f(L(prog.render, 'uHue'), 0.06 * Math.sin(t * 0.04));
      draw(prog.render);
    }

    return {
      frame,
      resize(w, h) { W = w; H = h; allocSim(); reset(); },
      setGenome(ng) { genome = clone(ng); patches(3); },
      reset,
      pointer(x, y, type) {
        if (type === 'up') return;
        queue.push([x / W * sw, (1 - y / H) * sh, 4.5, 1]);
        if (queue.length > 64) queue.splice(0, queue.length - 64);
      },
      destroy() {
        pp.dispose();
        gl.deleteTexture(climTex); gl.deleteTexture(rTex); gl.deleteFramebuffer(rFb);
        for (const k in prog) gl.deleteProgram(prog[k]);
      },
    };
  }

  LifeLab.register({
    id: 'alembic',
    title: 'Alembic',
    tagline: 'reaction-diffusion with drifting weather',
    kind: 'webgl2',
    about:
      '<p>This is the <b>Gray-Scott</b> reaction-diffusion system, explored by John Pearson in 1993. Two chemicals diffuse and react: ' +
      'A is fed in at rate F, and B consumes A through the autocatalytic reaction A + 2B → 3B while being removed at rate F + k. ' +
      'Here A diffuses twice as fast as B (1.0 against 0.5, one Euler step per iteration, a 3×3 Laplacian), ' +
      'and the whole field is stepped about ten times per frame in 32-bit floats.</p>' +
      '<p><b>The twist is a climate.</b> Classic Gray-Scott uses one (F, k) for the whole dish, and most settings freeze into a still picture. ' +
      'Here the genome holds two regimes taken from Pearson’s map (mitosis, coral, worms, solitons, negatons and so on). ' +
      'A smooth noise field, drifting slowly across the screen, decides how much of each regime applies at every point. ' +
      'Spots may divide in one region, turn into stripes as the climate moves over them, and dissolve into a maze somewhere else.</p>' +
      '<p>Watch the fronts: bright shimmer marks where B is growing right now, and the relief lighting makes the pattern read as wet coral. ' +
      'Drag to drop a fresh seed of B. If B dies out or swallows everything, the dish is reseeded.</p>',
    randomGenome, mutate, crossover, summarize, create,
  });
})();
