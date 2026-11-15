/* Life Lab shell: registry, seeded rng, shared helpers, tabs, loop, genome bar,
   keyboard + gamepad, kiosk drift mode. Sims register via LifeLab.register (see docs/contract.md). */
'use strict';
window.LifeLab = (() => {

  // ---------- util ----------
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function hashSeed(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x;
  const lerp = (a, b, t) => a + (b - a) * t;
  const pick = (rng, arr) => arr[Math.min(arr.length - 1, (rng() * arr.length) | 0)];
  function gauss(rng) { // Box–Muller, one value
    let u = 0, v = 0;
    while (u === 0) u = rng();
    while (v === 0) v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  // Quilez cosine palette. A,B,C,D are [r,g,b] triplets; returns [r,g,b] in 0..255.
  function cosPalette(t, A, B, C, D) {
    const out = [0, 0, 0];
    for (let i = 0; i < 3; i++)
      out[i] = clamp(Math.round(255 * (A[i] + B[i] * Math.cos(6.28318 * (C[i] * t + D[i])))), 0, 255);
    return out;
  }
  // Known-good palette gene sets [A,B,C,D] — heritable color. Index or blend via genome.
  const palettes = [
    [[0.50,0.50,0.50],[0.50,0.50,0.50],[1.00,1.00,1.00],[0.00,0.33,0.67]], // spectrum
    [[0.50,0.50,0.50],[0.50,0.50,0.50],[1.00,1.00,1.00],[0.00,0.10,0.20]], // ember→ice
    [[0.50,0.50,0.50],[0.50,0.50,0.50],[1.00,0.70,0.40],[0.00,0.15,0.20]], // lagoon
    [[0.66,0.50,0.30],[0.90,0.60,0.45],[0.50,0.66,0.50],[0.00,0.10,0.33]], // amber reef
    [[0.26,0.36,0.46],[0.42,0.40,0.52],[1.00,1.00,1.00],[0.00,0.25,0.50]], // deep sea
    [[0.55,0.45,0.60],[0.45,0.35,0.40],[0.80,0.60,0.40],[0.10,0.30,0.55]], // orchid
  ];

  // ---------- glkit ----------
  function compile(gl, vsSrc, fsSrc) {
    function sh(type, src) {
      const s = gl.createShader(type);
      gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS))
        throw new Error('shader: ' + gl.getShaderInfoLog(s) + '\n' + src.split('\n').map((l,i)=>(i+1)+': '+l).join('\n'));
      return s;
    }
    const p = gl.createProgram();
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('link: ' + gl.getProgramInfoLog(p));
    return p;
  }
  const QUAD_VS = `#version 300 es
  out vec2 uv; void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2);
  uv = p; gl_Position = vec4(p*2.0-1.0, 0.0, 1.0); }`;
  function fullQuad(gl) {
    const vao = gl.createVertexArray();
    return function draw(program) {
      gl.useProgram(program); gl.bindVertexArray(vao); gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  }
  function floatFormat(gl) {
    if (gl.getExtension('EXT_color_buffer_float')) {
      gl.getExtension('OES_texture_float_linear');
      return { internal: gl.RGBA16F, type: gl.HALF_FLOAT };
    }
    return { internal: gl.RGBA8, type: gl.UNSIGNED_BYTE };
  }
  function makeTex(gl, w, h, fmt, linear) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, fmt.internal, w, h, 0, gl.RGBA, fmt.type, null);
    const f = linear ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
    return t;
  }
  // Ping-pong pair of float render targets. opts: {linear:bool}
  function pingPong(gl, w, h, opts = {}) {
    const fmt = floatFormat(gl);
    function target() {
      const tex = makeTex(gl, w, h, fmt, !!opts.linear);
      const fb = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { tex, fb };
    }
    let a = target(), b = target();
    const pp = {
      w, h, fmt,
      get read() { return a; }, get write() { return b; },
      swap() { const t = a; a = b; b = t; },
      resize(nw, nh) {
        for (const o of [a, b]) { gl.deleteTexture(o.tex); gl.deleteFramebuffer(o.fb); }
        pp.w = w = nw; pp.h = h = nh; a = target(); b = target();
      },
      dispose() { for (const o of [a, b]) { gl.deleteTexture(o.tex); gl.deleteFramebuffer(o.fb); } },
    };
    return pp;
  }
  const glkit = { compile, QUAD_VS, fullQuad, pingPong, makeTex, floatFormat };

  // ---------- registry ----------
  const sims = [];
  function register(def) { sims.push(def); }

  // ---------- shell state ----------
  const $ = (s) => document.querySelector(s);
  const params = new URLSearchParams(location.search);
  const SEED = params.get('seed') ? (parseInt(params.get('seed'), 10) >>> 0) : (Math.random() * 2 ** 32) >>> 0;
  const SCALE = clamp(parseFloat(params.get('scale') || '1') || 1, 0.25, 2);
  const DWELL = clamp(parseFloat(params.get('dwell') || '50') || 50, 5, 600);
  let seedCounter = 0;
  const newRng = () => mulberry32((SEED + 0x9E3779B9 * (++seedCounter)) >>> 0);

  let cur = null;          // { def, inst, canvas, genome, rng }
  let paused = false, kiosk = false, zen = false;
  let kioskTimer = 0, kioskStep = 0;
  let fpsAcc = 0, fpsN = 0, fpsShown = 0, lastT = 0;
  const likes = {};        // simId -> [genome,...]
  try {
    const saved = localStorage.getItem('lifelab.likes');
    if (saved) Object.assign(likes, JSON.parse(saved));
  } catch (e) { /* storage unavailable */ }
  function saveLikes() {
    try { localStorage.setItem('lifelab.likes', JSON.stringify(likes)); } catch (e) {}
  }

  function toast(txt) {
    const el = $('#toast');
    el.textContent = txt;
    el.classList.remove('hide'); el.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => { el.classList.remove('show'); el.classList.add('hide'); }, 900);
  }

  function canvasSize(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(2, Math.round(canvas.clientWidth * dpr * SCALE));
    const h = Math.max(2, Math.round(canvas.clientHeight * dpr * SCALE));
    return [w, h];
  }

  function showMsg(html) { const m = $('#msg'); m.innerHTML = html; m.hidden = false; }

  function activate(index, genome) {
    const def = sims[(index + sims.length) % sims.length];
    if (cur) {
      try { cur.inst.destroy(); } catch (e) { console.error(e); }
      cur.canvas.remove();
      cur = null;
    }
    $('#msg').hidden = true;
    const canvas = document.createElement('canvas');
    $('#stage').prepend(canvas);
    const [w, h] = canvasSize(canvas);
    canvas.width = w; canvas.height = h;
    const ctx = def.kind === 'webgl2'
      ? canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true })
      : canvas.getContext('2d');
    if (!ctx) {
      showMsg('This world needs WebGL2, which this browser refused.<br>On Linux Chrome try: <code>--enable-unsafe-webgpu --enable-features=Vulkan --ignore-gpu-blocklist</code>');
      canvas.remove();
      return;
    }
    const rng = newRng();
    const g = genome || def.randomGenome(rng);
    let inst;
    try {
      inst = def.create({ canvas, ctx, genome: g, rng, width: w, height: h, scale: SCALE });
    } catch (e) {
      console.error(e);
      showMsg('The <b>' + def.title + '</b> world failed to start.<br><code>' + String(e).slice(0, 300) + '</code>');
      canvas.remove();
      return;
    }
    cur = { def, inst, canvas, genome: g, rng, index: sims.indexOf(def) };
    // pointer
    let down = false;
    const pt = (ev, type) => {
      if (!inst.pointer) return;
      const r = canvas.getBoundingClientRect();
      const x = (ev.clientX - r.left) / r.width * canvas.width;
      const y = (ev.clientY - r.top) / r.height * canvas.height;
      inst.pointer(x, y, type);
    };
    canvas.addEventListener('pointerdown', (e) => { down = true; canvas.setPointerCapture(e.pointerId); pt(e, 'down'); });
    canvas.addEventListener('pointermove', (e) => { if (down) pt(e, 'move'); });
    canvas.addEventListener('pointerup', (e) => { down = false; pt(e, 'up'); });
    // chrome
    document.querySelectorAll('#tabs button').forEach((b, i) =>
      b.classList.toggle('on', i === cur.index));
    $('#hud .t').textContent = def.title;
    updateHud();
    renderAbout();
    if (params.get('sim') !== def.id) {
      params.set('sim', def.id);
      try { history.replaceState(null, '', '?' + params.toString()); } catch (e) {}
    }
  }

  function updateHud() {
    if (!cur) return;
    $('#hud .g').textContent = cur.def.summarize(cur.genome);
    $('#gjson').textContent = JSON.stringify(cur.genome, null, 1);
  }

  function setGenome(g, label) {
    if (!cur) return;
    cur.genome = g;
    try { cur.inst.setGenome(g); } catch (e) { console.error(e); cur.inst.reset && cur.inst.reset(); }
    updateHud();
    if (label) toast(label);
  }

  // genome actions
  function actRandom() { if (cur) setGenome(cur.def.randomGenome(cur.rng), '✦'); }
  function actMutate() { if (cur) setGenome(cur.def.mutate(cur.genome, cur.rng, 0.35), '≈'); }
  function actLike() {
    if (!cur) return;
    const arr = likes[cur.def.id] = likes[cur.def.id] || [];
    arr.push(JSON.parse(JSON.stringify(cur.genome)));
    while (arr.length > 8) arr.shift();
    saveLikes();
    toast('♥');
    $('#b-like').classList.add('lit');
    setTimeout(() => $('#b-like').classList.remove('lit'), 500);
  }
  function actBreed() {
    if (!cur) return;
    const arr = likes[cur.def.id] || [];
    let child;
    if (arr.length >= 2) {
      const i = (cur.rng() * arr.length) | 0;
      let j = (cur.rng() * arr.length) | 0;
      if (j === i) j = (j + 1) % arr.length;
      child = cur.def.crossover(arr[i], arr[j], cur.rng);
    } else if (arr.length === 1) {
      child = cur.def.crossover(arr[0], cur.genome, cur.rng);
    } else {
      child = cur.def.mutate(cur.genome, cur.rng, 0.6);
    }
    setGenome(child, '⚤');
  }
  function actPause() {
    paused = !paused;
    $('#b-pause').textContent = paused ? 'play' : 'pause';
    toast(paused ? '❚❚' : '▶');
  }
  function actCopy() {
    if (!cur) return;
    const s = JSON.stringify({ sim: cur.def.id, genome: cur.genome });
    const done = () => toast('copied');
    try { navigator.clipboard.writeText(s).then(done, () => toast('copy failed')); }
    catch (e) { toast('copy failed'); }
  }
  function actZen(v) {
    zen = v === undefined ? !zen : v;
    document.body.classList.toggle('zen', zen);
  }
  function actKiosk(v) {
    kiosk = v === undefined ? !kiosk : v;
    kioskTimer = 0; kioskStep = 0;
    actZen(kiosk);
    $('#b-kiosk').classList.toggle('lit', kiosk);
    if (!kiosk) toast('drift off');
  }
  function actFull() {
    const el = document.documentElement;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
  }
  function actAbout() { $('#about').classList.toggle('open'); }
  function switchSim(d) { if (sims.length) fadeTo(() => activate((cur ? cur.index : 0) + d)); }

  function fadeTo(fn) {
    const f = $('#fade');
    f.classList.add('on');
    setTimeout(() => { fn(); f.classList.remove('on'); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1150);
  }

  function renderAbout() {
    if (!cur) return;
    $('#about h2').textContent = cur.def.title;
    $('#about .tag').textContent = cur.def.tagline;
    $('#about .body').innerHTML = cur.def.about;
  }

  // kiosk drift: every DWELL seconds mutate/breed/randomize; every 3rd beat, next world.
  function kioskBeat() {
    kioskStep++;
    if (kioskStep % 3 === 0) {
      fadeTo(() => activate((cur ? cur.index : 0) + 1));
      return;
    }
    if (!cur) return;
    const arr = likes[cur.def.id] || [];
    const r = cur.rng();
    if (arr.length >= 1 && r < 0.35) actBreed();
    else if (r < 0.85) setGenome(cur.def.mutate(cur.genome, cur.rng, 0.5));
    else setGenome(cur.def.randomGenome(cur.rng));
  }

  // ---------- gamepad ----------
  const padPrev = [];
  function pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad) continue;
      const p = padPrev[pad.index] || (padPrev[pad.index] = []);
      const hit = (i) => {
        const v = pad.buttons[i] && (pad.buttons[i].pressed || pad.buttons[i].value > 0.6);
        const was = p[i]; p[i] = v;
        return v && !was;
      };
      if (hit(5)) switchSim(1);     // RB
      if (hit(4)) switchSim(-1);    // LB
      if (hit(0)) actLike();        // A
      if (hit(2)) actRandom();      // X
      if (hit(3)) actMutate();      // Y
      if (hit(7)) actBreed();       // RT
      if (hit(9)) actPause();       // Start
      if (hit(8)) actZen();         // Select
    }
  }

  // ---------- loop ----------
  function frame(tms) {
    requestAnimationFrame(frame);
    const t = tms / 1000;
    let dt = lastT ? t - lastT : 1 / 60;
    lastT = t;
    dt = clamp(dt, 0, 0.05);
    pollPad();
    if (document.hidden) return;
    if (kiosk && !paused) {
      kioskTimer += dt;
      if (kioskTimer >= DWELL) { kioskTimer = 0; kioskBeat(); }
    }
    if (cur && !paused) {
      try { cur.inst.frame(dt, t); } catch (e) {
        console.error(e);
        showMsg('The <b>' + cur.def.title + '</b> world crashed mid-frame.<br><code>' + String(e).slice(0, 300) + '</code>');
        try { cur.inst.destroy(); } catch (e2) {}
        cur.canvas.remove(); cur = null;
        return;
      }
      fpsAcc += dt; fpsN++;
      if (fpsAcc >= 0.5) {
        fpsShown = Math.round(fpsN / fpsAcc);
        fpsAcc = 0; fpsN = 0;
        $('#hud .fps').textContent = fpsShown + ' fps · seed ' + SEED;
      }
    }
  }

  // ---------- boot ----------
  function boot() {
    const tabs = $('#tabs');
    sims.forEach((def, i) => {
      const b = document.createElement('button');
      b.textContent = def.title;
      b.addEventListener('click', () => fadeTo(() => activate(i)));
      tabs.appendChild(b);
    });
    $('#b-like').addEventListener('click', actLike);
    $('#b-mut').addEventListener('click', actMutate);
    $('#b-breed').addEventListener('click', actBreed);
    $('#b-rand').addEventListener('click', actRandom);
    $('#b-pause').addEventListener('click', actPause);
    $('#b-about').addEventListener('click', actAbout);
    $('#b-kiosk').addEventListener('click', () => actKiosk());
    $('#b-full').addEventListener('click', actFull);
    document.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      switch (e.key) {
        case 'ArrowRight': switchSim(1); break;
        case 'ArrowLeft': switchSim(-1); break;
        case ' ': actPause(); e.preventDefault(); break;
        case 'r': case 'R': actRandom(); break;
        case 'm': case 'M': actMutate(); break;
        case 'b': case 'B': case 'n': case 'N': actBreed(); break;
        case 'l': case 'L': case 'ArrowUp': actLike(); break;
        case 'c': case 'C': actCopy(); break;
        case 'h': case 'H': actZen(); break;
        case 'k': case 'K': actKiosk(); break;
        case 'f': case 'F': actFull(); break;
        case 'i': case 'I': actAbout(); break;
        case 'Escape': $('#about').classList.remove('open'); break;
      }
    });
    let rsz;
    window.addEventListener('resize', () => {
      clearTimeout(rsz);
      rsz = setTimeout(() => {
        if (!cur) return;
        const [w, h] = canvasSize(cur.canvas);
        cur.canvas.width = w; cur.canvas.height = h;
        try { cur.inst.resize(w, h); } catch (e) { console.error(e); }
      }, 150);
    });
    const want = params.get('sim');
    const idx = Math.max(0, sims.findIndex((s) => s.id === want));
    let genome = null;
    try {
      if (params.get('genome')) genome = JSON.parse(atob(params.get('genome').replace(/-/g, '+').replace(/_/g, '/')));
    } catch (e) {}
    activate(idx, genome);
    if (params.get('kiosk') === '1') actKiosk(true);
    if (params.get('hud') === '0') actZen(true);
    requestAnimationFrame(frame);
  }
  document.addEventListener('DOMContentLoaded', boot);

  return {
    register,
    util: { mulberry32, hashSeed, clamp, lerp, pick, gauss, cosPalette, palettes },
    glkit,
  };
})();
