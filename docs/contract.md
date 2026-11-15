# Sim module contract

Every simulation is one self-contained file in `src/sims/<id>.js`, plain script (no modules, no
imports), that makes exactly one call:

```js
LifeLab.register({
  id: 'embers',            // short slug; also the tab's URL value (?sim=embers)
  title: 'Embers',         // tab label, 1 word preferred
  tagline: 'lineage in the Game of Life',   // under the title in the about panel
  about: '<p>…</p>',       // 2–4 short paragraphs of HTML: the math, the twist, what to watch for.
                           // Written for an intelligent reader; name the real mechanism.
  kind: '2d' | 'webgl2',   // context the shell should create on the canvas

  // ---- genome API — all deterministic given rng, all return PLAIN JSON (numbers/arrays/strings) ----
  randomGenome(rng),            // must be viable: visibly alive within 5 s, never a blank/static screen
  mutate(g, rng, amount),       // returns a NEW genome; amount in (0,1], default 0.35. Small, smooth
                                // changes: the child must look related. Never returns a dead genome.
  crossover(a, b, rng),         // returns a NEW genome mixing both parents (per-gene pick or blend);
                                // follow with a light mutation inside crossover for variation.
  summarize(g),                 // one short line for the HUD, e.g. 'B3/S23 · drift 0.02 · 4 species'

  // ---- instance ----
  create(env) -> instance
})
```

`env` = `{ canvas, ctx, genome, rng, width, height, scale }`. `ctx` is a CanvasRenderingContext2D
(kind '2d') or WebGL2RenderingContext (kind 'webgl2'), already created by the shell; `width/height`
are the canvas's device pixels. `rng()` is a seeded uniform in [0,1) — use it for ALL randomness so
`?seed=` reproduces a run.

`instance` methods (all required unless marked optional):

```js
frame(dt, t)      // advance and draw one frame. dt seconds (clamped ≤ 0.05), t seconds since create.
resize(w, h)      // canvas was resized (device pixels). Reallocate buffers; keep the world if cheap.
setGenome(g)      // apply a new genome to the RUNNING world — prefer a soft transition (reseed fields
                  // gradually, keep agent positions) over a hard clear, so mutate/breed feels continuous.
reset()           // hard restart of the world with the current genome.
pointer(x, y, type) // optional. Device px. type: 'down'|'move'|'up'. Make touching the world do
                  // something physical (stir, deposit, attract).
destroy()         // free GL resources / workers. The shell discards the canvas afterwards.
```

## Shared helpers (`LifeLab.util`, `LifeLab.glkit`)
`util`: `mulberry32(seed)`, `hashSeed(str)`, `clamp(x,a,b)`, `lerp(a,b,t)`, `gauss(rng)`,
`pick(rng, arr)`, `cosPalette(t, A, B, C, D)` → `[r,g,b]` 0–255 (Quilez cosine palette),
`palettes` — a small array of known-good `[A,B,C,D]` sets; pick/mutate palette indices or vectors
through the genome so color is heritable.

`glkit` (only for kind 'webgl2'): `compile(gl, vs, fs)`, `fullQuad(gl)` (returns a draw(program) for a
fullscreen triangle with `in vec2 uv`), `pingPong(gl, w, h, opts)` → `{read, write, swap(), resize(w,h)}`
float-texture pair (uses EXT_color_buffer_float; falls back to half float). Read `src/shell.js` for
exact signatures before using them.

## Perf budget
60 fps at 1280×800 on a Radeon 890M iGPU / Zen5 handheld. Canvas2D sims: budget ≈ 6 ms JS per frame —
grids ≤ 512×320 cells via ImageData, agent systems ≤ ~15k agents, no per-frame allocation in hot loops
(preallocate typed arrays). WebGL2 sims: a few fullscreen passes per frame at most, ≤ 1024² sim
textures, no texture reallocation per frame. The shell may pass `scale < 1`; respect `width/height`.

## Aesthetic bar (this is the point)
- Dark ground, light as the subject: emissive color, soft falloff, trails that fade rather than vanish
  (`globalCompositeOperation='lighter'` + a translucent dark fade pass is the usual Canvas2D move).
- Color comes from the genome via cosine palettes — never rainbow-per-pixel noise, never pure #f00/#0f0.
- Motion slow and continuous. Nothing flickers at frame rate; nothing jumps unless the user acted.
- A random genome must be *interesting most of the time*: constrain randomGenome to known-good ranges
  and reject degenerate draws (sample, test cheap invariants, resample — generation-time cost is fine).
- Dithering or smoothing where banding would show (upscaled grids: draw to an offscreen canvas and let
  `imageSmoothingEnabled=true` scale it up, or render points with soft sprites).

## Honesty
The simulation must actually BE the mechanism the about text claims — a real CA / field / agent system
with emergent behavior, not a canned animation. If a described behavior doesn't emerge, fix the system
or fix the text.
